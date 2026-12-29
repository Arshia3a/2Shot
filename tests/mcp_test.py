"""Real PostgreSQL test of a private OAuth + MCP session. Never run on live data."""
import base64
import json
from hashlib import sha256
from secrets import token_urlsafe
from urllib.parse import urlsplit,parse_qs
from fastapi.testclient import TestClient
from sqlalchemy import text
from backend.db import engine,migrate
from backend.main import app
import pytest
pytestmark=pytest.mark.skipif(engine.url.database!='twoshot_mcp_qa',reason='isolated MCP QA DB required')

def test_oauth_and_private_tools():
    with TestClient(app) as owner, TestClient(app) as connector:
        with engine.begin() as conn:
            conn.execute(text('TRUNCATE employee, project, activity, calendar, mcpclient CASCADE'))
        migrate()
        assert owner.post('/api/v1/auth/setup',json={'name':'QA Director','username':'director','password':'qa-passwd'}).status_code==200
        root='http://testserver';resource=root+'/mcp'
        assert connector.get('/.well-known/oauth-protected-resource/mcp').json()['resource']==resource
        assert connector.get('/.well-known/oauth-authorization-server').json()['code_challenge_methods_supported']==['S256']
        initial={'jsonrpc':'2.0','id':1,'method':'initialize','params':{'protocolVersion':'2025-11-25'}}
        assert connector.post('/mcp',json=initial).status_code==401
        assert connector.post('/mcp/register',json={'redirect_uris':['https://example.org/oauth']}).status_code==422
        redirect='https://chatgpt.com/connector_platform_oauth_redirect'
        r=connector.post('/mcp/register',json={'redirect_uris':[redirect],'token_endpoint_auth_method':'none'})
        assert r.status_code==201,r.text
        client_id=r.json()['client_id']
        def grant(write):
            verifier=token_urlsafe(48)
            cc=base64.urlsafe_b64encode(sha256(verifier.encode()).digest()).rstrip(b'=').decode()
            data={'client_id':client_id,'redirect_uri':redirect,'code_challenge':cc,'code_challenge_method':'S256',
                  'response_type':'code','resource':resource,'scope':'studio:read studio:write','state':token_urlsafe(16)}
            page=owner.get('/mcp/authorize',params=data)
            assert page.status_code==200 and 'Authorize 2Shot' in page.text
            assert owner.post('/mcp/authorize',data={**data,'decision':'allow'},headers={'Origin':'https://evil.example'},follow_redirects=False).status_code==403
            res=owner.post('/mcp/authorize',data={**data,'decision':'allow','allow_write':'yes' if write else ''},headers={'Origin':root},follow_redirects=False)
            assert res.status_code==303,res.text
            fields=parse_qs(urlsplit(res.headers['location']).query)
            assert fields['iss']==[root] and fields['state']==[data['state']]
            token_data={'client_id':client_id,'redirect_uri':redirect,'resource':resource,'grant_type':'authorization_code','code':fields['code'][0],'code_verifier':verifier}
            assert connector.post('/mcp/token',data={**token_data,'code_verifier':'wrong'}).status_code==400
            result=connector.post('/mcp/token',data=token_data)
            assert result.status_code==200,result.text
            assert connector.post('/mcp/token',data=token_data).status_code==400
            return result.json()
        def call(access,name,args):
            r=connector.post('/mcp',headers={'Authorization':'Bearer '+access},json={'jsonrpc':'2.0','id':2,'method':'tools/call','params':{'name':name,'arguments':args}})
            assert r.status_code==200,r.text
            return r.json()['result']
        readonly=grant(False)
        assert readonly['scope']=='studio:read'
        header={'Authorization':'Bearer '+readonly['access_token']}
        assert connector.post('/mcp',json=initial,headers=header).json()['result']['serverInfo']['name']=='2Shot Studio'
        ls=connector.post('/mcp',headers=header,json={'jsonrpc':'2.0','id':2,'method':'tools/list'})
        assert {x['name'] for x in ls.json()['result']['tools']}=={'list_projects','get_project','list_tasks','get_task','get_review_annotations','list_review_playlists','get_review_playlist','list_episodes','get_episode','create_episode','create_project','create_task','add_task_comment','change_task_work_status'}
        assert call(readonly['access_token'],'create_project',{'name':'must not be created'})['isError']
        assert not call(readonly['access_token'],'list_projects',{})['isError']
        writable=grant(True);a=writable['access_token']
        def ok(name,args):
            r=call(a,name,args);assert not r['isError'],r
            return json.loads(r['content'][0]['text'])
        p=ok('create_project',{'name':'MCP QA'})
        assert p['status']=='Planned'
        detail=ok('get_project',{'project':p['id']})
        assert len(detail['stages'])==13
        ep=ok('create_episode',{'project':p['id'],'code':'EP1','name':'QA episode'})
        assert len(ok('get_episode',{'episode':ep['id']})['shots'])==2
        assert ok('list_episodes',{'project':p['id']})[0]['id']==ep['id']
        playlist=owner.post('/api/v1/review-playlists',json={'project':p['id'],'name':'QA cut','shots':[]}).json()
        assert ok('get_review_playlist',{'playlist':playlist['id']})['name']=='QA cut'
        assert ok('list_review_playlists',{'project':p['id']})[0]['id']==playlist['id']
        stage=detail['stages'][0]
        t=ok('create_task',{'name':'QA shot','project':p['id'],'stage':stage['id'],'department':stage['department']})
        ok('add_task_comment',{'task':t['id'],'note':'QA notes from connected ChatGPT'})
        assert ok('get_task',{'task':t['id']})['comments'][0]['note']=='QA notes from connected ChatGPT'
        # Cannot skip the existing workflow or change to final approval.
        assert call(a,'change_task_work_status',{'task':t['id'],'status':'Approved'})['isError']
        refresh={'grant_type':'refresh_token','client_id':client_id,'resource':resource,'refresh_token':writable['refresh_token']}
        new=connector.post('/mcp/token',data=refresh)
        assert new.status_code==200,new.text
        assert connector.post('/mcp/token',data=refresh).status_code==400
        assert connector.post('/mcp',json=initial,headers={'Authorization':'Bearer '+a}).status_code==401
        assert owner.get('/api/v1/mcp/connections').json()['active']==2
        assert owner.delete('/api/v1/mcp/connections').status_code==200
        assert connector.post('/mcp',json=initial,headers={'Authorization':'Bearer '+new.json()['access_token']}).status_code==401
        assert owner.get('/api/v1/mcp/connections').json()['active']==0
        assert owner.get('/api/v1/workspace').status_code==200
