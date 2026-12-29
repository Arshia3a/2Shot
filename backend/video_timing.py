"""Bounded container timing probe. Never send an arbitrary URL to ffprobe.

Source previews are immutable and capped at 8 MiB; cache only timing metadata,
not media or signed URLs. Unknown rates remain unknown.
"""
from collections import OrderedDict
from fractions import Fraction
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory, TemporaryFile
from threading import BoundedSemaphore, Lock
from time import monotonic
from urllib.error import HTTPError
from urllib.parse import urlsplit, urljoin
from urllib.request import build_opener, HTTPRedirectHandler, ProxyHandler, Request
from .settings import preview_limit

MAX_FRAMES=12000
MAX_PACKETS=24001
MAX_PROBE_OUTPUT=8*1024*1024
CACHE_SIZE=32
_failure_ttl=30
_cache=OrderedDict()
_lock=Lock()
_workers=BoundedSemaphore(2)
_HOSTS={'api.cloudinary.com','api-eu.cloudinary.com','api-ap.cloudinary.com','res.cloudinary.com'}


def fallback(duration=None):
    return {'fps':None,'frame_count':None,'duration_ms':duration,'exact':False,
            'timestamps_ms':None,'source':'unavailable'}


def fraction(value):
    try:return Fraction(str(value))
    except (ValueError,ZeroDivisionError,TypeError,OverflowError):return None


def millis(value):
    if value is not None and 0<value<=86400:return round(value*1000)
    return None


def interpreted_timing(info,known_duration=None):
    """Verify timestamps against an integer media-clock grid (or its nearest-tick
    quantization). Do not infer a frame rate from average FPS/duration alone."""
    missing=fallback(known_duration)
    streams=info.get('streams',[])
    if len(streams)!=1:return missing
    stream=streams[0]
    tick=fraction(stream.get('time_base'))
    if not tick or tick<=0:return missing
    format_meta=info.get('format',{})
    if not isinstance(format_meta,dict):return missing
    duration_ms=millis(fraction(format_meta.get('duration'))) or millis(fraction(stream.get('duration'))) or known_duration
    missing=fallback(duration_ms)
    records=info.get('packets_and_frames',[])
    if not isinstance(records,list):return missing
    packets=[r for r in records if r.get('type')=='packet']
    frames=[r for r in records if r.get('type')=='frame']
    # Exceeding the packet or frame cap means the scan is not a complete timeline.
    if not frames or len(frames)>MAX_FRAMES or len(packets)>=MAX_PACKETS:return missing
    if any('pts' not in p for p in packets):return missing
    try:
        pts=[int(f['pts']) for f in frames]
        # Decoder output must already be presentation ordered. Duplicate or absent
        # timestamps cannot support uniquely indexed frame stepping.
        if any(b<=a for a,b in zip(pts,pts[1:])):return missing
        durs=[int(f.get('duration',f.get('pkt_duration',0)) or 0) for f in frames]
        declared=stream.get('nb_frames')
        if declared not in (None,'N/A') and int(declared)>0 and int(declared)!=len(pts):return missing
    except (ValueError,TypeError,KeyError,OverflowError):return missing
    origin=fraction(format_meta.get('start_time'))
    if origin is None:origin=Fraction(0)
    rel=[p*tick-origin for p in pts]
    if rel[0]<-tick or rel[-1]>86400:return missing
    rel=[max(Fraction(0),v) for v in rel]
    # Confirm coverage where duration is known. Audio may legitimately outlast
    # video, so prefer the video stream duration. Reject obviously clipped scans.
    stream_duration=fraction(stream.get('duration'))
    end=(rel[-1]+max(durs[-1],0)*tick)
    if stream_duration and stream_duration>0 and end+max(tick*2,Fraction(1,10))<rel[0]+stream_duration:return missing
    if duration_ms is None:duration_ms=millis(end)
    result={'fps':None,'frame_count':len(pts),'duration_ms':duration_ms,'exact':False,
            'timestamps_ms':[round(float(x*1000),3) for x in rel],'source':'container'}
    if len(pts)<2 or rel[0]>tick/2:return result
    deltas=[b-a for a,b in zip(pts,pts[1:])]
    candidates=[]
    if len(set(deltas))==1:candidates.append(1/(deltas[0]*tick))
    for key in ('avg_frame_rate','r_frame_rate'):
        rate=fraction(stream.get(key))
        if rate and rate>0 and rate not in candidates:candidates.append(rate)
    for rate in candidates:
        if not 1<=rate<=120:continue
        step=1/(rate*tick)
        # Clock quantization cannot drift beyond half a clock tick; a VFR
        # average alone does not qualify. Every known packet duration must agree.
        if any(abs(Fraction(p-pts[0])-i*step)>Fraction(1,2) for i,p in enumerate(pts)):continue
        if any(d>0 and abs(Fraction(d)-step)>1 for d in durs):continue
        # Unknown terminal duration is normal in WebM, but a one-frame sample
        # is already excluded and the complete packet scan has been verified.
        result.update(fps=float(rate),exact=True,timestamps_ms=None)
        return result
    return result


def _probe(path,media_type,duration):
    command=shutil.which('ffprobe')
    if not command:return fallback(duration)
    # Select a demuxer from the stored media type, never from user data/options.
    # Disable external MP4 data references and network protocols.
    opts=['-f','mov','-enable_drefs','0'] if media_type=='video/mp4' else ['-f','matroska']
    args=[command,'-v','error','-protocol_whitelist','file,pipe','-threads','1','-max_alloc','33554432',
          *opts,'-select_streams','v:0','-show_packets','-show_frames',
          '-show_entries','packet=pts:frame=pts,best_effort_timestamp,pkt_duration,duration:stream=time_base,avg_frame_rate,r_frame_rate,start_pts,start_time,duration,nb_frames:format=duration,start_time',
          '-read_intervals','%+#'+str(MAX_PACKETS),'-of','json',str(path)]
    try:
        with TemporaryFile() as output,TemporaryFile() as errors:
            run=subprocess.run(args,stdout=output,stderr=errors,timeout=9,check=False)
            if run.returncode!=0 or errors.tell() or not 0<output.tell()<=MAX_PROBE_OUTPUT:return fallback(duration)
            output.seek(0)
            return interpreted_timing(json.load(output),duration)
    except (OSError,ValueError,TypeError,subprocess.TimeoutExpired,OverflowError):return fallback(duration)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):return None


def trusted_url(url):
    try:
        p=urlsplit(url)
        return p.scheme=='https' and p.hostname in _HOSTS and p.username is None and p.password is None and p.port in (None,443) and not p.fragment
    except ValueError:return False


def fetch_preview(url,path,max_bytes=preview_limit):
    """Only the application's generated authenticated Cloudinary URL can enter
    this function. Every redirect is separately allowlisted; no media URL, body
    or authentication query is returned/logged."""
    max_bytes=min(max_bytes,preview_limit)
    if not 0<max_bytes<=preview_limit:raise ValueError('invalid preview limit')
    opener=build_opener(ProxyHandler({}),NoRedirect())
    deadline=monotonic()+8
    for _ in range(4):
        if not trusted_url(url) or monotonic()>=deadline:raise ValueError('unexpected preview location')
        try:
            res=opener.open(Request(url,headers={'Accept-Encoding':'identity'}),timeout=3)
        except HTTPError as exc:
            with exc:
                if exc.code not in (301,302,303,307,308):raise ValueError('preview unavailable') from None
                location=exc.headers.get('Location')
                if not location:raise ValueError('preview unavailable') from None
                url=urljoin(url,location)
            continue
        with res:
            if res.status!=200 or res.headers.get('Content-Encoding','identity').lower()!='identity':raise ValueError('unexpected preview response')
            length=res.headers.get('Content-Length')
            if length is not None and not 0<int(length)<=max_bytes:raise ValueError('preview exceeds limit')
            total=0
            with Path(path).open('wb') as out:
                while True:
                    if monotonic()>=deadline:raise ValueError('preview fetch timed out')
                    chunk=getattr(res,'read1',res.read)(min(65536,max_bytes-total+1))
                    if not chunk:break
                    total+=len(chunk)
                    if total>max_bytes:raise ValueError('preview exceeds limit')
                    out.write(chunk)
            if total==0 or length is not None and total!=int(length):raise ValueError('preview incomplete')
            return
    raise ValueError('too many redirects')


def video_timing(asset,local_store,cloud_store):
    duration=asset.duration_ms
    if asset.storage not in ('cloudinary','local') or asset.media_type not in ('video/mp4','video/webm') or not 0<asset.size<=preview_limit:
        return fallback(duration)
    key=(str(asset.id),asset.storage,asset.media_type,asset.size,asset.updated)
    with _lock:
        item=_cache.get(key)
        if item and item[0]>monotonic():
            _cache.move_to_end(key)
            return item[1]
    if not _workers.acquire(blocking=False):return fallback(duration)
    try:
        result=fallback(duration)
        try:
            if asset.storage=='local':
                path=local_store.root/str(asset.id)
                if path.is_file() and 0<path.stat().st_size<=preview_limit:result=_probe(path,asset.media_type,duration)
            else:
                # Existing storage backend generates a trusted, expiring URL
                # from the asset ID; never use asset.url (untrusted link input).
                url=cloud_store.download(asset,True).headers['location']
                with TemporaryDirectory(prefix='studio-timing-') as temp:
                    path=Path(temp)/'preview'
                    fetch_preview(url,path)
                    result=_probe(path,asset.media_type,duration)
        except Exception:
            # Internal probe/fetch errors fall back without exposing URLs or
            # turning normal playback into a hard endpoint failure.
            pass
        ttl=3600 if result['source']=='container' else _failure_ttl
        with _lock:
            _cache[key]=(monotonic()+ttl,result)
            _cache.move_to_end(key)
            while len(_cache)>CACHE_SIZE:_cache.popitem(last=False)
        return result
    finally:
        _workers.release()
