from backend.main import app
from backend.db import engine, migrate
from sqlalchemy import text
from fastapi.testclient import TestClient
from uuid import uuid4
from secrets import token_urlsafe

def test_workflow():
    assert engine.url.database=='twoshot_checks'
    password=token_urlsafe(16)
    def post(path,code=200,**body):
        response=client.post('/api/v1/'+path,json=body)
        assert response.status_code==code,response.text
        return response.json()
    def state():
        res=client.get('/api/v1/workspace')
        assert res.status_code==200,res.text
        return res.json()
    with TestClient(app) as client:
        with engine.begin() as db:
            db.execute(text('truncate employee, project, activity, calendar cascade'))
        migrate()
        assert client.get('/api/v1/workspace').status_code==401
        post('auth/setup',username='director',name='Test',password=password)
        post('auth/setup',403,username='extra',name='Another',password=password)
        studio=state()
        assert len(studio['departments'])==16
        dept=studio['departments'][0]['id']
        me=studio['me']
        emp=post('employees',name='Animator',department=dept)
        post('users',username='artist',password=password,employee=emp['id'],role='Employee')
        post('projects',422,name='    ',manager=me)
        project=post('projects',name='Test film',manager=me)
        pid=project['id']
        stages=sorted(state()['pipeline'],key=lambda x:x['position'])
        assert len(stages)==13
        for order in (0,1):
            result=client.patch('/api/v1/pipeline/'+stages[-1]['id'],json={'position':order})
            assert result.status_code in (409,422),result.text
        assert client.patch('/api/v1/pipeline/'+stages[-1]['id'],
                            json={'position':14,'dependency':None}).status_code==409
        assert client.patch('/api/v1/pipeline/'+stages[-1]['id'],
                            json={'position':14}).status_code==200
        assert client.patch('/api/v1/pipeline/'+stages[1]['id'],
                            json={'position':15}).status_code==409
        assert client.patch('/api/v1/pipeline/'+stages[0]['id'],json={'gate':False}).status_code==409
        assert client.patch('/api/v1/pipeline/'+stages[1]['id'],json={'dependency':None}).status_code==409
        assert client.patch('/api/v1/projects/'+pid,json={'schedule':'2030-01-01T08:00:00Z'}).status_code==409
        post('calendar',422,name='Invalid event',kind='Meeting',start='2028-01-01T11:00:00Z',end='2028-01-01T10:00:00Z')
        post('calendar',name='Training',kind='Training',employee=me,start='2028-01-01T09:00:00Z',end='2028-01-01T10:00:00Z')
        assert len(state()['calendar'])==1
        entry='/api/v1/calendar/'+state()['calendar'][0]['id']
        assert client.patch(entry,json={'project':pid}).status_code==200
        assert state()['calendar'][0]['project']==pid
        assert client.patch(entry,json={'project':None}).status_code==200
        assert state()['calendar'][0]['project'] is None
        def move(row,status,code=200,kind='tasks'):
            return post(f"{kind}/{row['id']}/transition",code,status=status)
        for resource,record in [('projects',pid),('pipeline',stages[0]['id'])]:
            resp=client.patch('/api/v1/'+resource+'/'+record,json={'due':'2020-01-01'})
            assert resp.status_code==200,resp.text
        notices=state()['notifications']
        assert len([n for n in notices if n['reminder']])==2
        assert len(state()['notifications'])==len(notices)
        post('notifications/read')
        assert all(n['seen'] for n in state()['notifications'])
        move(stages[1],'In Progress',409,'pipeline')
        move(stages[0],'In Progress',200,'pipeline')
        def task(name):
            return post('tasks',name=name,project=pid,stage=stages[0]['id'],department=dept,
                        employee=emp['id'],reviewer=me)
        a,b=task('Test task'),task('Dependent')
        assert a['status']=='Assigned'
        post('dependencies',task=b['id'],requires=a['id'])
        post('dependencies',409,task=a['id'],requires=b['id'])
        move(b,'In Progress',409)
        move(a,'Completed',409)
        manager=client.cookies.get('studio')
        client.delete('/api/v1/auth/session')
        post('auth/login',401,username='artist',password='invalid000')
        post('auth/login',username='artist',password=password)
        post('projects',403,name='No',manager=me)
        move(a,'In Progress')
        def submit():
            res=client.post('/api/v1/deliverables',data=dict(project=pid,task=a['id'],submission='true',note='Frames'),
                            files={'uploads':('example.txt',b'shot')})
            assert res.status_code==200,res.text
            return res.json()['version']['id']
        first=submit()
        post('reviews/'+first,403,decision='Approved',note='No')
        post('auth/login',username='director',password=password)
        post('reviews/'+first,decision='Revision Required',note='Fix timing')
        move(a,'In Progress')
        second=submit()
        assert client.patch('/api/v1/projects/'+pid,json={'status':'Archived'}).status_code==200
        post('reviews/'+second,409,decision='Approved',note='Project closed')
        assert state()['versions'][0]['status']=='Waiting for Review'
        assert client.patch('/api/v1/projects/'+pid,json={'status':'Active'}).status_code==200
        post('reviews/'+second,decision='Approved',note='OK')
        post('reviews/'+second,409,decision='Rejected',note='No')
        move(a,'Completed')
        move(b,'In Progress')
        move(stages[0],'Waiting for Review',409,'pipeline')
        post('auth/login',username='artist',password=password)
        post('units',403,project=pid,department=dept)
        assert client.patch('/api/v1/tasks/'+a['id'],json={'progress':10}).status_code==403
        post('auth/login',username='director',password=password)
        move(b,'Cancelled')
        move(b,'Backlog')
        move(b,'Cancelled')
        move(stages[0],'Waiting for Review',200,'pipeline')
        move(b,'Backlog',409)
        post('users',username='artist',password=password,employee=emp['id'],role='Manager')
        post('auth/login',username='artist',password=password)
        move(stages[0],'Approved',403,'pipeline')
        post('auth/login',username='director',password=password)
        assert next(t for t in state()['pipeline'] if t['id']==stages[0]['id'])['status']=='Waiting for Review'
        move(stages[0],'Approved',200,'pipeline')
        move(b,'Backlog',409)
        move(stages[1],'In Progress',200,'pipeline')
        post('calendar',name='Workshop',kind='Training',employee=emp['id'],project=pid,
             start='2028-02-01T10:00:00Z',end='2028-02-01T11:00:00Z')
        assert len(state()['calendar'])==2
        post('favorites',project=pid)
        post('favorites',409,project=pid)
        assert len(state()['favorites'])==1
        assert client.get('/api/v1/projects',params={'search':'test','limit':1}).json()['total']==1
        assert client.get('/api/v1/projects',params={'sort':'password'}).status_code==422
        assert client.get('/api/v1/tasks',params={'limit':-1}).status_code==422
        assert client.post('/api/v1/comments',json={'note':'Direction','project':pid}).status_code==200
        assert state()['comments'][0]['note']=='Direction'

        res=client.patch('/api/v1/projects/'+pid,json={'name':'Renamed'})
        assert res.status_code==200,res.text
        data=state()
        assert len(data['versions'])==2 and len(data['reviews'])==2
        assert data['projects'][0]['name']=='Renamed' and data['notifications']
        for asset in data['assets']:
            assert client.get('/api/v1/deliverables/'+asset['id']+'/download').content==b'shot'
        assert {'TaskAssigned','TaskStarted','DeliverableSubmitted','DeliverableApproved'}<={x['event'] for x in data['activity']}
        assert client.get('/api/v1/reports').json()['completed']==1

        # Complete every remaining stage, including a director review at each gate.
        for stage in stages[1:]:
            if stage['id']!=stages[1]['id']:
                move(stage,'In Progress',200,'pipeline')
            if not stage['gate']:
                move(stage,'Completed',200,'pipeline')
                continue
            shot=post('tasks',name='Delivery '+stage['name'],project=pid,stage=stage['id'],
                      department=dept,employee=me,reviewer=me)
            move(shot,'In Progress')
            submitted=client.post('/api/v1/deliverables',data=dict(
                project=pid,task=shot['id'],submission='true',note='Final version'))
            assert submitted.status_code==200,submitted.text
            post('reviews/'+submitted.json()['version']['id'],decision='Approved',note='Reviewed')
            move(shot,'Completed')
            move(stage,'Waiting for Review',200,'pipeline')
            move(stage,'Approved',200,'pipeline')

        gates=[x for x in state()['pipeline'] if x['gate']]
        assert len(gates)==5 and all(x['status']=='Approved' for x in gates)
        schedule={'schedule':'2028-04-09T00:20:00+03:30'}
        post('auth/login',username='artist',password=password)
        assert client.patch('/api/v1/projects/'+pid,json=schedule).status_code==403
        post('auth/login',username='director',password=password)
        assert client.patch('/api/v1/projects/'+pid,json=schedule).status_code==200
        urls={'youtube':'https://youtu.be/testqa','instagram':'https://www.instagram.com/reel/testqa/'}
        assert client.patch('/api/v1/projects/'+pid,json={'instagram':urls['instagram']}).status_code==422
        assert client.patch('/api/v1/projects/'+pid,json=urls).status_code==200
        assert client.patch('/api/v1/projects/'+pid,json={'status':'Completed'}).status_code==200
        result=state()
        assert result['projects'][0]['status']=='Completed'
        assert all(st['finished'] for st in result['pipeline'])
        assert client.delete('/api/v1/auth/session').status_code==200
        assert client.get('/api/v1/workspace').status_code==401
        with engine.begin() as db:
            db.execute(text('truncate employee, project, activity, calendar cascade'))

