from pathlib import Path
from uuid import UUID
from typing import Annotated
from fastapi import UploadFile, Form, File, APIRouter, Response
from sqlalchemy import func
from sqlmodel import select
from .models import Asset, Deliverable, Task, Project, now
from .resources import DB, User
from .access import require, management
from .workflow import review, ready_task, accessible, emit, get, check_links, visible
from pydantic import BaseModel
from urllib.parse import urlsplit
from .settings import hosted
from .storage import CloudStore, LocalStore
from .video_timing import video_timing
import os

files=APIRouter(prefix='/api/v1',tags=['Deliverables and reviews'])


local_store = LocalStore(os.getenv('STUDIO_STORAGE', 'StudioData/files'))
cloud_store = CloudStore()
store = cloud_store if hosted else local_store


@files.post('/deliverables')
def upload(s:DB,u:User,project:Annotated[UUID,Form()],task:Annotated[UUID|None,Form()]=None,
           submission:Annotated[bool,Form()]=False,note:Annotated[str,Form()]='',
           url:Annotated[str,Form()]='',link_name:Annotated[str,Form()]='',
           uploads:Annotated[list[UploadFile],File()]=[]):
    p=get(s,Project,project)
    require(p.status not in ('Completed','Archived'),'Project is closed',409)
    t=s.get(Task,task,with_for_update=True) if task else None
    if task:
        require(t and t.project==p.id and accessible(s,u,t))
    else:
        require(management(u))
    url = url.strip()
    require(len(url) <= 4096 and len(link_name) <= 180 and len(note) <= 12000, 'Attachment details are too long', 422)
    require(len(uploads) <= 8, 'Attach up to eight files at once', 422)
    check_links(url)
    require(uploads or url or (submission and note.strip()),'Provide files, text or a URL',422)
    version=None
    if submission:
        require(t and (u.employee==t.employee or management(u)) and t.status=='In Progress',
                'Start this task before submitting',409)
        ready_task(s,t)
        number=s.exec(select(func.count()).select_from(Deliverable).where(Deliverable.task==t.id)).one()+1
        version=Deliverable(task=t.id,number=number,note=note.strip(),url=url,author=u.employee)
        s.add(version)
        t.status='Waiting for Review'
        t.updated=now()
        s.flush()
    created=[]
    try:
        for file in uploads:
            asset=Asset(project=p.id,task=task,version=version.id if version else None,
                        name=Path(file.filename or 'file').name,size=0)
            created.append(asset)
            store.put(asset, file)
            s.add(asset)
        if url and not submission:
            asset = Asset(project=p.id, task=task, name=link_name.strip() or urlsplit(url).hostname,
                          size=0, storage='link', url=url)
            created.append(asset)
            s.add(asset)
        emit(s,u,t or p,'DeliverableSubmitted' if version else 'AttachmentAdded',
             {'files':[str(asset.id) for asset in created],'version':str(version.id) if version else None},
             [t.reviewer] if t else [])
        s.commit()
    except Exception:
        for asset in created:
            if asset.storage != 'link':
                store.remove(asset)
        raise
    return {'version':version,'assets':[asset.id for asset in created]}


@files.get('/deliverables/{ident}/timing')
def timing(ident:UUID,s:DB,u:User,response:Response):
    asset=get(s,Asset,ident)
    require(accessible(s,u,get(s,Task,asset.task)) if asset.task else asset.project in visible(s,u))
    require(asset.storage in ('cloudinary','local') and asset.media_type.startswith('video/'),
            'Choose an uploaded video preview',404)
    response.headers['Cache-Control']='private, no-store'
    return video_timing(asset,local_store,cloud_store)


@files.get('/deliverables/{ident}/download')
def download(ident:UUID,s:DB,u:User,inline:bool=False):
    asset=get(s,Asset,ident)
    require(accessible(s,u,get(s,Task,asset.task)) if asset.task else asset.project in visible(s,u))
    require(asset.storage in ('cloudinary', 'local'), 'This attachment is a link', 404)
    backend = cloud_store if asset.storage == 'cloudinary' else local_store
    return backend.download(asset, inline)


class Decision(BaseModel):
    decision:str
    note:str


@files.post('/reviews/{ident}')
def decide(ident:UUID,data:Decision,s:DB,u:User):
    version=get(s,Deliverable,ident)
    t=s.get(Task,version.task,with_for_update=True)
    s.refresh(version)
    project=s.get(Project,t.project,with_for_update=True)
    require(project and project.status not in ('Completed','Archived'),'Project is closed',409)
    review(s,u,t,version,data.decision,data.note)
    s.commit()
    return version

