"""Offline tests for the strict native callback policy; no database or network."""
import os
os.environ.setdefault('DATABASE_URL','postgresql://localhost/twoshot_offline_only')
import pytest
from fastapi import HTTPException
from types import SimpleNamespace
from backend.mcp_auth import redirect_identity, validate_auth

@pytest.mark.parametrize('uri,expected', [
    ('https://chatgpt.com/connector_platform_oauth_redirect','https://chatgpt.com/connector_platform_oauth_redirect'),
    ('https://chatgpt.com/connector/oauth/id_123','https://chatgpt.com/connector/oauth/id_123'),
    ('http://127.0.0.1:43210/callback','http://127.0.0.1/callback'),
    ('http://127.0.0.1:43211/callback/id-1','http://127.0.0.1/callback/id-1'),
    ('http://127.0.0.1/callback','http://127.0.0.1/callback'),
    ('http://localhost:1234/callback',None),
    ('http://127.0.0.1.evil.example/callback',None),
    ('http://127.0.0.1@evil.example/callback',None),
    ('http://127.0.0.1:0/callback',None),
    ('http://127.0.0.1:65536/callback',None),
    ('http://127.0.0.1:1234/anything',None),
    ('http://127.0.0.1:1234/callback?redirect=evil',None),
    ('http://127.0.0.1:1234/callback#frag',None),
    ('https://chatgpt.com.evil.example/connector_platform_oauth_redirect',None),
])
def test_callback(uri,expected):
    assert redirect_identity(uri)==expected

def test_native_port_flexibility_and_resource():
    request=SimpleNamespace(base_url='http://testserver/')
    s=SimpleNamespace(get=lambda *args:SimpleNamespace(redirect_uri='http://127.0.0.1/callback'))
    def invoke(redirect,resource):
        return validate_auth(request,s,'id',redirect,'A'*43,'S256','code',resource,'studio:read','state')
    assert invoke('http://127.0.0.1:43210/callback','http://testserver/mcp')=='studio:read'
    assert invoke('http://127.0.0.1:43211/callback','')=='studio:read'
    with pytest.raises(HTTPException):
        invoke('http://127.0.0.1:43211/callback/id','')
    with pytest.raises(HTTPException):
        invoke('http://127.0.0.1:43211/callback','https://evil.example/mcp')
