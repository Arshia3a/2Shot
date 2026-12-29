"""Offline MCP agent tool contract and transaction tests; no live DB access."""
import os
os.environ.setdefault('DATABASE_URL','postgresql://localhost/twoshot_offline_only')
from datetime import timedelta
from types import SimpleNamespace
from uuid import uuid4
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.dialects.postgresql import dialect
from sqlmodel import select
import pytest
from backend import mcp_agent_ops as ops
from backend.models import Task, Project, now

P=uuid4()
U=SimpleNamespace(role='Director',employee=uuid4())

def changes(**patch):
    return ops.Changes.model_validate(dict(project=str(P),since='2000-01-01T00:00:00Z')|patch)

def test_cursor_watermark_and_filter_binding():
    d=changes(step='Layout',limit=10)
    until=now()
    last=(until-timedelta(seconds=1),'task',uuid4())
    c=ops.encode_cursor(d,until,last)
    assert ops.parse_cursor(changes(step='layout',limit=5,cursor=c))==(until,last)
    for patch in [{'project':str(uuid4())},{'employee':str(uuid4())},{'step':'render'}]:
        with pytest.raises(HTTPException) as e:ops.parse_cursor(changes(step='layout',cursor=c,**patch)) if 'step' not in patch else ops.parse_cursor(changes(cursor=c,**patch))
        assert e.value.status_code==422
    with pytest.raises(HTTPException):ops.parse_cursor(changes(cursor='broken'))
    with pytest.raises(ValidationError):changes(since='2020-01-01T00:00:00')
    with pytest.raises(ValidationError):changes(since=1234)

def test_page_sql_and_empty_feed(monkeypatch):
    monkeypatch.setattr(ops,'visible',lambda s,u:{P})
    class Session:
        def __init__(self):self.queries=[]
        def exec(self,q):
            self.queries.append(str(q.compile(dialect=dialect())))
            return SimpleNamespace(all=lambda:[])
    session=Session()
    res=ops.get_changes(session,U,changes(employee=str(U.employee),step='layout'))
    assert res['changes']==[] and res['next_cursor'] is None and not res['has_more']
    assert len(session.queries)==6
    assert all('LIMIT' in q and 'ORDER BY' in q and 'updated' in q for q in session.queries)
    assert 'episodework' in session.queries[0] and 'employee' in session.queries[0]
    assert 'jsonb_array_length' in '\n'.join(session.queries)
    session=Session();ops.get_changes(session,U,changes())
    assert len(session.queries)==7
    assert 'jsonb_array_length' in session.queries[3]
    assert 'mediareview.marks' in session.queries[3]
    assert 'mediareview.marks,' not in session.queries[3] # not selecting raw JSON
    d=changes()
    until=now();last=(until-timedelta(seconds=1),'task',uuid4())
    sql=str(ops.page(select(Task),Task.updated,Task.id,'task',d,until,last).compile(dialect=dialect()))
    assert 'task.id >' in sql and 'task.updated =' in sql

def test_batch_validation():
    tid=uuid4()
    def item(**patch):return dict(task=str(tid),status='Blocked',expected_status='Assigned')|patch
    for invalid in [dict(task=str(tid),status='Blocked'),item(status='Approved'),item(expected_updated='2020-01-01')]:
        with pytest.raises(ValidationError):ops.Batch.model_validate({'project':str(P),'changes':[invalid]})
    with pytest.raises(ValidationError):ops.Batch.model_validate({'project':str(P),'changes':[item(),item()]})
    with pytest.raises(ValidationError):ops.Batch.model_validate({'project':str(P),'changes':[item(task=str(uuid4())) for _ in range(21)]})

class FakeSession:
    def __init__(self,records):
        self.records={x.id:x for x in records};self.original={x.id:(x.status,x.updated) for x in records}
        self.project=SimpleNamespace(status='Active');self.commits=0;self.rollbacks=0;self.locks=[];self.events=[]
    def get(self,cls,ident,with_for_update=False):
        assert with_for_update
        self.locks.append(ident)
        return self.project if cls==Project else self.records.get(ident)
    def commit(self):self.commits+=1
    def rollback(self):
        self.rollbacks+=1
        for i,(status,updated) in self.original.items():self.records[i].status=status;self.records[i].updated=updated
        self.events.clear()

def rec(status='Assigned',project=P):
    return SimpleNamespace(id=uuid4(),status=status,project=project,department=uuid4(),updated=now())

def test_batch_atomic_and_idempotent(monkeypatch):
    monkeypatch.setattr(ops,'visible',lambda s,u:{P})
    monkeypatch.setattr(ops,'accessible',lambda s,u,t:True)
    monkeypatch.setattr(ops,'leads',lambda s,u,d:True)
    def transition(s,u,t,status,note):
        if t.status=='Waiting for Review':raise HTTPException(409,'invalid transition')
        t.status=status;t.updated=now();s.events.append(t.id)
    monkeypatch.setattr(ops,'transition',transition)
    first,second=rec(),rec('Waiting for Review')
    def data(pair,guard):
        return ops.Batch.model_validate({'project':str(P),'changes':[
          {'task':str(first.id),'status':'Blocked','expected_status':'Assigned'},
          {'task':str(pair.id),'status':'Blocked','expected_status':guard}]})
    s=FakeSession([first,second])
    with pytest.raises(HTTPException):ops.batch_task_work_status(s,U,data(second,'Waiting for Review'))
    assert first.status=='Assigned' and not s.commits and s.rollbacks==1 and s.events==[]
    # Guard failure is detected before transition; cross-project targets cannot mutate.
    second.status='Assigned'
    s=FakeSession([first,second])
    with pytest.raises(HTTPException):ops.batch_task_work_status(s,U,data(second,'Blocked'))
    assert first.status=='Assigned' and not s.commits and not s.events
    s=FakeSession([first,second])
    result=ops.batch_task_work_status(s,U,data(second,'Assigned'))
    assert result['changed_count']==2 and s.commits==1 and s.rollbacks==0
    assert s.locks[:2]==sorted([first.id,second.id])
    again=ops.batch_task_work_status(s,U,data(second,'Assigned'))
    assert again['changed_count']==0 and len(s.events)==2
    second.project=uuid4();s=FakeSession([first,second])
    with pytest.raises(HTTPException):ops.batch_task_work_status(s,U,data(second,'Assigned'))
    assert not s.commits
