"""Only use the isolated QA database on the private bundled PostgreSQL instance."""
import os
import shutil
from pathlib import Path
import psycopg
import tempfile
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import launch
launch.database()
url=os.environ['DATABASE_URL']
assert '@127.0.0.1:55472/postgres' in url
test_name='twoshot_browser_qa' if '--serve' in sys.argv else 'twoshot_checks'
with psycopg.connect(url.replace('postgresql+psycopg','postgresql'),autocommit=True) as c:
    if not c.execute('select 1 from pg_database where datname=%s',(test_name,)).fetchone():
        c.execute(psycopg.sql.SQL('create database {}').format(psycopg.sql.Identifier(test_name)))
os.environ['DATABASE_URL']=url.rsplit('/',1)[0]+'/'+test_name
os.environ['STUDIO_STORAGE']=str(launch.DATA/test_name/'files')
from backend.main import app
from backend.db import engine
from sqlalchemy import text

if __name__=='__main__':
    if '--serve' in sys.argv:
        import uvicorn
        uvicorn.run(app,port=8253,host='127.0.0.1')
    else:
        os.environ['PYTEST_DISABLE_PLUGIN_AUTOLOAD']='1'
        import pytest
        sys.exit(pytest.main(['tests/workflow_test.py','-q','--tb=short']))

