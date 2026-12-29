from pathlib import Path
from uuid import UUID, uuid4
from typing import Annotated
from fastapi import UploadFile, Form, File, APIRouter
from fastapi.responses import FileResponse
from sqlalchemy import func
from sqlmodel import select
from .models import Asset, Deliverable, Task, Project, now
from .resources import DB, User
from .access import require, management
from .workflow import review, ready_task, accessible, emit, get, check_links, visible
from pydantic import BaseModel
import os

files=APIRouter(prefix='/api/v1',tags=['Deliverables and reviews'])


class LocalStore:
    def __init__(self,root):
        self.root=Path(root)
        self.root.mkdir(parents=True,exist_ok=True)

    def put(self,key,file):
        size=0
        with (self.root/str(key)).open('xb') as out:
            while chunk:=file.file.read(1024*1024):
                size+=len(chunk)
                out.write(chunk)
        require(size,'Empty upload',422)
        return size

    def remove(self,key):
        (self.root/str(key)).unlink(missing_ok=True)

    def download(self,asset):
        path=self.root/str(asset.id)
        require(path.is_file(),'Missing file',404)
        return FileResponse(path,media_type='application/octet-stream',filename=asset.name)


store=LocalStore(os.getenv('STUDIO_STORAGE','StudioData/files'))


@files.post('/deliverables')
def upload(s:DB,u:User,project:Annotated[UUID,Form()],task:Annotated[UUID|None,Form()]=None,
           submission:Annotated[bool,Form()]=False,note:Annotated[str,Form()]='',
           url:Annotated[str,Form()]='',uploads:Annotated[list[UploadFile],File()]=[]):
    p=get(s,Project,project)
    require(p.status not in ('Completed','Archived'),'Project is closed',409)
    t=s.get(Task,task,with_for_update=True) if task else None
    if task:
        require(t and t.project==p.id and accessible(s,u,t))
    else:
        require(management(u))
    require(uploads or (submission and (url or note.strip())),'Provide files, text or a URL',422)
    version=None
    if submission:
        require(t and (u.employee==t.employee or management(u)) and t.status=='In Progress',
                'Start this task before submitting',409)
        ready_task(s,t)
        check_links(url)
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
            created.append(asset.id)
            asset.size=store.put(asset.id,file)
            s.add(asset)
        emit(s,u,t or p,'DeliverableSubmitted' if version else 'AttachmentAdded',
             {'files':[str(x) for x in created],'version':str(version.id) if version else None},
             [t.reviewer] if t else [])
        s.commit()
    except Exception:
        for key in created:
            store.remove(key)
        raise
    return {'version':version,'assets':created}


@files.get('/deliverables/{ident}/download')
def download(ident:UUID,s:DB,u:User):
    asset=get(s,Asset,ident)
    require(accessible(s,u,get(s,Task,asset.task)) if asset.task else asset.project in visible(s,u))
    return store.download(asset)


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

