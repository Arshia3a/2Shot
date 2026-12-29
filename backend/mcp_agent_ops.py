"""Compact polling and guarded atomic work-state updates.

This is deliberately a current-record change feed, not change-data capture:
rows may coalesce between polls; deleted rows do not generate tombstones.
No schema or permissions are added here.
"""
import base64
import json
import re
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID
from fastapi import HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import and_, or_, func
from sqlmodel import select
from .access import management, require
from .models import Activity, Asset, Comment, Deliverable, Employee, EpisodeWork, MediaReview, Project, Stage, Task, now
from .workflow import accessible, leads, transition, visible


class Input(BaseModel):
    model_config=ConfigDict(extra='forbid',allow_inf_nan=False,str_strip_whitespace=True)


def rfc3339(value):
    if value is None:return value
    if not isinstance(value,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})',value):
        raise ValueError('Use an RFC3339 timestamp including a timezone, e.g. 2026-12-30T08:00:00Z')
    return value


class Changes(Input):
    project:UUID
    since:AwareDatetime
    employee:UUID|None=None
    step:str|None=Field(None,min_length=1,max_length=120)
    limit:int=Field(30,ge=1,le=100)
    cursor:str|None=Field(None,max_length=2048)
    _time=field_validator('since',mode='before')(rfc3339)


TaskStatus=Literal['Backlog','Assigned','In Progress','Blocked','Waiting for Review','Approved','Revision Required','Rejected','Completed','Cancelled']


class BatchItem(Input):
    task:UUID
    status:Literal['In Progress','Blocked']
    expected_status:TaskStatus|None=None
    expected_updated:AwareDatetime|None=None
    note:str=Field('',max_length=2000)
    _time=field_validator('expected_updated',mode='before')(rfc3339)

    @model_validator(mode='after')
    def guard(self):
        if self.expected_status is None and self.expected_updated is None:
            raise ValueError('Provide expected_status or expected_updated for each task')
        return self


class Batch(Input):
    project:UUID
    changes:list[BatchItem]=Field(min_length=1,max_length=20)

    @model_validator(mode='after')
    def unique(self):
        if len({x.task for x in self.changes})!=len(self.changes):
            raise ValueError('Each task may appear only once')
        return self


def iso(value):
    return value.astimezone(timezone.utc).isoformat().replace('+00:00','Z')


def scope(d):
    return dict(project=str(d.project),since=iso(d.since),
                employee=str(d.employee) if d.employee else None,
                step=d.step.casefold() if d.step else None)


KINDS={'task','version','comment','annotation','status_event','stage','project'}


def encode_cursor(d,until,last):
    ts,kind,ident=last
    value=dict(v=1,scope=scope(d),until=iso(until),last=[iso(ts),kind,str(ident)])
    return base64.urlsafe_b64encode(json.dumps(value,separators=(',',':')).encode()).decode().rstrip('=')


def parse_cursor(d):
    instant=now()
    require(d.since<=instant,'since cannot be in the future',422)
    if not d.cursor:return instant,None
    try:
        raw=json.loads(base64.urlsafe_b64decode(d.cursor+'='*(-len(d.cursor)%4)))
        require(raw['v']==1 and raw['scope']==scope(d),'Cursor does not match project, since or filters',422)
        until=datetime.fromisoformat(rfc3339(raw['until']).replace('Z','+00:00'))
        t,kind,ident=raw['last']
        ts=datetime.fromisoformat(rfc3339(t).replace('Z','+00:00'))
        if not(d.since<ts<=until<=instant and kind in KINDS):
            raise ValueError('Invalid cursor boundary')
        return until,(ts,kind,UUID(ident))
    except HTTPException:raise
    except (ValueError,KeyError,TypeError,AttributeError,UnicodeError,OverflowError):
        raise HTTPException(422,'Invalid change cursor') from None


def page(query,timestamp,ident,kind,d,until,last):
    """Every source receives the same upper watermark and stable merge key."""
    query=query.where(timestamp>d.since,timestamp<=until)
    if last:
        t,k,i=last
        if kind<k:query=query.where(timestamp>t)
        elif kind>k:query=query.where(timestamp>=t)
        else:query=query.where(or_(timestamp>t,and_(timestamp==t,ident>i)))
    return query.order_by(timestamp,ident).limit(d.limit+1)


def matching_tasks(s,u,d):
    query=select(Task.id).where(Task.project==d.project)
    if not management(u):
        conditions=[Task.employee==u.employee,Task.reviewer==u.employee]
        if u.role=='Supervisor':
            employee=s.get(Employee,u.employee)
            if employee:conditions.append(Task.department==employee.department)
        query=query.where(or_(*conditions))
    if d.employee:query=query.where(Task.employee==d.employee)
    if d.step:
        # Exact, case-insensitive cell code or existing pipeline stage name.
        step=d.step.casefold()
        query=query.where(or_(Task.id.in_(select(EpisodeWork.task).where(func.lower(EpisodeWork.step)==step)),
                              Task.stage.in_(select(Stage.id).where(Stage.project==d.project,func.lower(Stage.name)==step))))
    return query


def compact_text(value,limit=240):
    value=value or ''
    return (value[:limit]+'…') if len(value)>limit else value


def add(rows,kind,ts,ident,**fields):
    compact={'type':kind,'id':str(ident),'updated':iso(ts)}
    for name,value in fields.items():
        if value is None:continue
        compact[name]=str(value) if isinstance(value,UUID) else value
    rows.append(((ts,kind,ident),compact))


TASK_EVENTS=('TaskStarted','TaskBlocked','TaskStatusChanged','TaskAssigned','DeliverableSubmitted','DeliverableApproved','DeliverableRejected','DeliverableRevisionRequired')
STAGE_EVENTS=('StageReviewRequested','StageStatusChanged')


def get_changes(s,u,d):
    require(d.project in visible(s,u),'Project not found',404)
    until,last=parse_cursor(d)
    tids=matching_tasks(s,u,d)
    project_wide=d.employee is None and d.step is None
    # A filtered or non-manager view includes only stages associated with
    # matching accessible tasks. Director's unfiltered view gets all stages.
    stages=select(Stage.id).where(Stage.project==d.project)
    if not(project_wide and management(u)):
        stages=stages.where(Stage.id.in_(select(Task.stage).where(Task.id.in_(tids))))
    result=[]
    def collect(query,ts,ident,kind):
        return s.exec(page(query,ts,ident,kind,d,until,last)).all()
    for t in collect(select(Task).where(Task.id.in_(tids)),Task.updated,Task.id,'task'):
        add(result,'task',t.updated,t.id,name=compact_text(t.name,180),status=t.status,employee=t.employee,
            stage=t.stage,progress=t.progress,due=t.due.isoformat() if t.due else None)
    for v in collect(select(Deliverable).where(Deliverable.task.in_(tids)),Deliverable.updated,Deliverable.id,'version'):
        add(result,'version',v.updated,v.id,task=v.task,number=v.number,status=v.status,note=compact_text(v.note))
    comment_scope=Comment.task.in_(tids)
    if project_wide:comment_scope=or_(comment_scope,and_(Comment.project==d.project,Comment.task.is_(None)))
    for c in collect(select(Comment).where(comment_scope),Comment.updated,Comment.id,'comment'):
        add(result,'comment',c.updated,c.id,task=c.task,author=c.author,note=compact_text(c.note))
    assets=Asset.task.in_(tids)
    if project_wide:assets=or_(assets,Asset.task.is_(None))
    overlays=select(MediaReview.asset,MediaReview.updated,MediaReview.revision,MediaReview.editor,
                    func.jsonb_array_length(MediaReview.marks),Asset.task,Asset.version).join(Asset,Asset.id==MediaReview.asset).where(Asset.project==d.project,assets)
    for ident,updated,rev,editor,count,task,version in collect(overlays,MediaReview.updated,MediaReview.asset,'annotation'):
        add(result,'annotation',updated,ident,task=task,version=version,revision=rev,editor=editor,mark_count=count)
    for st in collect(select(Stage).where(Stage.id.in_(stages)),Stage.updated,Stage.id,'stage'):
        add(result,'stage',st.updated,st.id,name=compact_text(st.name,150),status=st.status)
    if project_wide:
        for p in collect(select(Project).where(Project.id==d.project),Project.updated,Project.id,'project'):
            add(result,'project',p.updated,p.id,name=compact_text(p.name,180),status=p.status)
    activity_scope=or_(and_(Activity.event.in_(TASK_EVENTS),Activity.entity.in_(tids)),
                       and_(Activity.event.in_(STAGE_EVENTS),Activity.entity.in_(stages)))
    if project_wide:activity_scope=or_(activity_scope,and_(Activity.event=='ProjectStatusChanged',Activity.entity==d.project))
    for a in collect(select(Activity).where(Activity.project==d.project,activity_scope),Activity.updated,Activity.id,'status_event'):
        changes=a.changes or {}
        before,after=changes.get('before'),changes.get('after')
        if isinstance(changes.get('status'),list) and len(changes['status'])==2:
            before,after=changes['status']
        # Never return full Activity.changes: it can contain arbitrary URLs and metadata.
        add(result,'status_event',a.updated,a.id,entity=a.entity,event=a.event,
            before=before if isinstance(before,str) else None,after=after if isinstance(after,str) else None,
            version=changes.get('version') if isinstance(changes.get('version'),str) else None,
            actor=a.actor,note=compact_text(changes['note']) if isinstance(changes.get('note'),str) else None)
    result.sort(key=lambda pair:pair[0])
    has_more=len(result)>d.limit
    selected=result[:d.limit]
    return {'changes':[item for _,item in selected],'since':iso(d.since),'until':iso(until),
            'has_more':has_more,'next_cursor':encode_cursor(d,until,selected[-1][0]) if has_more else None,
            'note':'Current-record polling, not full history or CDC: edits may coalesce, deletions are not reported; notes are previews. Finish pages before polling again. Overlap recent timestamps and deduplicate by type/id/updated; periodically reconcile with full listings.'}


def batch_task_work_status(s,u,d):
    """Lock all targets in a consistent order; share normal transition rules."""
    try:
        require(d.project in visible(s,u),'Project not found',404)
        tasks={}
        for change in sorted(d.changes,key=lambda c:c.task):
            t=s.get(Task,change.task,with_for_update=True)
            require(t and t.project==d.project and accessible(s,u,t) and leads(s,u,t.department),
                    'Task unavailable: '+str(change.task),404)
            tasks[change.task]=t
        p=s.get(Project,d.project,with_for_update=True)
        require(p and p.status not in ('Archived','Completed'),'Project is closed',409)
        # Validate all optimistic guards before applying any changes.
        for change in d.changes:
            t=tasks[change.task]
            if t.status==change.status:continue
            require((change.expected_status is None or t.status==change.expected_status) and
                    (change.expected_updated is None or t.updated==change.expected_updated),
                    'Task changed since it was read: '+str(t.id),409)
        results=[]
        for change in d.changes:
            t=tasks[change.task]
            changed=t.status!=change.status
            if changed:transition(s,u,t,change.status,change.note)
            results.append({'task':str(t.id),'status':t.status,'updated':iso(t.updated),'changed':changed})
        s.commit()
        return {'results':results,'changed_count':sum(r['changed'] for r in results)}
    except Exception:
        s.rollback()
        raise


AGENT_OPS={
    'get_changes':(Changes,get_changes,True,'Poll compact project changes since an RFC3339 timestamp. Optional exact assignee and production step/stage name filters. Repeat with next_cursor and unchanged project/since/filters; use until for the next poll, with overlap and deduplication. Changes can coalesce; deletions are not reported.'),
    'batch_task_work_status':(Batch,batch_task_work_status,False,'Atomically start or block up to 20 existing same-project tasks. Provide expected_status or exact expected_updated per task. Already-same status is skipped. All other tasks must satisfy normal transitions and guards; any invalid item rolls back the batch. Cannot approve, complete, publish or delete.'),
}
