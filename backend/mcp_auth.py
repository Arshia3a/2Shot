"""Private, same-origin OAuth 2.1 authorization code + PKCE for the 2Shot MCP resource.

Compatible with ChatGPT and native Codex clients. No API keys or user passwords are ever passed to tools. The normal studio account
authenticates the owner, and grant/token records are separate and revocable.
"""
import base64
import html
import json
import re
from datetime import timedelta
from hashlib import sha256
from secrets import token_urlsafe, compare_digest
from urllib.parse import urlencode
from fastapi import APIRouter, Request, Form, HTTPException
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, text
from sqlmodel import select
from .settings import hosted, public_host
from .resources import DB, User
from .models import Account, Employee, MCPClient, MCPGrant, MCPToken, now
from .access import user, require, digest

oauth=APIRouter(tags=['MCP authorization'])
SCOPES={'studio:read','studio:write'}
SUPPORTED_SCOPE='studio:read studio:write'

def issuer(request):
    return 'https://'+public_host if hosted else str(request.base_url).rstrip('/')

def resource(request): return issuer(request)+'/mcp'

def challenge(request):
    return {'WWW-Authenticate':'Bearer resource_metadata="'+issuer(request)+'/.well-known/oauth-protected-resource/mcp", scope="'+SUPPORTED_SCOPE+'"'}

def token_error(error,description,status=400):
    return JSONResponse({'error':error,'error_description':description},status_code=status,headers={'Cache-Control':'no-store','Pragma':'no-cache'})

def protected(request):
    return {'resource':resource(request),'authorization_servers':[issuer(request)],
            'scopes_supported':sorted(SCOPES),'bearer_methods_supported':['header'],
            'resource_name':'2Shot Studio'}
@oauth.get('/.well-known/oauth-protected-resource')
@oauth.get('/.well-known/oauth-protected-resource/mcp')
def protected_metadata(request:Request): return protected(request)

@oauth.get('/.well-known/oauth-authorization-server')
def oauth_metadata(request:Request):
    root=issuer(request)
    return {'issuer':root,'authorization_endpoint':root+'/mcp/authorize','token_endpoint':root+'/mcp/token',
            'registration_endpoint':root+'/mcp/register','code_challenge_methods_supported':['S256'],
            'response_types_supported':['code'],'grant_types_supported':['authorization_code','refresh_token'],
            'token_endpoint_auth_methods_supported':['none'],'scopes_supported':sorted(SCOPES),
            'authorization_response_iss_parameter_supported':True}

class Registration(BaseModel):
    redirect_uris:list[str]=Field(min_length=1,max_length=1)
    client_name:str=Field(default='ChatGPT',max_length=120)
    token_endpoint_auth_method:str='none'
    grant_types:list[str]=Field(default_factory=lambda:['authorization_code','refresh_token'],max_length=2)
    response_types:list[str]=Field(default_factory=lambda:['code'],max_length=1)

def redirect_identity(uri):
    """Return the exact web callback, or a native loopback callback without its port.

    RFC 8252 allows native OAuth clients to use an ephemeral port on an IP-literal
    loopback listener. Only the known Codex callback shapes are accepted; no
    domains, userinfo, query strings, fragments, arbitrary paths or external IPs.
    Grants still bind to the exact requested URI including port.
    """
    if uri=='https://chatgpt.com/connector_platform_oauth_redirect' or re.fullmatch(
            r'https://chatgpt\.com/connector/oauth/[A-Za-z0-9_-]{1,128}',uri):
        return uri
    loopback=re.fullmatch(r'http://127\.0\.0\.1(?::([1-9][0-9]{0,4}))?(/callback(?:/[A-Za-z0-9_-]{1,128})?)',uri)
    if loopback and (loopback[1] is None or int(loopback[1])<=65535):
        return 'http://127.0.0.1'+loopback[2]
    return None

def allowed_redirect(uri):
    return redirect_identity(uri) is not None

@oauth.post('/mcp/register',status_code=201)
def register(data:Registration,s:DB):
    redirect=data.redirect_uris[0]
    identity=redirect_identity(redirect)
    require(identity is not None,'Only ChatGPT and native Codex loopback callback URLs may be registered',422)
    require(data.token_endpoint_auth_method=='none' and set(data.grant_types)<={'authorization_code','refresh_token'}
            and 'authorization_code' in data.grant_types and data.response_types==['code'],'Unsupported OAuth client settings',422)
    s.exec(text('SELECT pg_advisory_xact_lock(825003)'))
    client=s.exec(select(MCPClient).where(MCPClient.redirect_uri==identity)).first()
    if not client:
        require(len(s.exec(select(MCPClient.client_id)).all())<20,'Too many registered clients; ask the director to revoke old connections',429)
        client=MCPClient(client_id='2shot-'+token_urlsafe(24),redirect_uri=identity)
        s.add(client);s.commit();s.refresh(client)
    return {'client_id':client.client_id,'client_name':'2Shot Codex' if identity.startswith('http:') else '2Shot ChatGPT','redirect_uris':[redirect],
            'token_endpoint_auth_method':'none','grant_types':['authorization_code','refresh_token'],
            'response_types':['code'],'scope':SUPPORTED_SCOPE}

def validate_auth(request,s,client_id,redirect_uri,challenge_value,method,response_type,requested,scope,state):
    client=s.get(MCPClient,client_id)
    require(client and client.redirect_uri==redirect_identity(redirect_uri),'Invalid OAuth client or redirect',400)
    require(method=='S256' and bool(re.fullmatch(r'[A-Za-z0-9_-]{43}',challenge_value)) and response_type=='code','PKCE S256 required',400)
    require(requested==resource(request) or (not requested and client.redirect_uri.startswith('http://127.0.0.1/')),'Invalid resource audience',400)
    scopes=set(scope.split()) if scope else SCOPES
    require(scopes and scopes<=SCOPES and 'studio:read' in scopes,'Invalid requested scopes',400)
    require(0<len(state)<=1024,'Missing or invalid state',400)
    return ' '.join(sorted(scopes))

@oauth.get('/mcp/authorize',response_class=HTMLResponse)
def authorize_page(request:Request,s:DB,client_id:str,redirect_uri:str,code_challenge:str,code_challenge_method:str,
                   response_type:str,state:str,resource:str='',scope:str=SUPPORTED_SCOPE):
    requested_scope=validate_auth(request,s,client_id,redirect_uri,code_challenge,code_challenge_method,response_type,resource,scope,state)
    try:
        account=user(request,s);signed_in=account.role=='Director'
    except HTTPException:
        signed_in=False
    fields={'client_id':client_id,'redirect_uri':redirect_uri,'code_challenge':code_challenge,'code_challenge_method':code_challenge_method,
            'response_type':response_type,'resource':resource or issuer(request)+'/mcp','state':state,'scope':requested_scope}
    hidden=''.join('<input type="hidden" name="'+html.escape(k,quote=True)+'" value="'+html.escape(v,quote=True)+'">' for k,v in fields.items())
    login_style='hidden' if signed_in else ''
    consent_style='' if signed_in else 'hidden'
    body='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>2Shot · Connect your assistant</title>
<style>body{font:16px system-ui;background:#151827;color:#f3f3ff;padding:24px;max-width:480px;margin:auto}main{background:#22263c;padding:20px;border-radius:14px}label{display:block;margin:14px 0}input:not([type=hidden]):not([type=checkbox]){box-sizing:border-box;width:100%;padding:12px;margin-top:6px;background:#141825;color:white;border:1px solid #666;border-radius:8px}button{padding:12px 16px;border-radius:9px;border:0;background:#9c7dff;color:#171526;font-weight:700}small{display:block;line-height:1.5}#error{color:#ffd2da}</style><main><h1>Connect your assistant to 2Shot</h1>
<p>Only your Studio Director account can authorize this private MCP connection. It does not publish, delete projects, approve versions, or change account settings.</p>
<form id="login" '''+login_style+'''><label>Studio username<input name="username" autocomplete="username" required></label><label>Studio password<input name="password" type="password" autocomplete="current-password" required></label><button>Sign in to 2Shot</button></form>
<form id="consent" method="POST" action="/mcp/authorize" '''+consent_style+''' >'''+hidden+'''
<h2>Allow this assistant to access your studio?</h2><p>Read projects, stages, tasks, version status, review comments and annotation metadata.</p>'''+('''<label><input type="checkbox" name="allow_write" value="yes"> Also allow creation of planned projects, tasks and notes, and limited work-status updates.</label>''' if 'studio:write' in requested_scope.split() else '')+'''
<small>You can revoke this connection from Settings in 2Shot anytime.</small><p><button name="decision" value="allow">Authorize 2Shot</button> <button name="decision" value="deny">Cancel</button></p></form><p id="error" role="alert"></p>
</main><script>
const form=document.getElementById('login');form.addEventListener('submit',async(e)=>{e.preventDefault();let d=new FormData(form);const btn=form.querySelector('button');btn.disabled=true;try{let r=await fetch('/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:d.get('username'),password:d.get('password')})});if(!r.ok)throw Error('Check your login details');let j=await r.json();if(j.role!=='Director')throw Error('Director account required');form.reset();form.hidden=true;document.getElementById('consent').hidden=false;document.getElementById('error').textContent='';}catch(err){document.getElementById('error').textContent=err.message;}finally{btn.disabled=false;}});
</script></html>'''
    return HTMLResponse(body,headers={'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self' https://chatgpt.com http://127.0.0.1:*; base-uri 'none'; frame-ancestors 'none'"})

@oauth.post('/mcp/authorize')
def authorize(request:Request,s:DB,u:User,client_id:str=Form(...),redirect_uri:str=Form(...),code_challenge:str=Form(...),
              code_challenge_method:str=Form(...),response_type:str=Form(...),resource:str=Form(...),state:str=Form(...),
              scope:str=Form(SUPPORTED_SCOPE),decision:str=Form(...),allow_write:str=Form('')):
    require(request.headers.get('origin')==issuer(request),'Consent must be submitted from the studio itself')
    require(u.role=='Director','Director account required')
    requested_scope=validate_auth(request,s,client_id,redirect_uri,code_challenge,code_challenge_method,response_type,resource,scope,state)
    params={'state':state,'iss':issuer(request)}
    if decision=='deny':
        params['error']='access_denied'
    else:
        require(decision=='allow','Invalid consent',400)
        selected='studio:read studio:write' if allow_write=='yes' and 'studio:write' in requested_scope.split() else 'studio:read'
        s.exec(delete(MCPGrant).where(MCPGrant.expires<=now()))
        s.exec(delete(MCPToken).where(MCPToken.refresh_expires<=now()))
        code=token_urlsafe(40)
        s.add(MCPGrant(digest=digest(code),client_id=client_id,account=u.id,redirect_uri=redirect_uri,challenge=code_challenge,
                       scope=selected,expires=now()+timedelta(minutes=5)))
        s.commit()
        params['code']=code
    return RedirectResponse(redirect_uri+'?'+urlencode(params),status_code=303,headers={'Cache-Control':'no-store'})

def active_director(s,account):
    u=s.get(Account,account)
    return u if u and u.role=='Director' and s.get(Employee,u.employee).status=='Active' else None

def issue(s,client_id,account,scope):
    access,refresh=token_urlsafe(40),token_urlsafe(48)
    s.add(MCPToken(digest=digest(access),refresh_digest=digest(refresh),client_id=client_id,account=account,scope=scope,
                   expires=now()+timedelta(hours=1),refresh_expires=now()+timedelta(days=30)))
    s.commit()
    return JSONResponse({'access_token':access,'token_type':'Bearer','expires_in':3600,'refresh_token':refresh,'scope':scope},
                        headers={'Cache-Control':'no-store','Pragma':'no-cache'})

@oauth.post('/mcp/token')
def exchange(request:Request,s:DB,grant_type:str=Form(...),client_id:str=Form(...),resource:str=Form(''),
             code:str=Form(''),redirect_uri:str=Form(''),code_verifier:str=Form(''),refresh_token:str=Form(''),scope:str=Form('')):
    client=s.get(MCPClient,client_id)
    if not client:return token_error('invalid_client','Unknown OAuth client',401)
    if resource!=issuer(request)+'/mcp' and (resource or not client.redirect_uri.startswith('http://127.0.0.1/')):
        return token_error('invalid_target','Resource must be the 2Shot MCP endpoint')
    if grant_type=='authorization_code':
        g=s.get(MCPGrant,digest(code),with_for_update=True)
        verifier_valid=bool(re.fullmatch(r'[A-Za-z0-9._~-]{43,128}',code_verifier))
        hashed=base64.urlsafe_b64encode(sha256(code_verifier.encode()).digest()).rstrip(b'=').decode()
        if not(g and g.expires>now() and g.client_id==client_id and g.redirect_uri==redirect_uri and verifier_valid
               and compare_digest(g.challenge,hashed) and active_director(s,g.account)):
            return token_error('invalid_grant','Expired or invalid authorization code')
        account,granted=g.account,g.scope;s.delete(g);s.flush()
    elif grant_type=='refresh_token':
        g=s.exec(select(MCPToken).where(MCPToken.refresh_digest==digest(refresh_token)).with_for_update()).first()
        if not(g and g.refresh_expires>now() and g.client_id==client_id and active_director(s,g.account)):
            return token_error('invalid_grant','Expired or revoked refresh token')
        account,granted=g.account,g.scope
        if scope and not set(scope.split())<=set(granted.split()):return token_error('invalid_scope','Cannot expand authorized permissions')
        if scope:granted=' '.join(sorted(set(scope.split())))
        s.delete(g);s.flush()
    else:return token_error('unsupported_grant_type','Use authorization_code or refresh_token')
    return issue(s,client_id,account,granted)

def authorized(request,s):
    raw=request.headers.get('authorization','')
    if not raw.startswith('Bearer ') or len(raw)>512:raise HTTPException(401,'Authorize the 2Shot MCP connection',headers=challenge(request))
    token=s.get(MCPToken,digest(raw[7:]))
    u=active_director(s,token.account) if token and token.expires>now() else None
    if not u:raise HTTPException(401,'OAuth token expired or revoked',headers=challenge(request))
    return u,set(token.scope.split())

@oauth.get('/api/v1/mcp/connections')
def connections(s:DB,u:User):
    require(u.role=='Director')
    return {'active':len(s.exec(select(MCPToken.digest).where(MCPToken.account==u.id,MCPToken.refresh_expires>now())).all())}

@oauth.delete('/api/v1/mcp/connections')
def revoke(s:DB,u:User):
    require(u.role=='Director')
    s.exec(delete(MCPToken).where(MCPToken.account==u.id))
    s.exec(delete(MCPGrant).where(MCPGrant.account==u.id))
    s.commit()
    return {'ok':True}
