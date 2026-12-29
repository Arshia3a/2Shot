"""Director-managed episode/shot board. Existing Task/Deliverable/Review stay authoritative."""
from typing import Literal
from uuid import UUID
from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field
from sqlmodel import select
from .resources import DB, User
from .models import Episode, Shot, EpisodeWork, Project, Stage, Task, Department, Dependency, Asset, Deliverable, now
from .access import require, management
from .workflow import visible, accessible, get, emit

episodes=APIRouter(prefix='/api/v1/episodes',tags=['Episodes and shots'])

PRE=[('idea','Idea','Development'),('character','Character','Character Design'),
     ('environment','Environment','Visual Development'),('style','Style','Concept Art and Look Development')]
SHOT=[('layout','Layout','Layout and Pre-production'),('animation','Animation','Animation Production'),
      ('render','Render','Rendering'),('editing','Editing','Editing and Post-production')]
MIX=('mix','Final mix','Sound Design')

class Input(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
class NewEpisode(Input):
    project:UUID
    code:str=Field(min_length=1,max_length=40)
    name:str=Field(min_length=1,max_length=180)
    character_mode:Literal['design','reuse']='design'
    character_source:UUID|None=None
    shot_count:int=Field(2,ge=1,le=30)
class NewShot(Input):
    code:str=Field(min_length=1,max_length=40)
    name:str=Field(min_length=1,max_length=180)

def authorize(s,u,pid,write=False):
    p=s.get(Project,pid,with_for_update=write)
    require(p and p.id in visible(s,u),'Project not found',404)
    if write:
        require(management(u),'Manager permission required')
        require(p.status not in ('Completed','Archived'),'Project is closed',409)
    return p

def ep_get(s,u,ident,write=False):
    ep=s.get(Episode,ident,with_for_update=write)
    require(ep,'Episode not found',404)
    p=authorize(s,u,ep.project,write)
    return ep,p

def stage_for(s,pid,name):
    st=s.exec(select(Stage).where(Stage.project==pid,Stage.name==name)).first()
    require(st and st.department and not get(s,Department,st.department).archived,
            'Restore production stage or department: '+name,409)
    return st

def create_work(s,u,ep,shot,step,requires=()):
    key,label,stage_name=step
    stage=stage_for(s,ep.project,stage_name)
    if key=='character':label='Design character' if ep.character_mode=='design' else 'Select existing character'
    title=f'{ep.code} · '+(f'{shot.code} · ' if shot else '')+label
    t=Task(name=title,project=ep.project,stage=stage.id,department=stage.department,employee=u.employee,
           reviewer=u.employee,status='Assigned')
    s.add(t);s.flush()
    s.add(EpisodeWork(task=t.id,episode=ep.id,shot=shot.id if shot else None,step=key));s.flush()
    for dep in requires:s.add(Dependency(task=t.id,requires=dep))
    return t

def valid_character(s,u,asset_id):
    a=s.get(Asset,asset_id)
    require(a and a.task and a.version and a.storage!='link','Choose an uploaded approved character preview',422)
    t=get(s,Task,a.task);w=s.get(EpisodeWork,t.id);v=get(s,Deliverable,a.version)
    require(w and w.step=='character' and accessible(s,u,t) and v.task==t.id and v.status=='Approved',
            'Character source must be an approved character-design version',422)
    ep=get(s,Episode,w.episode)
    require(ep.character_mode=='design','Choose the original character design',422)
    return a

def add_shot_records(s,u,ep,code,name,pos,style):
    shot=Shot(episode=ep.id,code=code,name=name,position=pos)
    s.add(shot);s.flush()
    prev=style
    for step in SHOT:
        t=create_work(s,u,ep,shot,step,[prev]);prev=t.id
    return shot,prev

@episodes.get('')
def list_episodes(s:DB,u:User,project:UUID|None=None):
    ids=visible(s,u)
    if project:authorize(s,u,project);ids={project}
    return list(s.exec(select(Episode).where(Episode.project.in_(ids)).order_by(Episode.created)).all())

@episodes.get('/characters')
def characters(s:DB,u:User):
    # Reuse only an actual design preview of an approved version, never a private
    # account/staff record or arbitrary file. Keep originals independent.
    ids=visible(s,u)
    rows=s.exec(select(Asset,Deliverable,Task,EpisodeWork,Episode).join(Deliverable,Asset.version==Deliverable.id)
        .join(Task,Asset.task==Task.id).join(EpisodeWork,EpisodeWork.task==Task.id)
        .join(Episode,Episode.id==EpisodeWork.episode)
        .where(Asset.project.in_(ids),EpisodeWork.step=='character',Episode.character_mode=='design',Deliverable.status=='Approved')
        .order_by(Asset.created.desc()).limit(200)).all()
    return [{'asset':str(a.id),'name':a.name,'episode':e.name,'code':e.code,'version':v.number,'media_type':a.media_type}
            for a,v,t,w,e in rows if accessible(s,u,t) and a.media_type.startswith(('image/','video/'))]

@episodes.get('/{ident}')
def detail(ident:UUID,s:DB,u:User):
    e,p=ep_get(s,u,ident)
    work=s.exec(select(EpisodeWork).where(EpisodeWork.episode==e.id)).all()
    return {'episode':e,'shots':s.exec(select(Shot).where(Shot.episode==e.id).order_by(Shot.position)).all(),
            'work':[w for w in work if accessible(s,u,get(s,Task,w.task))]}

@episodes.post('')
def create_episode(data:NewEpisode,s:DB,u:User):
    p=authorize(s,u,data.project,True)
    require(len(s.exec(select(Episode.id).where(Episode.project==p.id)).all())<200,'Maximum 200 episodes per project',422)
    if data.character_mode=='reuse':
        require(data.character_source,'Choose an approved character',422);valid_character(s,u,data.character_source)
    else:require(data.character_source is None,'New character design does not take a previous source',422)
    e=Episode(project=p.id,code=data.code,name=data.name,character_mode=data.character_mode,character_source=data.character_source)
    s.add(e);s.flush()
    prev=None
    for step in PRE:
        t=create_work(s,u,e,None,step,[prev] if prev else []);prev=t.id
    finals=[]
    for i in range(1,data.shot_count+1):
        _,last=add_shot_records(s,u,e,f'SH{10*i:03d}',f'Shot {i}',i,prev);finals.append(last)
    create_work(s,u,e,None,MIX,finals)
    emit(s,u,p,'EpisodeCreated',{'episode':str(e.id),'code':e.code,'shots':data.shot_count},detail=e.name)
    s.commit();s.refresh(e)
    return e

@episodes.post('/{ident}/shots')
def create_shot(ident:UUID,data:NewShot,s:DB,u:User):
    e,p=ep_get(s,u,ident,True)
    work=s.exec(select(EpisodeWork).where(EpisodeWork.episode==e.id)).all()
    style=next(w.task for w in work if w.step=='style' and not w.shot)
    mix_id=next(w.task for w in work if w.step=='mix')
    mix=s.get(Task,mix_id,with_for_update=True)
    require(mix.status in ('Backlog','Assigned'),'Add shots before starting final mix',409)
    prev=list(s.exec(select(Shot).where(Shot.episode==e.id)).all())
    require(len(prev)<100,'Maximum 100 shots per episode',422)
    sh,last=add_shot_records(s,u,e,data.code,data.name,max((x.position for x in prev),default=0)+1,style)
    s.add(Dependency(task=mix_id,requires=last))
    emit(s,u,p,'ShotCreated',{'episode':str(e.id),'shot':str(sh.id),'code':sh.code},detail=sh.name)
    s.commit();s.refresh(sh)
    return sh
