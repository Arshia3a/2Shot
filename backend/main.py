from contextlib import asynccontextmanager
from pathlib import Path
from hashlib import sha256
from fastapi import FastAPI,Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError,DataError
from .access import auth
from .resources import api
from .queries import queries
from .files import files, cloud_store
from .media_review import media_reviews
from .review_playlists import playlists
from .episodes import episodes
from .project_cleanup import cleanup
from .mcp_auth import oauth
from .mcp_tools import mcp
from .db import engine, migrate
from .settings import hosted, public_host, upload_limit

base=Path(__file__).resolve().parents[1]

def frontend_revision():
    digest=sha256()
    for filename in ('studio.js','studio.css','favicon.svg','favicon.ico'):
        path=base/'dist'/filename
        if path.exists():digest.update(path.read_bytes())
    return digest.hexdigest()[:16]

frontend_version=frontend_revision()


@asynccontextmanager
async def lifespan(app):
    if hosted:
        cloud_store.validate_configuration()
    migrate()
    yield


app=FastAPI(title='2Shot Studio',version='1.0',lifespan=lifespan,docs_url='/api/v1/docs')
for router in (auth,oauth,mcp,playlists,episodes,api,files,queries,media_reviews,cleanup):
    app.include_router(router)


@app.middleware('http')
async def protect(request:Request,call_next):
    host=request.headers.get('host','')
    origin=request.headers.get('origin')
    health_check = request.method == 'GET' and request.url.path == '/healthz'
    valid_host = host == public_host if hosted else host.split(':')[0] in ('127.0.0.1','localhost','testserver')
    expected_origin = ('https://' if hosted else 'http://') + host
    mcp_transport = request.url.path in ('/mcp','/mcp/register','/mcp/token','/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp','/.well-known/oauth-authorization-server')
    allowed_origin = origin is None or origin == expected_origin or (mcp_transport and origin == 'https://chatgpt.com')
    if not health_check and (not valid_host or not allowed_origin
                             or request.headers.get('sec-fetch-site') == 'cross-site'
                             and not mcp_transport and request.method not in ('GET', 'HEAD', 'OPTIONS')):
        return JSONResponse({'detail':'Invalid origin'},403)
    if hosted and request.method == 'POST' and request.url.path == '/api/v1/deliverables':
        length = request.headers.get('content-length', '')
        if not length.isdecimal():
            return JSONResponse({'detail':'A bounded upload is required'},411)
        if int(length) > upload_limit:
            return JSONResponse({'detail':'Limit each request to 25 MB. Add large originals as Drive links.'},413)
    if request.method == 'PUT' and request.url.path.startswith('/api/v1/media-reviews/'):
        length = request.headers.get('content-length', '')
        if not length.isdecimal():
            return JSONResponse({'detail':'A bounded annotation request is required'},411)
        if int(length) > 2 * 1024 * 1024:
            return JSONResponse({'detail':'Annotation payload exceeds 2 MiB'},413)
    if request.method == 'POST' and request.url.path.startswith('/mcp'):
        length = request.headers.get('content-length', '')
        if not length.isdecimal() or int(length)>256*1024:
            return JSONResponse({'detail':'MCP request must have a bounded size of up to 256 KiB'},413)
    if request.method in ('POST','PUT') and request.url.path.startswith('/api/v1/review-playlists'):
        length=request.headers.get('content-length','')
        if not length.isdecimal() or int(length)>512*1024:
            return JSONResponse({'detail':'Playlist payload exceeds 512 KiB'},413)
    response=await call_next(request)
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['X-Frame-Options']='DENY'
    response.headers['Referrer-Policy']='no-referrer'
    if hosted:
        response.headers['Strict-Transport-Security']='max-age=31536000'
    if request.url.path.startswith('/api'):
        response.headers['Cache-Control']='no-store'
    elif request.url.path in ('/static/studio.js','/static/studio.css','/static/favicon.svg','/static/favicon.ico'):
        # A browser must see the new build immediately, even after an older
        # unversioned static resource was granted heuristic freshness.
        response.headers['Cache-Control']='public, max-age=31536000, immutable' if request.query_params.get('v')==frontend_version else 'no-cache'
    return response


@app.exception_handler(IntegrityError)
@app.exception_handler(DataError)
def conflict(request,exc):
    return JSONResponse({'detail':'Duplicate value or invalid reference. Check the linked records.'},409)


@app.exception_handler(RequestValidationError)
def invalid_request(request, exc):
    errors = [{'loc': error['loc'], 'msg': error['msg'], 'type': error['type']}
              for error in exc.errors()]
    return JSONResponse({'detail': errors},422)


@app.get('/healthz',include_in_schema=False)
def health():
    with engine.connect() as conn:
        conn.execute(text('SELECT 1'))
    return {'ok':True}


@app.get('/',include_in_schema=False)
def home():
    markup=(base/'ui/index.html').read_text(encoding='utf-8')
    for filename in ('studio.js','studio.css','favicon.svg','favicon.ico'):
        markup=markup.replace('/static/'+filename,'/static/'+filename+'?v='+frontend_version)
    return HTMLResponse(markup,headers={'Cache-Control':'no-store'})


@app.get('/favicon.ico',include_in_schema=False)
def favicon():
    return FileResponse(base/'dist/favicon.ico',media_type='image/x-icon',headers={'Cache-Control':'no-cache'})


@app.get('/font.ttf',include_in_schema=False)
def font():
    return FileResponse(base/'Vazirmatn.ttf')


@app.get('/director.png',include_in_schema=False)
def banner():
    return FileResponse(base/'director.png')


app.mount('/static',StaticFiles(directory=base/'dist',check_dir=False))

