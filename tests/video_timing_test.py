"""Real generated media and offline URL/permission/cache regressions."""
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
from types import SimpleNamespace
from uuid import uuid4
from urllib.error import HTTPError
import pytest
from fastapi import HTTPException, Response
os.environ.setdefault('DATABASE_URL','postgresql://localhost/twoshot_offline_only')
from backend import video_timing as timing
from backend.models import now

@pytest.mark.skipif(not shutil.which('ffmpeg') or not shutil.which('ffprobe'),reason='ffmpeg is optional outside hosted Docker')
@pytest.mark.parametrize('rate,ext,codec',[(24,'mp4','libx264'),(25,'mp4','libx264'),(24,'webm','libvpx-vp9')])
def test_real_cfr(tmp_path,rate,ext,codec):
    path=tmp_path/('clip.'+ext)
    subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i',f'color=c=blue:s=160x90:r={rate}:d=1',
                    '-c:v',codec,'-pix_fmt','yuv420p',str(path)],check=True,timeout=10)
    result=timing._probe(path,'video/'+ext,None)
    assert result=={'fps':rate,'frame_count':rate,'duration_ms':1000,'exact':True,
                   'timestamps_ms':None,'source':'container'}

@pytest.mark.skipif(not shutil.which('ffmpeg') or not shutil.which('ffprobe'),reason='ffmpeg is optional outside hosted Docker')
def test_real_vfr(tmp_path):
    path=tmp_path/'vfr.mp4'
    subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','color=c=blue:s=160x90:r=25:d=2',
                    '-vf',"select='if(lt(n,20),1,not(mod(n,2)))'",'-fps_mode','vfr','-c:v','libx264','-bf','0',
                    '-pix_fmt','yuv420p',str(path)],check=True,timeout=10)
    result=timing._probe(path,'video/mp4',None)
    assert result['source']=='container' and result['fps'] is None and not result['exact']
    assert result['frame_count']==35
    assert result['timestamps_ms'][19:23]==[760,800,880,960]
    json.dumps(result) # serializable numeric timestamps

def test_url_policy_and_bounded_fetch(monkeypatch,tmp_path):
    trusted='https://api.cloudinary.com/v1_1/studio/video/download?signature=secret'
    assert timing.trusted_url(trusted)
    assert timing.trusted_url('https://res.cloudinary.com/studio/video/upload/x.mp4')
    for bad in ['http://api.cloudinary.com/download','https://api.cloudinary.com.evil.example/download',
                'https://api.cloudinary.com@evil.test/','https://evil@api.cloudinary.com/download',
                'https://127.0.0.1/download','https://api.cloudinary.com:8443/download']:
        assert not timing.trusted_url(bad)
    class Body(io.BytesIO):
        status=200
        def __init__(self,data,headers):super().__init__(data);self.headers=headers
    seen=[]
    def reply(req,timeout):
        seen.append(req.full_url)
        return Body(b'12345',{})
    monkeypatch.setattr(timing,'build_opener',lambda *args:SimpleNamespace(open=reply))
    with pytest.raises(ValueError):timing.fetch_preview(trusted,tmp_path/'p',max_bytes=4)
    assert (tmp_path/'p').stat().st_size<=4
    def redirect(req,timeout):
        seen.append(req.full_url)
        raise HTTPError(req.full_url,302,'redirect',{'Location':'https://evil.example/malicious'},io.BytesIO())
    monkeypatch.setattr(timing,'build_opener',lambda *args:SimpleNamespace(open=redirect))
    with pytest.raises(ValueError):timing.fetch_preview(trusted,tmp_path/'p',max_bytes=4)
    assert all(url==trusted for url in seen)
    monkeypatch.setattr(timing,'build_opener',lambda *args:SimpleNamespace(open=lambda req,timeout:Body(b'1234',{'Content-Length':'4'})))
    timing.fetch_preview(trusted,tmp_path/'ok',max_bytes=4)
    assert (tmp_path/'ok').read_bytes()==b'1234'

def test_bounded_cached_local_probe(monkeypatch,tmp_path):
    ident=uuid4()
    asset=SimpleNamespace(id=ident,storage='local',media_type='video/mp4',size=4,updated=now(),duration_ms=100,url='https://evil.example')
    local=SimpleNamespace(root=tmp_path)
    (tmp_path/str(ident)).write_bytes(b'fake')
    called=[]
    def probe(path,media_type,duration):
        called.append(path)
        return {'fps':24,'frame_count':2,'duration_ms':84,'exact':True,'timestamps_ms':None,'source':'container'}
    monkeypatch.setattr(timing,'_probe',probe)
    assert timing.video_timing(asset,local,None)['fps']==24
    assert timing.video_timing(asset,local,None)['fps']==24
    assert len(called)==1
    asset.size=timing.preview_limit+1
    assert timing.video_timing(asset,local,None)['fps'] is None
    asset.storage='link';asset.size=4
    assert timing.video_timing(asset,local,None)['fps'] is None
    assert len(called)==1

def test_endpoint_checks_permissions_before_probe(monkeypatch):
    from backend import files
    project=uuid4();ident=uuid4()
    asset=SimpleNamespace(id=ident,task=None,project=project,storage='cloudinary',media_type='video/mp4')
    monkeypatch.setattr(files,'get',lambda *args:asset)
    monkeypatch.setattr(files,'visible',lambda *args:set())
    seen=[]
    monkeypatch.setattr(files,'video_timing',lambda *args:seen.append(True) or {})
    with pytest.raises(HTTPException) as err:files.timing(ident,None,None,Response())
    assert err.value.status_code==403 and not seen
    monkeypatch.setattr(files,'visible',lambda *args:{project})
    response=Response()
    assert files.timing(ident,None,None,response)=={} and seen
    assert response.headers['Cache-Control']=='private, no-store'
    asset.storage='link'
    with pytest.raises(HTTPException) as err:files.timing(ident,None,None,Response())
    assert err.value.status_code==404
