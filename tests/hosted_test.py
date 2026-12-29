"""Run only with STUDIO_MODE=hosted and a disposable twoshot_hosted_qa database."""
from secrets import token_urlsafe

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend.db import engine, migrate
from backend.main import app
from backend.settings import hosted, public_host, setup_token
from backend.storage import uploader

pytestmark = pytest.mark.skipif(
    not hosted or engine.url.database != 'twoshot_hosted_qa',
    reason='requires the isolated hosted QA database',
)


def test_director_and_shared_assets(monkeypatch):
    uploads = []
    monkeypatch.setattr(uploader, 'upload', lambda f, **opts: (
        uploads.append((f.read(), opts)) or {'format': 'png', 'bytes': 3}
    ))
    origin = 'https://' + public_host
    password = token_urlsafe(6)  # exactly 8 characters; minimum hosted password
    data = {'username': 'director', 'password': password}

    with TestClient(app, base_url=origin) as owner, TestClient(app, base_url=origin) as other:
        with engine.begin() as conn:
            conn.execute(text('TRUNCATE employee, project, activity, calendar, auth_attempt CASCADE'))
        migrate()

        def post(path, status=200, **kwargs):
            response = owner.post('/api/v1/' + path, **kwargs)
            assert response.status_code == status, response.text
            return response

        def state(client=owner):
            response = client.get('/api/v1/workspace')
            assert response.status_code == 200
            return response.json()

        def auth_path(action):
            return '/api/v1/auth/' + action

        assert owner.get('/healthz').json() == {'ok': True}
        assert owner.get(auth_path('status')).json() == {'setup': True, 'setupToken': True}
        assert other.get('/api/v1/workspace').status_code == 401
        assert owner.post(auth_path('register'), json=data).status_code == 404
        post('auth/setup', 403, json={**data, 'name': 'Director'})
        post('auth/setup', 422, json={**data, 'password': 'seven77', 'name': 'Director', 'setup_token': setup_token})
        response = post('auth/setup', json={**data, 'name': 'Director', 'setup_token': setup_token})
        cookie = response.headers['set-cookie'].lower()
        assert 'secure' in cookie and 'httponly' in cookie and 'samesite=strict' in cookie
        assert owner.get(auth_path('status')).json() == {'setup': False, 'setupToken': False}
        post('auth/setup', 403, json={**data, 'name': 'Director', 'setup_token': setup_token})
        post('auth/login', 403, headers={'Origin': 'https://example.net'}, json=data)
        assert other.post(auth_path('login'), json=data).status_code == 200
        workspace = state()
        assert workspace['role'] == 'Director'
        assert len(workspace['departments']) == 16
        director = workspace['me']
        post('users', 403, json={**data, 'employee': director, 'role': 'Director'})

        project = post('projects', json={'name': 'Loop QA', 'manager': director}).json()
        first = min(state()['pipeline'], key=lambda stage: stage['position'])
        assert first['gate']
        task = post('tasks', json={
            'name': 'Storyboard QA', 'project': project['id'], 'stage': first['id'],
            'department': first['department'], 'employee': director, 'reviewer': director,
        }).json()
        assert task['status'] == 'Assigned'

        base_fields = {'project': project['id'], 'task': task['id']}
        post('deliverables', 422, data={**base_fields, 'url': 'javascript:alert(1)'})
        post('deliverables', 422, data=base_fields, files={'uploads': ('payload.svg', b'<svg/>')})
        preview = post('deliverables', data=base_fields, files={'uploads': ('preview.png', b'png')}).json()
        assert uploads[0][0] == b'png'
        assert uploads[0][1]['type'] == 'authenticated'
        link = 'https://drive.google.com/file/d/test-preview/view'
        post('deliverables', data={**base_fields, 'url': link, 'link_name': 'Original'})
        second = state(other)
        assert second['projects'][0]['id'] == project['id']
        assert second['tasks'][0]['id'] == task['id']
        assert {a['storage'] for a in second['assets']} == {'link', 'cloudinary'}
        assert next(a for a in second['assets'] if a['storage'] == 'link')['url'] == link

        route = '/api/v1/deliverables/' + preview['assets'][0] + '/download?inline=true'
        signed = other.get(route, follow_redirects=False)
        assert signed.status_code == 302 and signed.headers['cache-control'] == 'no-store'
        assert 'expires_at=' in signed.headers['location']
        owner.delete('/api/v1/auth/session')
        assert owner.get(route, follow_redirects=False).status_code == 401
        for _ in range(9):
            assert other.post(auth_path('login'), json={**data, 'password': 'invalid123'}).status_code == 401
        assert other.post(auth_path('login'), json=data).status_code == 429
