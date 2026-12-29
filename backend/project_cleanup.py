"""Explicit Director-only permanent cleanup of archived projects."""
from uuid import UUID
from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict
from sqlalchemy import delete, or_, update
from sqlmodel import select
from .access import require
from .resources import DB, User
from .models import Project, Task, Stage, Asset, Deliverable, Dependency, Review, Comment, Calendar, Member, Unit, Favorite, Activity, Notification, MediaReview
from .files import cloud_store, local_store

cleanup=APIRouter(prefix='/api/v1/projects',tags=['Project cleanup'])

class Confirmation(BaseModel):
    model_config=ConfigDict(extra='forbid')
    name:str

@cleanup.post('/{ident}/purge')
def purge(ident:UUID,data:Confirmation,s:DB,u:User):
    require(u.role=='Director','Only the director can permanently delete projects')
    p=s.get(Project,ident,with_for_update=True)
    require(p is not None,'Project not found',404)
    require(p.status=='Archived' and data.name==p.name,'Archive the project and confirm its exact name',409)
    tasks=select(Task.id).where(Task.project==ident)
    stages=select(Stage.id).where(Stage.project==ident)
    versions=select(Deliverable.id).where(Deliverable.task.in_(tasks))
    assets=list(s.exec(select(Asset).where(Asset.project==ident)).all())
    activities=select(Activity.id).where(Activity.project==ident)
    # Bulk delete in FK order, strictly scoped to this project. Any unexpected
    # foreign reference rolls back the entire transaction instead of deleting others.
    s.exec(delete(Notification).where(Notification.activity.in_(activities)))
    s.exec(delete(Activity).where(Activity.project==ident))
    s.exec(delete(Review).where(Review.version.in_(versions)))
    s.exec(delete(MediaReview).where(MediaReview.asset.in_([a.id for a in assets])))
    s.exec(delete(Asset).where(Asset.project==ident))
    s.exec(delete(Deliverable).where(Deliverable.task.in_(tasks)))
    s.exec(delete(Dependency).where(Dependency.task.in_(tasks)))
    s.exec(delete(Comment).where(or_(Comment.project==ident,Comment.task.in_(tasks))))
    s.exec(delete(Calendar).where(Calendar.project==ident))
    s.exec(delete(Task).where(Task.project==ident))
    s.exec(update(Stage).where(Stage.project==ident).values(dependency=None))
    s.exec(delete(Stage).where(Stage.project==ident))
    for model in (Member,Unit,Favorite):
        s.exec(delete(model).where(model.project==ident))
    s.exec(delete(Project).where(Project.id==ident))
    s.commit()
    # Remove only the now-unreferenced preview objects; no Drive links are fetched/deleted.
    for asset in assets:
        if asset.storage=='cloudinary':
            cloud_store.remove(asset)
        elif asset.storage=='local':
            local_store.remove(asset)
    return {'ok':True,'deleted_project':str(ident),'preview_count':sum(a.storage!='link' for a in assets)}
