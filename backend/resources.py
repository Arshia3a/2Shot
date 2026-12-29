"""Typed creation and editing endpoints with server-side field allowlists."""
from uuid import UUID
from typing import Annotated
from fastapi import Depends, APIRouter
from pydantic import BaseModel, ConfigDict, create_model
from sqlmodel import Session, select
from .models import (Department, Employee, Project, Stage, Task, Calendar, Member, Unit,
                     Dependency, Comment, Favorite, Account, Login, now)
from .db import db
from .settings import single_user
from .access import user, management, require, NewAccount, roles, hash_password
from .workflow import (configure, get, related, emit, leads, visible, accessible,
                       seed_stages, transition, TASK_FLOW, STAGE_FLOW)

api=APIRouter(prefix='/api/v1')
DB=Annotated[Session,Depends(db)]
User=Annotated[Account,Depends(user)]
models={'departments':Department,'employees':Employee,'projects':Project,'pipeline':Stage,
        'tasks':Task,'calendar':Calendar,'team':Member,'units':Unit,'dependencies':Dependency,
        'comments':Comment,'favorites':Favorite}
priorities=['Low','Normal','High','Urgent']
options={
    'employees':{'status':['Active','On Leave','Unavailable','Inactive','Archived']},
    'projects':{'status':['Active','Planned','On Hold','Completed','Archived'],'priority':priorities},
    'tasks':{'priority':priorities},
    'calendar':{'kind':['Milestone','Meeting','Review','Leave','Training','Studio event','Publishing']}}
readonly={'id','created','updated','finished','author','employee_id'}
fixed={'project','stage','task'}


def permission(s,u,kind,row,values,creating):
    if kind in ('projects','employees','departments','team','units'):
        require(management(u))
        if kind=='employees':
            require(row.id!=u.employee or values.get('status','Active')=='Active','Keep your account active',409)
    if kind=='employees' and u.role!='Director':
        linked=s.exec(select(Account).where(Account.employee==row.id)).first()
        require(not linked or linked.role!='Director','Only a director can modify director records')
    if kind=='departments' and values.get('archived'):
        require(not any(e.status!='Archived' for e in related(s,Employee,department=row.id)),
                'Move department members first',409)
    if kind=='comments':
        require(row.note and sum(bool(x) for x in (row.project,row.task,row.employee))==1,'Select one discussion',422)
        if row.employee:
            require(leads(s,u,get(s,Employee,row.employee).department))
        elif row.task:
            require(accessible(s,u,get(s,Task,row.task)))
        else:
            require(row.project in visible(s,u))
    if kind=='favorites':
        require(row.project in visible(s,u))
    if kind=='calendar':
        if row.project:
            require(row.project in visible(s,u))
        require(management(u) or (row.employee and leads(s,u,get(s,Employee,row.employee).department)))
    if kind=='dependencies':
        require(leads(s,u,get(s,Task,row.task).department))
        require(accessible(s,u,get(s,Task,row.requires)))
    if kind in ('tasks','pipeline'):
        require(creating and management(u) or not creating or row.project in visible(s,u))
        if not leads(s,u,row.department):
            require(kind=='tasks' and not creating and u.employee==row.employee
                    and set(values)<= {'actual','progress'} and row.status=='In Progress')
        if 'department' in values:
            require(leads(s,u,values['department']))
        if kind=='tasks':
            require(row.status not in ('Waiting for Review','Approved','Completed','Cancelled'),
                    'Task is locked for review or closed',409)
            if row.status!='Backlog':
                require(values.get('employee',row.employee),'An assignee is required',422)
        else:
            require(row.status in ('Pending','Revision Required','In Progress'),'Stage already submitted',409)
            if not creating and row.gate:
                require(values.get('gate',True),'Required approval gates cannot be removed',409)
            if {'gate','dependency','position'}.intersection(values):
                require(u.role=='Director','Only the director can configure the approval sequence')
            if not management(u):
                require(not creating and not {'gate','dependency','position','name'}.intersection(values))
            if row.status!='Pending':
                require(not {'gate','dependency','position'}.intersection(values),'Stage already started',409)


def write(kind,data,s,u,ident=None):
    model=models[kind]
    values=data.model_dump(exclude_unset=True)
    for key,v in values.items():
        if isinstance(v,str):
            values[key]=v.strip()
            require(len(v)<=30000,'Text too long',422)
        if key in ('name','note','kind'):
            require(values[key],'Enter a value',422)
        if key in options.get(kind,{}):
            require(v in options[kind][key],'Invalid '+key,422)
        if key in ('estimate','actual','seconds','position'):
            require(v is None or 0<=v<=100000,'Invalid number',422)
        if key=='progress':
            require(0<=v<100,'Progress must be 0â€“99 until completed',422)
    if kind=='comments':
        values['author']=u.employee
    if kind=='favorites':
        values['employee']=u.employee
    if ident:
        row=s.get(model,ident,with_for_update=True)
        require(row,'Record not found',404)
    else:
        row=model(**values)
    permission(s,u,kind,row,values,not ident)
    if kind=='employees' and values.get('status','Active')!='Active':
        account=s.exec(select(Account).where(Account.employee==row.id)).first()
        if account:
            for login in related(s,Login,account=account.id):
                s.delete(login)
    if kind in ('pipeline','tasks'):
        project=s.get(Project,row.project,with_for_update=True)
        require(project and project.status not in ('Archived','Completed'),'Project is closed',409)
        if kind=='tasks' and not ident:
            stage=s.get(Stage,row.stage,with_for_update=True)
            require(stage and stage.status!='Waiting for Review','Stage is locked for review',409)
    if kind=='projects' and {'instagram','youtube','schedule'}.intersection(values):
        require(u.role=='Director','Only the director can schedule or record publication')
    if kind=='tasks' and 'employee' in values and ident and row.status=='In Progress':
        require(values['employee'],'Keep the in-progress task assigned',409)
    old=row.model_dump(mode='json') if ident else {}
    if ident:
        row.sqlmodel_update(values)
        row.updated=now()
    if getattr(row,'project',None):
        p=get(s,Project,row.project)
        require(kind in ('comments','favorites') or p.status not in ('Archived','Completed'),'Reopen project first',409)
    with s.no_autoflush:
        configure(s,row,kind,u)
    s.add(row)
    s.flush()
    if kind=='projects' and not ident:
        seed_stages(s,row)
    if kind=='tasks' and row.employee and row.status=='Backlog':
        row.status='Assigned'
    elif kind=='tasks' and row.status=='Assigned' and not row.employee:
        row.status='Backlog'
    event=model.__name__+('Updated' if ident else 'Created')
    if kind=='projects' and ident and row.status!=old['status']:
        event='ProjectStatusChanged'
    if kind=='employees' and ident and row.status!=old['status']:
        event='EmployeeAvailabilityChanged'
    if kind=='tasks' and row.employee and str(row.employee)!=old.get('employee'):
        event='TaskAssigned'
    after=row.model_dump(mode='json')
    changes={k:[old.get(k),v] for k,v in after.items() if k!='updated' and old.get(k)!=v}
    notify=[getattr(row,'employee',None)]
    if kind=='comments' and row.task:
        task=get(s,Task,row.task)
        notify.extend([task.employee,task.reviewer])
    if kind!='favorites':
        emit(s,u,row,event,changes,notify)
    s.commit()
    return row


def register(kind,model):
    def schema(edit=False):
        fields={}
        for key,f in model.model_fields.items():
            if key in readonly or (edit and key in fixed and model is not Calendar):
                continue
            if key=='status' and model in (Stage,Task) or key=='employee' and model==Favorite:
                continue
            fields[key]=(f.annotation,None if edit or not f.is_required() else ...)
        return create_model(model.__name__+('Update' if edit else 'Create'),
                            __config__=ConfigDict(extra='forbid',allow_inf_nan=False),**fields)
    create_data=schema()
    def create(data:create_data,s:DB,u:User):
        return write(kind,data,s,u)
    api.add_api_route('/'+kind,create,methods=['POST'],name='Create '+kind,tags=[kind])
    if model in (Member,Unit,Dependency,Comment,Favorite):
        return
    edit_data=schema(True)
    def edit(ident:UUID,data:edit_data,s:DB,u:User):
        vals=data.model_dump(exclude_unset=True)
        require(vals and all(v is not None or type(None) in getattr(model.model_fields[k].annotation,'__args__',())
                             for k,v in vals.items()),'Invalid update',422)
        return write(kind,data,s,u,ident)
    api.add_api_route('/'+kind+'/{ident}',edit,methods=['PATCH'],name='Update '+kind,tags=[kind])


for key,entity in models.items():
    register(key,entity)


@api.delete('/{collection}/{ident}',tags=['Relationships'])
def remove(collection:str,ident:UUID,s:DB,u:User):
    require(collection in ('dependencies','team','units','favorites','calendar'),'Invalid collection',404)
    row=get(s,models[collection],ident)
    if collection=='favorites':
        require(row.employee==u.employee)
    elif collection=='dependencies':
        task=get(s,Task,row.task)
        require(leads(s,u,task.department) and task.status in ('Blocked','Backlog','Assigned'))
    elif collection=='calendar':
        permission(s,u,collection,row,{},False)
    else:
        require(management(u))
    if collection!='favorites':
        emit(s,u,row,collection+'Removed')
    s.delete(row)
    s.commit()
    return {'ok':True}


class Move(BaseModel):
    status:str
    note:str=''


@api.post('/{collection}/{ident}/transition',tags=['Workflow'])
def move(collection:str,ident:UUID,data:Move,s:DB,u:User):
    require(collection in ('pipeline','tasks'),'Invalid collection',404)
    row=s.get(models[collection],ident,with_for_update=True)
    require(row and get(s,Project,row.project).status not in ('Completed','Archived'),'Project is closed',409)
    require(leads(s,u,row.department) or row.employee==u.employee)
    transition(s,u,row,data.status,data.note)
    s.commit()
    return row


@api.post('/users',tags=['Accounts'])
def provision(data:NewAccount,s:DB,u:User):
    require(not single_user and u.role=='Director' and data.role in roles)
    emp=get(s,Employee,data.employee)
    ac=s.exec(select(Account).where(Account.employee==emp.id)).first()
    if ac:
        require(ac.id!=u.id)
        for login in related(s,Login,account=ac.id):
            s.delete(login)
        ac.role=data.role
        ac.username=data.username.lower()
        ac.digest=hash_password(data.password)
    else:
        ac=Account(employee=emp.id,username=data.username.lower(),role=data.role,digest=hash_password(data.password))
        s.add(ac)
    emit(s,u,emp,'AccountConfigured',{'role':data.role})
    s.commit()
    return {'id':ac.id}

