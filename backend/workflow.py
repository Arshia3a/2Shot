"""Business rules shared by HTTP commands and future internal clients."""
from urllib.parse import urlsplit
from sqlmodel import select
from .access import require, management
from .db import departments, pipeline
from .settings import single_user
from .models import (Activity, Notification, Calendar, Employee, Task, Stage, Unit, Department,
                     Project, Member, Dependency, Deliverable, Review, EpisodeWork, Episode, now)

TASK_FLOW = {
    'Backlog':['Assigned','Cancelled'],
    'Assigned':['In Progress','Blocked','Cancelled'],
    'In Progress':['Blocked','Waiting for Review','Cancelled'],
    'Blocked':['In Progress','Cancelled'],
    'Waiting for Review':['Approved','Rejected','Revision Required'],
    'Rejected':['In Progress','Cancelled'],
    'Revision Required':['In Progress','Cancelled'],
    'Approved':['Completed'],
    'Completed':[], 'Cancelled':['Backlog']
}
STAGE_FLOW = {'Pending':['In Progress'], 'In Progress':['Waiting for Review','Completed'],
              'Waiting for Review':['Approved','Revision Required'], 'Revision Required':['In Progress'],
              'Approved':[], 'Completed':[]}
FINAL = {'Completed','Approved'}
CLOSED = {'Completed','Cancelled'}


def get(s, model, key):
    row=s.get(model,key) if key else None
    require(row is not None,model.__name__+' not found',404)
    return row


def related(s, model, **filters):
    return s.exec(select(model).filter_by(**filters)).all()


def leads(s,u,department):
    return management(u) or (u.role=='Supervisor' and s.get(Employee,u.employee).department==department)


def visible(s,u):
    if management(u):
        return set(s.exec(select(Project.id)).all())
    me=s.get(Employee,u.employee)
    projects={m.project for m in related(s,Member,employee=me.id)}
    projects.update(s.exec(select(Project.id).where(Project.manager==me.id)).all())
    projects.update(s.exec(select(Stage.project).where(Stage.employee==me.id)).all())
    projects.update(s.exec(select(Task.project).where((Task.employee==me.id)|(Task.reviewer==me.id))).all())
    if u.role=='Supervisor':
        projects.update(s.exec(select(Unit.project).where(Unit.department==me.department)).all())
        projects.update(s.exec(select(Task.project).where(Task.department==me.department)).all())
        projects.update(s.exec(select(Stage.project).where(Stage.department==me.department)).all())
    return projects


def accessible(s,u,t):
    return leads(s,u,t.department) or u.employee in (t.employee,t.reviewer)


def emit(s,u,row,event,changes=None,recipients=(),detail=None):
    project = row.id if isinstance(row,Project) else getattr(row,'project',None)
    activity=Activity(actor=u.employee,entity=row.id,event=event,project=project,
                      changes=changes or {},detail=detail or getattr(row,'name',event))
    s.add(activity)
    s.flush()
    targets=set(recipients)
    if project:
        targets.add(get(s,Project,project).manager)
    if event in ('ProjectStatusChanged','DeliverableSubmitted','StageReviewRequested','TaskAssigned','DeadlineApproaching'):
        from .models import Account
        targets.update(s.exec(select(Account.employee).where(Account.role.in_(['Director','Manager']))).all())
    if isinstance(row,Task):
        targets.update({row.reviewer,row.employee})
    if isinstance(row,Stage) and row.status=='Waiting for Review':
        from .models import Account
        targets.update(s.exec(select(Account.employee).where(Account.role=='Director')).all())
    for person in targets-{None}:
        s.add(Notification(activity=activity.id,employee=person))
    return activity


def valid_dates(row):
    if hasattr(row,'due') and row.start and row.due:
        require(row.due>=row.start,'Deadline precedes start',422)


def check_links(url,allowed=None):
    if url:
        try:
            parts=urlsplit(url)
        except ValueError:
            require(False, 'Invalid web address', 422)
        require(parts.scheme in ('http','https') and parts.hostname and
                (not allowed or (parts.scheme=='https' and parts.hostname in allowed and parts.path.strip('/'))),
                'Invalid web address',422)


def validate_sequence(s,row):
    # An edit can break a downstream gate even if this stage still has a valid dependency.
    stages={st.id:st for st in related(s,Stage,project=row.project)}
    stages[row.id]=row
    positions=set()
    gates=set()
    for stage in sorted(stages.values(),key=lambda st:st.position):
        require(stage.position>0,'Choose a positive stage number',422)
        require(stage.position not in positions,'Stage number already in use',409)
        positions.add(stage.position)
        upstream=set()
        pointer=stage.dependency
        while pointer:
            require(pointer in stages,'Unrelated stage',422)
            require(pointer not in upstream and pointer!=stage.id,'Circular stage dependency',409)
            upstream.add(pointer)
            pointer=stages[pointer].dependency
        require(gates<=upstream,'Required reviews must stay in the pipeline',409)
        if stage.gate:
            gates.add(stage.id)


def stage_ready(s,stage):
    if stage.dependency:
        require(get(s,Stage,stage.dependency).status in FINAL,'Finish the previous stage first',409)


def check_chain(graph):
    done=set()
    def visit(node,path):
        require(node not in path,'Circular dependency',409)
        if node in done:
            return
        for child in graph.get(node,[]):
            visit(child,path | {node})
        done.add(node)
    for key in graph:
        visit(key,set())


def configure(s,row,kind,actor):
    if kind=='team':
        get(s,Employee,row.employee)
    elif kind=='units':
        require(not get(s,Department,row.department).archived,'Department archived',409)
    elif kind=='projects':
        get(s,Employee,row.manager)
        check_links(row.instagram,{'www.instagram.com','instagram.com'})
        check_links(row.youtube,{'youtube.com','www.youtube.com','youtu.be','m.youtube.com'})
        if row.schedule:
            require(row.schedule.tzinfo,'Include the local time zone',422)
        episodes=related(s,Episode,project=row.id)
        all_tasks=related(s,Task,project=row.id)
        legacy=[t for t in all_tasks if not s.get(EpisodeWork,t.id)]
        episode_final=bool(episodes) and all(any(w.step=='mix' and get(s,Task,w.task).status=='Completed'
            for w in related(s,EpisodeWork,episode=e.id)) for e in episodes)
        if row.instagram or row.youtube or row.schedule:
            stages=related(s,Stage,project=row.id)
            gates=[st for st in stages if st.gate]
            legacy_ready=not legacy and bool(episodes) or bool(gates) and all(st.status=='Approved' for st in gates)
            require(legacy_ready and (not episodes or episode_final),'Publishing requires Director-approved gates and complete episode mixes',409)
        if row.instagram or row.youtube:
            require(row.instagram and row.youtube,'Record both public links together',422)
        if row.status=='Completed':
            stages=related(s,Stage,project=row.id)
            require((bool(episodes) and not legacy or stages and all(x.status in FINAL for x in stages))
                    and (not episodes or episode_final) and all(t.status in CLOSED for t in all_tasks),
                    'Finish pipeline and tasks first',409)
    elif kind=='dependencies':
        task=get(s,Task,row.task)
        other=get(s,Task,row.requires)
        require(task.project==other.project and task.status in ('Backlog','Assigned','Blocked'),
                'Set dependencies before starting work',409)
        graph={}
        for edge in s.exec(select(Dependency)).all()+[row]:
            graph.setdefault(edge.task,[]).append(edge.requires)
        check_chain(graph)
    elif kind=='employees':
        check_links(row.photo)
        require(not get(s,Department,row.department).archived,'Department archived',409)
        check_chain({e.id:[e.supervisor] for e in list(s.exec(select(Employee)).all())+[row] if e.supervisor})
    elif kind in ('tasks','pipeline'):
        if row.department:
            require(not get(s,Department,row.department).archived,'Department archived',409)
        if row.employee:
            e=get(s,Employee,row.employee)
            own_work = single_user and actor.role == 'Director' and e.id == actor.employee
            require((e.department==row.department or own_work) and e.status=='Active',
                    'Choose an available department member',409)
            conflicts=related(s,Calendar,employee=e.id,kind='Leave')
            if row.start and row.due:
                require(not any(c.start.date()<=row.start and c.end.date()>=row.due for c in conflicts),
                        'Employee is away for this interval',409)
        if kind=='tasks':
            st=get(s,Stage,row.stage)
            require(st.project==row.project and (s.get(EpisodeWork,row.id) or st.status not in FINAL),'Stage is closed or unrelated',409)
            get(s,Employee,row.reviewer)
        else:
            validate_sequence(s,row)
    elif kind=='calendar':
        require(row.start.tzinfo and row.end.tzinfo and row.end>row.start,'Invalid date range',422)
        if row.kind in ('Training','Leave'):
            require(row.employee,'Select an employee',422)
    valid_dates(row)


def seed_stages(s,p):
    previous=None
    for i,(name,index) in enumerate(pipeline):
        department=s.exec(select(Department).where(Department.name==departments[index],Department.archived==False)).first()
        st=Stage(name=name,project=p.id,position=i+1,department=department.id if department else None,
                 dependency=previous,gate=i in (0,3,6,8,11))
        s.add(st)
        s.flush()
        previous=st.id


def ready_task(s,t):
    if not s.get(EpisodeWork,t.id):
        stage=get(s,Stage,t.stage)
        stage_ready(s,stage)
        require(stage.status=='In Progress','Start this production stage first',409)
    require(all(get(s,Task,d.requires).status=='Completed' for d in related(s,Dependency,task=t.id)),
            'Complete prerequisite tasks first',409)


def transition(s,u,row,status,note=''):
    if isinstance(row,Task):
        require(status in TASK_FLOW[row.status] and status not in ('Waiting for Review','Approved','Rejected','Revision Required'),
                'Invalid transition. Reviews require a submission.',409)
        if row.status=='Cancelled' and not s.get(EpisodeWork,row.id):
            st=s.get(Stage,row.stage,with_for_update=True)
            require(st and st.status not in FINAL and st.status!='Waiting for Review',
                    'Cannot restore tasks after stage submission',409)
        if status not in ('Blocked','In Progress'):
            require(leads(s,u,row.department) or (status=='Completed' and row.employee==u.employee))
        if status=='In Progress':
            ready_task(s,row)
            require(row.employee and get(s,Employee,row.employee).status=='Active','Assign an active employee',409)
        if status=='Assigned':
            require(row.employee,'Select an assignee',422)
        if status=='Completed':
            versions=related(s,Deliverable,task=row.id)
            require(versions and max(versions,key=lambda v:v.number).status=='Approved','Approval required',409)
            row.progress=100
        if status=='Cancelled':
            require(not any(get(s,Task,d.task).status!='Cancelled' for d in related(s,Dependency,requires=row.id)),
                    'Remove dependent tasks first',409)
        event={'In Progress':'TaskStarted','Blocked':'TaskBlocked'}.get(status,'TaskStatusChanged')
    else:
        require(status in STAGE_FLOW[row.status],'Invalid stage transition',409)
        stage_ready(s,row)
        if row.status=='Waiting for Review':
            require(u.role=='Director' if row.gate else management(u))
            require(status!='Revision Required' or note.strip(),'Provide revision instructions',422)
        if status in ('Waiting for Review','Approved','Completed'):
            require(all(t.status in CLOSED for t in related(s,Task,stage=row.id) if not s.get(EpisodeWork,t.id)),'Open tasks remain',409)
            if row.gate:
                require(status!='Completed' and any(t.status=='Completed' for t in related(s,Task,stage=row.id) if not s.get(EpisodeWork,t.id)),
                        'Gate requires a completed task and director approval',409)
        event='StageReviewRequested' if status=='Waiting for Review' else 'StageStatusChanged'
    prev=row.status
    row.status=status
    row.updated=now()
    row.finished=now() if status in FINAL else None
    emit(s,u,row,event,dict(before=prev,after=status,note=note),[row.employee])


def review(s,u,t,version,decision,note):
    require(management(u) or t.reviewer==u.employee,'Only the assigned reviewer or management can decide')
    require(t.status==version.status=='Waiting for Review','Submission already reviewed',409)
    require(decision in TASK_FLOW[t.status] and note.strip(),'Decision and review notes required',422)
    s.add(Review(version=version.id,reviewer=u.employee,decision=decision,note=note))
    t.status=version.status=decision
    t.updated=version.updated=now()
    emit(s,u,t,'Deliverable'+decision.replace(' ',''),dict(version=str(version.id),note=note),[t.employee])

