"""Episode production and original workflow integration, using an independent PostgreSQL DB."""
from fastapi.testclient import TestClient
from backend.db import engine
from backend.main import app
from backend.files import local_store
import pytest

pytestmark=pytest.mark.skipif(engine.url.database!='twoshot_episodes_qa',reason='isolated episode QA DB required')

def test_episode_shots_and_dependencies(tmp_path,monkeypatch):
    monkeypatch.setattr(local_store,'root',tmp_path)
    with TestClient(app) as owner,TestClient(app) as mobile,TestClient(app) as guest:
        creds={'username':'director','password':'qa-passwd'}
        assert owner.post('/api/v1/auth/setup',json={**creds,'name':'QA Director'}).status_code==200
        assert mobile.post('/api/v1/auth/login',json=creds).status_code==200
        api='/api/v1/'
        def post(path,body=None,code=200,**kw):
            r=owner.post(api+path,json=body,**kw);assert r.status_code==code,r.text
            return r.json()
        me=owner.get(api+'workspace').json()['me']
        p=post('projects',{'name':'Episodes QA','kind':'Loop','manager':me})
        ep=post('episodes',{'project':p['id'],'code':'EP001','name':'Pilot'})
        d=owner.get(api+'episodes/'+ep['id']).json()
        assert len(d['shots'])==2 and len(d['work'])==13
        assert guest.get(api+'episodes/'+ep['id']).status_code==401
        assert mobile.get(api+'episodes/'+ep['id']).json()==d
        work={w['step']:w['task'] for w in d['work'] if not w['shot']}
        def move(t,status,code=200):return post('tasks/'+t+'/transition',{'status':status},code)
        def finish(t,note,filename=None):
            move(t,'In Progress')
            sub=post('deliverables',data={'project':p['id'],'task':t,'submission':'true','note':note},
                     **({'files':{'uploads':(filename,b'QA preview bytes')}} if filename else {}))
            post('reviews/'+sub['version']['id'],{'decision':'Approved','note':'QA approval'})
            move(t,'Completed')
            return sub
        move(work['character'],'In Progress',409)
        finish(work['idea'],'Idea')
        design=finish(work['character'],'New character','character.png')
        assert owner.get(api+'episodes/characters').json()[0]['asset']==design['assets'][0]
        finish(work['environment'],'Environment');finish(work['style'],'Style')
        third=post('episodes/'+ep['id']+'/shots',{'code':'SH030','name':'Third'})
        d=mobile.get(api+'episodes/'+ep['id']).json()
        assert len(d['shots'])==3 and len(d['work'])==17
        move(work['mix'],'In Progress',409)
        for sh in d['shots']:
            tasks={w['step']:w['task'] for w in d['work'] if w['shot']==sh['id']}
            move(tasks['render'],'In Progress',409)
            for step in ('layout','animation','render','editing'):
                finish(tasks[step],step,'preview.png')
        mix=finish(work['mix'],'Master','mix.mp4')
        assert owner.get(api+'workspace').json()['episodeWork']
        post('episodes/'+ep['id']+'/shots',{'code':'SH040','name':'Late'},409)
        copied=post('episodes',{'project':p['id'],'code':'EP002','name':'Reuse','character_mode':'reuse','character_source':design['assets'][0]})
        assert copied['character_source']==design['assets'][0]
        assert owner.patch(api+'projects/'+p['id'],json={'schedule':'2030-01-01T08:00:00Z'}).status_code==409
        assert owner.patch(api+'projects/'+p['id'],json={'status':'Archived'}).status_code==200
        assert owner.post(api+'projects/'+p['id']+'/purge',json={'name':p['name']}).status_code==200
        state=mobile.get(api+'workspace').json()
        assert not state['projects'] and not state['episodes'] and not state['shots'] and not state['episodeWork']
        assert state['me']==me
