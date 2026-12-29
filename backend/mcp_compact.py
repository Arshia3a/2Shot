"""Token-efficient, scoped agent lookups using existing production records."""
from typing import Literal
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import func, or_
from sqlalchemy.orm import aliased
from sqlmodel import select
from .access import require
from .models import Project, Task, Stage, Department, Employee, Dependency, Episode, Shot, EpisodeWork, Deliverable, Asset, Comment, Review
from .workflow import visible, accessible, get, TASK_FLOW, FINAL

Status=Literal['Backlog','Assigned','In Progress','Blocked','Waiting for Review','Approved','Revision Required','Rejected','Completed','Cancelled']
Step=Literal['idea','character','environment','style','layout','animation','render','editing','mix']
STARTABLE=('Assigned','Blocked','Rejected','Revision Required')

class AgentWork(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True,allow_inf_nan=False)
    project:UUID|None=None
    project_name:str|None=Field(None,min_length=1,max_length=180)
    episode_code:str|None=Field(None,min_length=1,max_length=40)
    shot_code:str|None=Field(None,min_length=1,max_length=40)
    step:Step|None=None
    employee:UUID|None=None
    department:UUID|None=None
    statuses:list[Status]|None=Field(None,min_length=1,max_length=10)
    ready_only:bool=False
    context:bool=False
    limit:int=Field(12,ge=1,le=30)
    offset:int=Field(0,ge=0,le=10000)

    @model_validator(mode='after')
    def project_required(self):
        if (self.project is None)==(self.project_name is None):
            raise ValueError('Supply exactly one project ID or exact project_name')
        return self

def compact(row,keys,excerpt=0):
    data=row.model_dump(mode='json',include=set(keys),exclude_none=True)
    if excerpt:
        for k in ('description','note','text','comment'):
            if isinstance(data.get(k),str) and len(data[k])>excerpt:
                data[k]=data[k][:excerpt]+'…'
                data[k+'_truncated']=True
    return data

def identify_project(s,u,project=None,project_name=None):
    if project:
        p=get(s,Project,project)
        require(p.id in visible(s,u),'Project not found',404)
        return p
    p=s.exec(select(Project).where(Project.id.in_(visible(s,u)),
                                  func.lower(Project.name)==project_name.lower()).limit(2)).all()
    require(p,'Project not found; use list_projects',404)
    require(len(p)==1,'Multiple projects have that exact name; use project ID',409)
    return p[0]

def work_dependencies(s,u,task_ids):
    if not task_ids:return {}
    pairs=s.exec(select(Dependency,Task).join(Task,Task.id==Dependency.requires)
                 .where(Dependency.task.in_(task_ids)).order_by(Dependency.task,Task.id)).all()
    out={}
    for d,t in pairs:
        if accessible(s,u,t):
            out.setdefault(d.task,[]).append(compact(t,['id','status','name']))
    return out

def context_for(s,u,t,full=False,history_limit=20,include_dependencies=True):
    """Compact by default; optional full, bounded histories from the same task."""
    lim=history_limit if full else 1
    versions=s.exec(select(Deliverable).where(Deliverable.task==t.id)
                    .order_by(Deliverable.number.desc()).limit(lim)).all()
    ids=[v.id for v in versions]
    aq=select(Asset).where(Asset.task==t.id)
    if not full:
        aq=aq.where(or_(Asset.version.in_(ids),Asset.version.is_(None)))
    assets=s.exec(aq.order_by(Asset.created.desc(),Asset.id).limit(100 if full else 8)).all()
    comments=s.exec(select(Comment).where(Comment.task==t.id)
                    .order_by(Comment.created.desc(),Comment.id).limit(history_limit if full else 3)).all()
    reviews=s.exec(select(Review).where(Review.version.in_(ids)).order_by(Review.created.desc())).all()
    out={'task':t.model_dump(mode='json') if full else compact(t,['id','name','status','description','priority','due','employee','project','stage','department','progress','updated'],300),
         'versions':[compact(v,['id','number','status','note','created'],0 if full else 280) for v in versions],
         'reviews':[compact(v,['id','version','decision','note','created'],0 if full else 280) for v in reviews],
         'assets':[compact(a,['id','version','name','size','media_type','storage','duration_ms']) for a in assets],
         'comments':[compact(c,['id','note','created'],0 if full else 280) for c in comments],
         'detail':full}
    if include_dependencies:out['dependencies']=work_dependencies(s,u,[t.id]).get(t.id,[])
    return out

def tool_agent_work(s,u,d):
    p=identify_project(s,u,d.project,d.project_name)
    q=(select(Task,EpisodeWork,Episode,Shot,Stage,Employee)
       .outerjoin(EpisodeWork,EpisodeWork.task==Task.id)
       .outerjoin(Episode,Episode.id==EpisodeWork.episode)
       .outerjoin(Shot,Shot.id==EpisodeWork.shot)
       .join(Stage,Stage.id==Task.stage)
       .outerjoin(Employee,Employee.id==Task.employee)
       .where(Task.project==p.id))
    if d.episode_code:q=q.where(func.lower(Episode.code)==d.episode_code.lower())
    if d.shot_code:q=q.where(func.lower(Shot.code)==d.shot_code.lower())
    if d.step:q=q.where(EpisodeWork.step==d.step)
    if d.employee:q=q.where(Task.employee==d.employee)
    if d.department:q=q.where(Task.department==d.department)
    if d.statuses:q=q.where(Task.status.in_(d.statuses))
    if d.ready_only:
        upstream=aliased(Task)
        blocked=(select(Dependency.id).join(upstream,upstream.id==Dependency.requires)
                 .where(Dependency.task==Task.id,upstream.status!='Completed').exists())
        prev=aliased(Stage)
        unfinished_stage=select(prev.id).where(prev.id==Stage.dependency,prev.status.not_in(tuple(FINAL))).exists()
        q=q.where(Task.status.in_(STARTABLE),Employee.status=='Active',~blocked,
                  or_(EpisodeWork.task.is_not(None),(Stage.status=='In Progress')&~unfinished_stage),
                  Task.project==p.id)
        if p.status in ('Completed','Archived','Cancelled'):return {'project':str(p.id),'items':[],'next_offset':None}
    # OAuth callers are Directors, but retain the established per-record check.
    records=s.exec(q.order_by(Episode.code,Shot.position,Stage.position,Task.id).offset(d.offset).limit(d.limit+1)).all()
    page=records[:d.limit]
    deps=work_dependencies(s,u,[t.id for t,*_ in page])
    previous_ids={st.dependency for t,w,e,sh,st,person in page if not w and st.dependency}
    previous={st.id:st.status for st in s.exec(select(Stage).where(Stage.id.in_(previous_ids)))} if previous_ids else {}
    items=[]
    for t,w,e,sh,st,person in page:
        if not accessible(s,u,t):continue
        prerequisites=deps.get(t.id,[])
        blockers=[x['id'] for x in prerequisites if x['status']!='Completed']
        reasons=[]
        if p.status in ('Completed','Archived','Cancelled'):reasons.append('project_closed')
        if t.status not in STARTABLE:reasons.append('status')
        if not person or person.status!='Active':reasons.append('assignee')
        if blockers:reasons.append('dependencies')
        if not w and (st.status!='In Progress' or st.dependency and previous.get(st.dependency) not in FINAL):reasons.append('stage')
        item=compact(t,['id','name','status','employee','due','priority','updated'])
        if e:item['episode']=e.code
        if sh:item['shot']=sh.code
        if w:item['step']=w.step
        else:item['stage']=st.name
        item.update(ready_to_start=not reasons,dependencies=prerequisites)
        if reasons:item['blocked_by']=reasons
        if d.context:
            details=context_for(s,u,t,include_dependencies=False)
            item['context']={k:v for k,v in details.items() if k not in ('task','detail')}
            if t.description:item['description']=compact(t,['description'],300)['description']
        items.append(item)
    return {'project':str(p.id),'items':items,'next_offset':d.offset+d.limit if len(records)>d.limit else None}
