"""Real PostgreSQL, independent authenticated sessions; never use the production DB."""
from uuid import uuid4
from fastapi.testclient import TestClient
from sqlalchemy import text
from backend.db import engine, migrate
from backend.main import app
import pytest

pytestmark = pytest.mark.skipif(engine.url.database != 'twoshot_review_qa', reason='isolated review DB required')


def test_version_scoped_media_review(tmp_path, monkeypatch):
    from backend.files import local_store
    monkeypatch.setattr(local_store, 'root', tmp_path)
    creds = {'username':'director','password':'test-password'}
    with TestClient(app) as desktop, TestClient(app) as mobile, TestClient(app) as guest:
        with engine.begin() as conn:
            conn.execute(text('TRUNCATE employee, project, activity, calendar CASCADE'))
        migrate()
        def post(path, body=None, **kwargs):
            r = desktop.post('/api/v1/'+path, json=body, **kwargs)
            assert r.status_code == 200, r.text
            return r.json()
        def workspace():
            return desktop.get('/api/v1/workspace').json()
        post('auth/setup', {**creds,'name':'QA'})
        assert mobile.post('/api/v1/auth/login',json=creds).status_code==200
        me = workspace()['me']
        project = post('projects', {'name':'Annotation QA','manager':me})
        stage = min(workspace()['pipeline'], key=lambda x:x['position'])
        artist=post('employees',{'name':'QA artist','department':stage['department']})
        task = post('tasks',{'name':'Shot','project':project['id'],'stage':stage['id'],
                       'department':stage['department'],'employee':artist['id'],'reviewer':me})
        fields={'project':project['id'],'task':task['id']}
        # Follow the existing stage/task workflow to create immutable versions.
        from backend.models import Stage,Task
        from sqlmodel import Session
        from uuid import UUID
        with Session(engine) as s:
            st=s.get(Stage,UUID(stage['id'])); st.status='In Progress'
            t=s.get(Task,UUID(task['id']));t.status='In Progress';s.add_all([st,t]);s.commit()
        v1=post('deliverables',data={**fields,'submission':'true','note':'v1'},
                files=[('uploads',('shot.png',b'unchanged image')),('uploads',('shot.mp4',b'unchanged video'))])
        image, video=v1['assets']
        def path(a):return '/api/v1/media-reviews/'+a
        assert guest.get(path(image)).status_code==401
        assert desktop.get(path(image)).json()['version']==v1['version']['id']
        def shape(kind='arrow',**extras):
            return {**{'id':str(uuid4()),'kind':kind,'points':[{'x':.1,'y':.2},{'x':.5,'y':.8}],
                    'color':'#ff0000','width':.005,'text':'','comment':'QA mark'},**extras}
        marks=[shape(),shape('rect'),shape('ellipse'),shape('pen'),shape('text',points=[{'x':.3,'y':.2}],text='سلام')]
        r=desktop.put(path(image),json={'revision':0,'marks':marks})
        assert r.status_code==200,r.text
        assert mobile.get(path(image)).json()['marks']==r.json()['marks']
        assert desktop.get('/api/v1/deliverables/'+image+'/download?inline=true').content==b'unchanged image'
        assert mobile.put(path(image),json={'revision':0,'marks':[]}).status_code==409
        changed=marks[1:];changed[0]['comment']='Edited'
        r=mobile.put(path(image),json={'revision':1,'marks':changed})
        assert r.status_code==200,r.text
        assert desktop.get(path(image)).json()['marks'][0]['comment']=='Edited'
        assert desktop.put(path(video),json={'revision':0,'marks':marks}).status_code==422
        vm=shape(time_ms=400,frame=10,frame_rate=25)
        r=desktop.put(path(video),json={'revision':0,'fps':25,'marks':[vm]})
        assert r.status_code==200,r.text
        assert mobile.get(path(video)).json()['marks'][0]['frame']==10
        assert desktop.put(path(video),json={'revision':1,'fps':25,'marks':[shape(time_ms=400,frame=99,frame_rate=25)]}).status_code==422
        assert desktop.put(path(image),json={'revision':2,'marks':[shape(points=[{'x':-1,'y':.5},{'x':.5,'y':.8}])]}).status_code==422
        assert desktop.get(path(video)).json()['marks'][0]['time_ms']==400
        post('reviews/'+v1['version']['id'],{'decision':'Revision Required','note':'See annotations'})
        with Session(engine) as s:
            t=s.get(Task,UUID(task['id']));t.status='In Progress';s.add(t);s.commit()
        v2=post('deliverables',data={**fields,'submission':'true','note':'v2'},files={'uploads':('shot.png',b'new original')})
        assert desktop.get(path(v2['assets'][0])).json()['marks']==[]
        assert desktop.get(path(image)).json()['marks'][0]['comment']=='Edited'
        post('reviews/'+v2['version']['id'],{'decision':'Approved','note':'Approved'})
        assert mobile.get(path(video)).json()['marks'][0]['frame']==10
        assert desktop.get('/api/v1/deliverables/'+video+'/download?inline=true').content==b'unchanged video'

        assert desktop.post('/api/v1/projects/'+project['id']+'/purge',json={'name':project['name']}).status_code==409
        # Archive before permanent removal; unrelated director and project survive.
        other=post('projects',{'name':'Keep this','manager':me})
        r=desktop.patch('/api/v1/projects/'+project['id'],json={'status':'Archived'})
        assert r.status_code==200,r.text
        assert desktop.post('/api/v1/projects/'+project['id']+'/purge',json={'name':'wrong'}).status_code==409
        assert guest.post('/api/v1/projects/'+project['id']+'/purge',json={'name':project['name']}).status_code==401
        r=desktop.post('/api/v1/projects/'+project['id']+'/purge',json={'name':project['name']})
        assert r.status_code==200,r.text
        assert mobile.get(path(image)).status_code==404
        assert workspace()['me']==me and {x['id'] for x in workspace()['projects']}=={other['id']}
