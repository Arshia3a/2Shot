from .settings import hosted, single_user
from datetime import timedelta

from uuid import UUID

from fastapi import APIRouter,Query

from sqlmodel import select

from sqlalchemy.dialects.postgresql import insert

from .access import management, require

from .resources import models, DB, User

from .models import (Calendar,Employee,Department,Project,Activity,Comment,Notification,Favorite,

                     Stage,Task,Asset,Dependency,Deliverable,Review,Account,Episode,Shot,EpisodeWork,now)

from .workflow import visible,accessible,leads,get,related,emit,TASK_FLOW,STAGE_FLOW,CLOSED



queries=APIRouter(prefix='/api/v1',tags=['Workspace'])





def reminders(s,u):

    allowed=visible(s,u)

    deadline=now().date()+timedelta(days=2)

    def notify(row,day,project):

        key=f'{row.id}:{day}:{u.employee}'

        if s.exec(select(Notification).where(Notification.reminder==key)).first():

            return

        event=Activity(event='DeadlineApproaching',entity=row.id,project=project,detail=row.name+' · '+str(day))

        notice=Notification(activity=event.id,employee=u.employee,reminder=key)

        s.add(event)

        s.flush()

        inserted=s.exec(insert(Notification).values(**notice.model_dump()).on_conflict_do_nothing().returning(Notification.id)).first()

        if not inserted:

            s.delete(event)

    for t in s.exec(select(Task).where(Task.project.in_(allowed),Task.due<=deadline, Task.status.notin_(CLOSED))):

        if accessible(s,u,t):

            notify(t,t.due,t.project)

    for project in s.exec(select(Project).where(Project.id.in_(allowed),Project.due<=deadline,

                                                Project.status.notin_(['Completed','Archived']))):

        notify(project,project.due,project.id)

    for stage in s.exec(select(Stage).where(Stage.project.in_(allowed),Stage.due<=deadline,Stage.finished==None)):

        if leads(s,u,stage.department) or stage.employee==u.employee:

            notify(stage,stage.due,stage.project)

    s.commit()





def snapshot(s,u):

    allowed=visible(s,u)

    rows={}

    for key,model in models.items():

        if model in (Dependency,Comment,Favorite,Calendar):

            continue

        q=select(model)

        if model==Project:

            q=q.where(Project.id.in_(allowed))

        elif hasattr(model,'project'):

            q=q.where(model.project.in_(allowed))

        rows[key]=list(s.exec(q.order_by(model.created)).all())

    rows['tasks']=[t for t in rows['tasks'] if accessible(s,u,t)]

    tasks={t.id for t in rows['tasks']}
    rows['episodes']=list(s.exec(select(Episode).where(Episode.project.in_(allowed))).all())
    ep_ids={e.id for e in rows['episodes']}
    rows['shots']=list(s.exec(select(Shot).where(Shot.episode.in_(ep_ids))).all())
    rows['episodeWork']=list(s.exec(select(EpisodeWork).where(EpisodeWork.task.in_(tasks))).all())

    rows['dependencies']=[d for d in s.exec(select(Dependency)) if d.task in tasks and d.requires in tasks]

    rows['versions']=s.exec(select(Deliverable).where(Deliverable.task.in_(tasks)).order_by(Deliverable.number.desc())).all()

    versions={x.id for x in rows['versions']}

    rows['reviews']=s.exec(select(Review).where(Review.version.in_(versions))).all()

    rows['assets']=[a for a in s.exec(select(Asset).where(Asset.project.in_(allowed))) if not a.task or a.task in tasks]

    rows['favorites']=related(s,Favorite,employee=u.employee)

    rows['calendar']=[c for c in s.exec(select(Calendar)) if (not c.project or c.project in allowed)

                      and (management(u) or c.employee==u.employee or not c.employee or

                           leads(s,u,get(s,Employee,c.employee).department))]

    rows['comments']=[c for c in s.exec(select(Comment).order_by(Comment.created.desc())) if c.task in tasks

                      or c.project in allowed or (c.employee and leads(s,u,get(s,Employee,c.employee).department))]

    notes=related(s,Notification,employee=u.employee)
    event_ids={n.activity for n in notes}
    notices_query=select(Activity).where(Activity.id.in_(event_ids))
    stage_ids={st.id for st in rows['pipeline']}
    allowed_events={ev.id for ev in s.exec(notices_query) if management(u) or
                   (not ev.project or ev.project in allowed) and
                   (not ev.event.startswith(('Task','Deliverable','Deadline')) or ev.entity in tasks or ev.entity in allowed or ev.entity in stage_ids)}
    rows['notifications']=[n for n in notes if n.activity in allowed_events]
    notices={n.activity for n in rows['notifications']}

    if not management(u):

        for e in rows['employees']:

            if not leads(s,u,e.department) and e.id!=u.employee:

                e.notes=e.bio=''

                e.presentation={}

    if u.role=='Director':

        rows['accounts']=[dict(employee=x.employee,role=x.role,username=x.username) for x in s.exec(select(Account))]

    q=select(Activity).order_by(Activity.created.desc())

    if not management(u):

        q=q.where((Activity.actor==u.employee)|(Activity.entity.in_(tasks))|

                  (Activity.id.in_(notices))|(Activity.entity.in_(allowed)))

    rows['activity']=s.exec(q).all()

    return rows





@queries.get('/workspace')

def workspace(s:DB,u:User):

    reminders(s,u)

    return {**snapshot(s,u),'me':u.employee,'role':u.role,'hosted':hosted,'singleUser':single_user,'taskFlow':TASK_FLOW,'stageFlow':STAGE_FLOW}





@queries.post('/notifications/read')

def mark_read(s:DB,u:User):

    for n in related(s,Notification,employee=u.employee,seen=False):

        n.seen=True

    s.commit()

    return {'ok':True}





@queries.get('/reports')

def metrics(s:DB,u:User,project:UUID|None=None,employee:UUID|None=None,department:UUID|None=None):

    state=snapshot(s,u)

    tasks=[t for t in state['tasks'] if (not project or t.project==project) and

           (not employee or t.employee==employee) and (not department or t.department==department)]

    def average(items):

        return round(sum(items)/len(items),2) if items else None

    versions={v.id:v for v in state['versions'] if v.task in {t.id for t in tasks}}

    return dict(tasks=len(tasks),completed=sum(t.status=='Completed' for t in tasks),

                overdue=sum(bool(t.due and t.due<now().date() and t.status not in CLOSED) for t in tasks),

                revisionRequests=sum(v.status=='Revision Required' for v in versions.values()),

                averageCompletionHours=average([(t.finished-t.created).total_seconds()/3600 for t in tasks if t.finished]),

                averageApprovalHours=average([(r.created-versions[r.version].created).total_seconds()/3600

                                             for r in state['reviews'] if r.version in versions and r.decision=='Approved']))





def register_list(key):

    def retrieve(s:DB,u:User,offset:int=Query(0,ge=0),limit:int=Query(50,ge=1,le=500),

                 search:str='',sort:str='created',descending:bool=True,project:UUID|None=None,

                 department:UUID|None=None,employee:UUID|None=None,status:str=''):

        rows=snapshot(s,u)[key]

        require(sort in ('name','created','updated','due','status','priority','position','number'),'Unknown sort key',422)

        filtered=[r for r in rows if search.casefold() in str(getattr(r,'name',getattr(r,'detail',''))).casefold()

                  and all(not v or getattr(r,k,None)==v for k,v in

                          [('project',project),('department',department),('employee',employee),('status',status)])]

        filtered.sort(key=lambda x:str(getattr(x,sort,'') or ''),reverse=descending)

        return {'total':len(filtered),'items':filtered[offset:offset+limit]}

    queries.add_api_route('/'+key,retrieve,methods=['GET'],name='List '+key)





for resource in [*models,'activity','notifications','versions','reviews','assets']:

    register_list(resource)



