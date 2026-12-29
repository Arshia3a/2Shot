from datetime import date, datetime, timezone
from uuid import UUID, uuid4
from sqlalchemy import DateTime, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


def now():
    return datetime.now(timezone.utc)


class Record(SQLModel):
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    created: datetime = Field(default_factory=now, sa_type=DateTime(timezone=True))
    updated: datetime = Field(default_factory=now, sa_type=DateTime(timezone=True), index=True)


class Department(Record, table=True):
    name: str = Field(unique=True, max_length=150)
    description: str = ''
    supervisor: UUID | None = Field(None, foreign_key='employee.id')
    archived: bool = False


class Employee(Record, table=True):
    name: str
    department: UUID = Field(foreign_key='department.id', index=True)
    supervisor: UUID | None = Field(None, foreign_key='employee.id')
    job: str = ''
    category: str = 'Specialist'
    employment: str = 'Full time'
    experience: str = ''
    skills: str = ''
    bio: str = ''
    photo: str = ''
    status: str = 'Active'
    start: date | None = None
    notes: str = ''
    presentation: dict = Field(default_factory=dict, sa_type=JSONB)


class Account(Record, table=True):
    username: str = Field(unique=True)
    digest: str
    role: str
    employee: UUID = Field(foreign_key='employee.id', unique=True)


class Login(Record, table=True):
    token: str = Field(unique=True)
    account: UUID = Field(foreign_key='account.id')
    expires: datetime = Field(sa_type=DateTime(timezone=True))


class Project(Record, table=True):
    name: str
    description: str = ''
    kind: str = 'Loop'
    seconds: int | None = None
    status: str = 'Active'
    priority: str = 'Normal'
    start: date | None = None
    due: date | None = Field(None,index=True)
    manager: UUID = Field(foreign_key='employee.id')
    notes: str = ''
    schedule: datetime | None = Field(None,sa_type=DateTime(timezone=True))
    instagram: str = ''
    youtube: str = ''


class Member(Record, table=True):
    __table_args__ = (UniqueConstraint('project','employee'),)
    project: UUID = Field(foreign_key='project.id',index=True)
    employee: UUID = Field(foreign_key='employee.id',index=True)


class Unit(Record, table=True):
    __table_args__ = (UniqueConstraint('project','department'),)
    project: UUID = Field(foreign_key='project.id',index=True)
    department: UUID = Field(foreign_key='department.id',index=True)


class Stage(Record, table=True):
    project: UUID = Field(foreign_key='project.id',index=True)
    name: str
    position: int
    department: UUID | None = Field(None,foreign_key='department.id')
    employee: UUID | None = Field(None,foreign_key='employee.id')
    dependency: UUID | None = Field(None,foreign_key='stage.id')
    start: date | None = None
    due: date | None = None
    finished: datetime | None = Field(None,sa_type=DateTime(timezone=True))
    gate: bool = False
    status: str = 'Pending'


class Task(Record, table=True):
    name: str
    description: str = ''
    project: UUID = Field(foreign_key='project.id',index=True)
    stage: UUID = Field(foreign_key='stage.id',index=True)
    department: UUID = Field(foreign_key='department.id',index=True)
    employee: UUID | None = Field(None,foreign_key='employee.id',index=True)
    reviewer: UUID = Field(foreign_key='employee.id')
    status: str = Field('Backlog', index=True)
    priority: str = 'Normal'
    start: date | None = None
    due: date | None = Field(None,index=True)
    estimate: float = 0
    actual: float = 0
    progress: int = 0
    finished: datetime | None = Field(None,sa_type=DateTime(timezone=True))


class Dependency(Record, table=True):
    __table_args__ = (UniqueConstraint('task','requires'),)
    task: UUID = Field(foreign_key='task.id',index=True)
    requires: UUID = Field(foreign_key='task.id')


class Deliverable(Record, table=True):
    __table_args__ = (UniqueConstraint('task','number'),)
    task: UUID = Field(foreign_key='task.id',index=True)
    number: int
    note: str
    url: str = ''
    author: UUID = Field(foreign_key='employee.id')
    status: str = 'Waiting for Review'


class Asset(Record, table=True):
    version: UUID | None = Field(None,foreign_key='deliverable.id')
    project: UUID = Field(foreign_key='project.id',index=True)
    task: UUID | None = Field(None,foreign_key='task.id')
    name: str
    size: int
    url: str = ''
    media_type: str = ''
    storage: str = 'local'
    duration_ms: int | None = None


class Review(Record, table=True):
    version: UUID = Field(foreign_key='deliverable.id',unique=True)
    reviewer: UUID = Field(foreign_key='employee.id')
    decision: str
    note: str


class Calendar(Record, table=True):
    name: str
    kind: str
    start: datetime = Field(sa_type=DateTime(timezone=True),index=True)
    end: datetime = Field(sa_type=DateTime(timezone=True))
    project: UUID | None = Field(None,foreign_key='project.id')
    employee: UUID | None = Field(None,foreign_key='employee.id')
    notes: str = ''


class Comment(Record, table=True):
    project: UUID | None = Field(None,foreign_key='project.id',index=True)
    task: UUID | None = Field(None,foreign_key='task.id')
    employee: UUID | None = Field(None,foreign_key='employee.id')
    author: UUID = Field(foreign_key='employee.id')
    note: str


class Activity(Record, table=True):
    event: str = Field(index=True)
    actor: UUID | None = Field(None,foreign_key='employee.id')
    entity: UUID = Field(index=True)
    project: UUID | None = Field(None,foreign_key='project.id',index=True)
    detail: str
    changes: dict = Field(default_factory=dict,sa_type=JSONB)


class Notification(Record, table=True):
    activity: UUID = Field(foreign_key='activity.id')
    employee: UUID = Field(foreign_key='employee.id',index=True)
    seen: bool = False
    reminder: str | None = Field(None,unique=True)


class Favorite(Record, table=True):
    __table_args__ = (UniqueConstraint('employee','project'),)
    employee: UUID = Field(foreign_key='employee.id')
    project: UUID = Field(foreign_key='project.id')


class AgentIdentity(Record, table=True):
    employee: UUID = Field(foreign_key='employee.id')
    provider: str
    configuration: dict = Field(default_factory=dict,sa_type=JSONB)
    permissions: dict = Field(default_factory=dict,sa_type=JSONB)


class AgentExecution(Record, table=True):
    agent: UUID = Field(foreign_key='agentidentity.id')
    description: str



class MediaReview(SQLModel, table=True):
    """An overlay belongs to an immutable asset; its version is derived from Asset."""
    asset: UUID = Field(primary_key=True, foreign_key='asset.id', ondelete='CASCADE')
    revision: int = 0
    fps: float | None = None
    marks: list = Field(default_factory=list, sa_type=JSONB)
    editor: UUID | None = Field(None, foreign_key='employee.id')
    updated: datetime = Field(default_factory=now, sa_type=DateTime(timezone=True))


class MCPClient(SQLModel, table=True):
    client_id: str = Field(primary_key=True, max_length=80)
    redirect_uri: str = Field(unique=True, max_length=512)
    created: datetime = Field(default_factory=now, sa_type=DateTime(timezone=True))


class MCPGrant(SQLModel, table=True):
    digest: str = Field(primary_key=True, max_length=64)
    client_id: str = Field(foreign_key='mcpclient.client_id')
    account: UUID = Field(foreign_key='account.id')
    redirect_uri: str
    challenge: str = Field(max_length=128)
    scope: str = ''
    expires: datetime = Field(sa_type=DateTime(timezone=True), index=True)


class MCPToken(SQLModel, table=True):
    digest: str = Field(primary_key=True, max_length=64)
    refresh_digest: str = Field(unique=True, max_length=64)
    client_id: str = Field(foreign_key='mcpclient.client_id')
    account: UUID = Field(foreign_key='account.id')
    scope: str
    expires: datetime = Field(sa_type=DateTime(timezone=True), index=True)
    refresh_expires: datetime = Field(sa_type=DateTime(timezone=True))
    created: datetime = Field(default_factory=now, sa_type=DateTime(timezone=True))


class ReviewPlaylist(Record, table=True):
    """Ordered, owner-private review cut with explicit shot/preview mappings."""
    project: UUID = Field(foreign_key='project.id', ondelete='CASCADE', index=True)
    owner: UUID = Field(foreign_key='employee.id', ondelete='CASCADE', index=True)
    name: str = Field(max_length=120)
    revision: int = 1
    shots: list = Field(default_factory=list, sa_type=JSONB)


class Episode(Record, table=True):
    __table_args__ = (UniqueConstraint('project','code'),)
    project: UUID = Field(foreign_key='project.id', ondelete='CASCADE', index=True)
    code: str = Field(max_length=40)
    name: str = Field(max_length=180)
    character_mode: str = Field(default='design', max_length=10)
    character_source: UUID | None = Field(None, foreign_key='asset.id', ondelete='SET NULL')


class Shot(Record, table=True):
    __table_args__ = (UniqueConstraint('episode','code'),)
    episode: UUID = Field(foreign_key='episode.id', ondelete='CASCADE', index=True)
    code: str = Field(max_length=40)
    name: str = Field(max_length=180)
    position: int


class EpisodeWork(SQLModel, table=True):
    """Every production cell points to a normal studio task, with its normal versions."""
    task: UUID = Field(primary_key=True, foreign_key='task.id', ondelete='CASCADE')
    episode: UUID = Field(foreign_key='episode.id', ondelete='CASCADE', index=True)
    shot: UUID | None = Field(None, foreign_key='shot.id', ondelete='CASCADE', index=True)
    step: str = Field(max_length=24)
