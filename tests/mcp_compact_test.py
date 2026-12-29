"""Local in-memory MCP query/transaction tests; no production connection."""
import json,os
from datetime import datetime,timezone,timedelta
from types import SimpleNamespace
os.environ.setdefault('DATABASE_URL','postgresql://localhost/twoshot_offline_only')
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy import event
from sqlmodel import SQLModel,Session,create_engine,select
import pytest
from fastapi import HTTPException
from backend.models import Department,Employee,Project,Stage,Task,Episode,Shot,EpisodeWork,Dependency,Deliverable,Asset,Comment,MediaReview
from backend.mcp_compact import AgentWork,tool_agent_work
from backend.mcp_tools import (ListProjects,ProjectRef,TaskRef,PreviewRef,tool_projects,tool_project,tool_task,tool_annotations,lean_schema,TOOLS)
from backend.mcp_agent_ops import Changes,Batch,get_changes,batch_task_work_status

@compiles(JSONB,'sqlite')
def compile_jsonb(type_,compiler,**kw):return 'JSON'

@pytest.fixture
def studio():
    eng=create_engine('sqlite://')
    @event.listens_for(eng,'connect')
    def functions(conn,rec):
        conn.create_function('jsonb_array_length',1,lambda x:len(json.loads(x)))
    SQLModel.metadata.create_all(eng)
    with Session(eng) as s:
        dep=Department(name='Test department');s.add(dep);s.flush()
        em=Employee(name='Director',department=dep.id);s.add(em);s.flush()
        u=SimpleNamespace(role='Director',employee=em.id)
        p=Project(name='Fixture Loop',manager=em.id,description='long description '*180)
        other=Project(name='Other',manager=em.id)
        s.add_all([p,other]);s.flush()
        st=Stage(project=p.id,name='Layout',position=1,department=dep.id,status='In Progress')
        st2=Stage(project=other.id,name='Layout',position=1,department=dep.id,status='In Progress')
        ep=Episode(project=p.id,name='Pilot',code='EP001');s.add_all([st,st2,ep]);s.flush()
        sh=Shot(episode=ep.id,name='Shot 1',code='SH010',position=1);s.add(sh);s.flush()
        def task(name,status='Assigned',project=p,stage=st):
            t=Task(name=name,project=project.id,stage=stage.id,department=dep.id,employee=em.id,reviewer=em.id,status=status,description='Task detailed instructions '*100);s.add(t);s.flush();return t
        a=task('EP001 SH010 Layout');b=task('EP001 SH010 Render')
        c=task('Second ready task');foreign=task('Other project task',project=other,stage=st2)
        s.add_all([EpisodeWork(task=a.id,episode=ep.id,shot=sh.id,step='layout'),EpisodeWork(task=b.id,episode=ep.id,shot=sh.id,step='render')]);s.flush()
        s.add(Dependency(task=b.id,requires=a.id))
        for i in range(1,6):
            v=Deliverable(task=a.id,number=i,author=em.id,note='Long version note '*130,status='Revision Required');s.add(v);s.flush()
            s.add(Asset(version=v.id,project=p.id,task=a.id,name=f'file{i}.mp4',size=1000,media_type='video/mp4',duration_ms=5000))
            s.add(Comment(task=a.id,author=em.id,note='Long comment '*130))
        s.commit()
        yield s,u,p,other,a,b,c,foreign

def test_compact_and_lookup(studio):
    s,u,p,_,a,b,c,_=studio
    assert 'description' not in tool_projects(s,u,ListProjects(query='fixture'))[0]
    assert tool_projects(s,u,ListProjects(query='fixture',detail=True))[0]['description']==p.description
    detail=tool_project(s,u,ProjectRef(project=p.id,include_people=True));assert detail['assignable_employees']
    r=tool_agent_work(s,u,AgentWork(project_name='fixture loop',episode_code='ep001',shot_code='sh010',step='render'))
    assert len(r['items'])==1 and r['items'][0]['id']==str(b.id)
    assert r['items'][0]['dependencies'][0]['id']==str(a.id)
    assert not r['items'][0]['ready_to_start'] and 'dependencies' in r['items'][0]['blocked_by']
    ready=tool_agent_work(s,u,AgentWork(project=p.id,ready_only=True))
    assert {t['id'] for t in ready['items']}=={str(a.id),str(c.id)}
    page=tool_agent_work(s,u,AgentWork(project=p.id,limit=1));assert page['next_offset']==1
    short=tool_task(s,u,TaskRef(task=a.id));long=tool_task(s,u,TaskRef(task=a.id,detail=True))
    assert len(short['versions'])==1 and short['versions'][0]['note_truncated']
    assert len(short['comments'])==3 and len(long['versions'])==5 and len(long['comments'])==5
    shortbytes=len(json.dumps(short,ensure_ascii=False,separators=(',',':')).encode())
    longbytes=len(json.dumps(long,ensure_ascii=False,separators=(',',':')).encode())
    assert shortbytes<longbytes/2
    print('Compact task JSON bytes:',shortbytes,'expanded:',longbytes)
    assert 'title' not in lean_schema(AgentWork.model_json_schema())
    assert {'get_agent_work','get_changes','batch_task_work_status'}<=TOOLS.keys()

def test_feed_and_atomic_batch(studio):
    s,u,p,_,a,b,c,foreign=studio
    instant=(datetime.now(timezone.utc)-timedelta(days=1)).isoformat()
    args={'project':p.id,'since':instant,'limit':2}
    page=get_changes(s,u,Changes(**args))
    assert page['has_more'] and page['next_cursor']
    nxt=get_changes(s,u,Changes(**args,cursor=page['next_cursor']))
    assert page['until']==nxt['until']
    assert not {x['id'] for x in page['changes']}&{x['id'] for x in nxt['changes']}
    with pytest.raises(HTTPException):batch_task_work_status(s,u,Batch(project=p.id,changes=[{'task':a.id,'status':'In Progress','expected_status':'Assigned'},{'task':b.id,'status':'In Progress','expected_status':'Assigned'}]))
    assert s.get(Task,a.id).status=='Assigned' # rollback all because render depends on layout
    r=batch_task_work_status(s,u,Batch(project=p.id,changes=[{'task':a.id,'status':'In Progress','expected_status':'Assigned'},{'task':c.id,'status':'In Progress','expected_status':'Assigned'}]))
    assert r['changed_count']==2
    replay=batch_task_work_status(s,u,Batch(project=p.id,changes=[{'task':a.id,'status':'In Progress','expected_status':'Assigned'}]))
    assert replay['changed_count']==0
    with pytest.raises(HTTPException):batch_task_work_status(s,u,Batch(project=p.id,changes=[{'task':foreign.id,'status':'Blocked','expected_status':'Assigned'}]))
