"""Real local PostgreSQL playlist integration, never production."""
from uuid import uuid4
from fastapi.testclient import TestClient
from backend.db import engine, migrate
from backend.main import app
import pytest

pytestmark=pytest.mark.skipif(engine.url.database!='twoshot_playlist_qa', reason='isolated playlist DB required')


def test_playlist_grouping_sync_validation_cleanup(tmp_path,monkeypatch):
    from backend.files import local_store
    monkeypatch.setattr(local_store,'root',tmp_path)
    credentials={'username':'director','password':'test-password'}
    other_user={'username':'artist','password':'test-password'}
    with TestClient(app) as desktop,TestClient(app) as mobile,TestClient(app) as guest,TestClient(app) as artist:
        def post(path,body=None,**kw):
            r=desktop.post('/api/v1/'+path,json=body,**kw)
            assert r.status_code==200,r.text
            return r.json()
        post('auth/setup',{**credentials,'name':'QA'})
        assert mobile.post('/api/v1/auth/login',json=credentials).status_code==200
        me=desktop.get('/api/v1/workspace').json()['me']
        p=post('projects',{'name':'Playlist QA','manager':me})
        other=post('projects',{'name':'Other QA','manager':me})
        def upload(project,filenames):
            return post('deliverables',data={'project':project['id']},files=[('uploads',(n,b'preview')) for n in filenames])['assets']
        a,b,c=upload(p,['layout.mp4','anim.mp4','render.png'])
        unrelated=upload(other,['other.mp4'])[0]
        def shot(label,ids):
            return {'id':str(uuid4()),'label':label,'assets':ids,'primary':ids[0],'compare':ids[1] if len(ids)>1 else None,'fps':25,'still_seconds':2}
        first,second=shot('Shot 010',[a,b]),shot('Shot 020',[c])
        root='/api/v1/review-playlists'
        payload={'project':p['id'],'name':'Test cut','shots':[first,second]}
        created=desktop.post(root,json=payload)
        assert created.status_code==200,created.text
        pl=created.json()
        assert pl['revision']==1
        assert guest.get(root).status_code==401
        assert mobile.get(root).json()[0]['shots']==[first,second]
        bad=desktop.post(root,json={**payload,'shots':[shot('Foreign',[unrelated])]})
        assert bad.status_code==422
        reordered=[second,{**first,'primary':b,'compare':a}]
        update={'name':'New cut','revision':1,'shots':reordered}
        path=root+'/'+pl['id']
        assert mobile.put(path,json=update).status_code==200
        assert desktop.get(root).json()[0]['shots']==reordered
        assert desktop.put(path,json=update).status_code==409
        assert desktop.delete(path+'?revision=1').status_code==409
        # Test archive+purge deletes playlist along with previews, preserving other project.
        assert desktop.patch('/api/v1/projects/'+p['id'],json={'status':'Archived'}).status_code==200
        assert desktop.put(path,json={**update,'revision':2}).status_code==409
        assert desktop.post('/api/v1/projects/'+p['id']+'/purge',json={'name':p['name']}).status_code==200
        assert mobile.get(root).json()==[]
        assert {x['id'] for x in mobile.get('/api/v1/workspace').json()['projects']}=={other['id']}
        temp=desktop.post(root,json={'project':other['id'],'name':'Temp','shots':[shot('Shot 001',[unrelated])]}).json()
        assert desktop.delete(root+'/'+temp['id']+'?revision=1').status_code==200
        assert desktop.get('/api/v1/deliverables/'+unrelated+'/download?inline=true').status_code==200
