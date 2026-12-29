"""Private, project-scoped review cuts. Every grouped preview is permission-checked."""
from uuid import UUID
from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlmodel import select
from .resources import DB, User
from .models import ReviewPlaylist, Project, Asset, Task, now
from .workflow import visible, accessible, get
from .access import require

playlists=APIRouter(prefix='/api/v1/review-playlists', tags=['Review playlists'])

class Shot(BaseModel):
    model_config=ConfigDict(extra='forbid', str_strip_whitespace=True, allow_inf_nan=False)
    id:UUID
    label:str=Field(min_length=1,max_length=120)
    assets:list[UUID]=Field(min_length=1,max_length=25)
    primary:UUID
    compare:UUID|None=None
    still_seconds:float=Field(2,ge=.5,le=60)
    fps:float|None=Field(None,ge=1,le=120)

    @model_validator(mode='after')
    def valid(self):
        if len(set(self.assets))!=len(self.assets) or self.primary not in self.assets or (
                self.compare is not None and (self.compare not in self.assets or self.compare==self.primary)):
            raise ValueError('Choose distinct, grouped preview assets')
        return self

class Content(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    name:str=Field(min_length=1,max_length=120)
    shots:list[Shot]=Field(default_factory=list,max_length=100)

class NewPlaylist(Content):
    project:UUID

class UpdatePlaylist(Content):
    revision:int=Field(ge=1)


def project_for(s,u,pid,write=False):
    p=s.get(Project,pid)
    require(p is not None and pid in visible(s,u),'Playlist project not found',404)
    if write:
        require(p.status not in ('Archived','Completed'),'Project is closed',409)
    return p


def can_preview(s,u,a,project):
    return bool(a and a.project==project and a.storage!='link' and a.media_type.startswith(('image/','video/'))
                and (not a.task or accessible(s,u,get(s,Task,a.task))))


def validate(s,u,project,shots):
    require(len({x.id for x in shots})==len(shots),'Duplicate shot ID',422)
    ids={asset for sh in shots for asset in sh.assets}
    require(len(ids)<=500,'Playlist can contain up to 500 distinct previews',422)
    assets={a.id:a for a in s.exec(select(Asset).where(Asset.id.in_(ids))).all()}
    for aid in ids:
        require(can_preview(s,u,assets.get(aid),project),'Choose accessible previews from this project',422)


def representation(s,u,p):
    # If an asset is deleted or access changes, never expose inaccessible IDs.
    source=[Shot.model_validate(x) for x in p.shots]
    ids={a for sh in source for a in sh.assets}
    available={a.id for a in s.exec(select(Asset).where(Asset.id.in_(ids))).all() if can_preview(s,u,a,p.project)}
    out=[]
    for sh in source:
        group=[a for a in sh.assets if a in available]
        if not group: continue
        primary=sh.primary if sh.primary in group else group[0]
        compare=sh.compare if sh.compare in group and sh.compare!=primary else None
        out.append(sh.model_copy(update={'assets':group,'primary':primary,'compare':compare}).model_dump(mode='json'))
    return {'id':str(p.id),'project':str(p.project),'name':p.name,'revision':p.revision,'shots':out,'updated':p.updated}


def owned(s,u,ident,lock=False):
    p=s.get(ReviewPlaylist,ident,with_for_update=lock)
    require(p is not None and p.owner==u.employee,'Playlist not found',404)
    project_for(s,u,p.project)
    return p


@playlists.get('')
def listing(s:DB,u:User,project:UUID|None=None):
    projects=visible(s,u)
    if project:
        project_for(s,u,project)
        projects={project}
    return [representation(s,u,p) for p in s.exec(select(ReviewPlaylist).where(
        ReviewPlaylist.owner==u.employee,ReviewPlaylist.project.in_(projects)).order_by(ReviewPlaylist.updated.desc())).all()]


@playlists.post('')
def create(data:NewPlaylist,s:DB,u:User):
    p=project_for(s,u,data.project,True)
    validate(s,u,p.id,data.shots)
    row=ReviewPlaylist(project=p.id,owner=u.employee,name=data.name,shots=[x.model_dump(mode='json') for x in data.shots])
    s.add(row)
    s.commit()
    s.refresh(row)
    return representation(s,u,row)


@playlists.put('/{ident}')
def update(ident:UUID,data:UpdatePlaylist,s:DB,u:User):
    p=owned(s,u,ident,True)
    project_for(s,u,p.project,True)
    require(p.revision==data.revision,'Playlist changed on another device; reload before saving',409)
    validate(s,u,p.project,data.shots)
    p.name=data.name
    p.shots=[x.model_dump(mode='json') for x in data.shots]
    p.revision+=1
    p.updated=now()
    s.add(p)
    s.commit()
    s.refresh(p)
    return representation(s,u,p)


@playlists.delete('/{ident}')
def remove(ident:UUID,s:DB,u:User,revision:int):
    p=owned(s,u,ident,True)
    require(p.revision==revision,'Playlist changed on another device; reload before deleting',409)
    s.delete(p)
    s.commit()
    return {'ok':True}
