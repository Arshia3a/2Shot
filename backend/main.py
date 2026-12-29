from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI,Request
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import IntegrityError,DataError
from .access import auth
from .resources import api
from .queries import queries
from .files import files
from .db import migrate

base=Path(__file__).resolve().parents[1]


@asynccontextmanager
async def lifespan(app):
    migrate()
    yield


app=FastAPI(title='2Shot Studio',version='1.0',lifespan=lifespan,docs_url='/api/v1/docs')
for router in (auth,api,files,queries):
    app.include_router(router)


@app.middleware('http')
async def local(request:Request,call_next):
    host=request.headers.get('host','')
    origin=request.headers.get('origin')
    if host.split(':')[0] not in ('127.0.0.1','localhost','testserver') or (origin and origin!='http://'+host):
        return JSONResponse({'detail':'Invalid origin'},403)
    response=await call_next(request)
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['X-Frame-Options']='DENY'
    response.headers['Referrer-Policy']='no-referrer'
    if request.url.path.startswith('/api'):
        response.headers['Cache-Control']='no-store'
    return response


@app.exception_handler(IntegrityError)
@app.exception_handler(DataError)
def conflict(request,exc):
    return JSONResponse({'detail':'Duplicate value or invalid reference. Check the linked records.'},409)


@app.get('/',include_in_schema=False)
def home():
    return FileResponse(base/'ui/index.html')


@app.get('/font.ttf',include_in_schema=False)
def font():
    return FileResponse(base/'Vazirmatn.ttf')


@app.get('/director.png',include_in_schema=False)
def banner():
    return FileResponse(base/'director.png')


app.mount('/static',StaticFiles(directory=base/'dist',check_dir=False))

