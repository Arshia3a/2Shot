"""Run the studio and its private, loopback-only PostgreSQL cluster."""
import os
import secrets
import subprocess
import sys
import webbrowser
import time
from pathlib import Path
from threading import Timer
from urllib.request import urlopen

BASE = Path(__file__).resolve().parent
DATA = BASE / 'StudioData'
BIN = BASE / 'node_modules/@embedded-postgres/windows-x64/native/bin'
PORT = 8250

def run(name, *args, **kwargs):
    return subprocess.run([str(BIN / (name+'.exe')), *args], check=True, **kwargs)

def database():
    if 'DATABASE_URL' in os.environ:
        return
    DATA.mkdir(exist_ok=True)
    password = DATA/'pg.secret'
    cluster = DATA/'database'
    if not (cluster/'PG_VERSION').exists():
        if not password.exists():
            password.write_text(secrets.token_urlsafe(36), encoding='ascii')
        run('initdb','-D',cluster,'-U','studio','--encoding=UTF8','--locale=C',
            '--auth=scram-sha-256','--pwfile',password)
    status = subprocess.run([str(BIN/'pg_ctl.exe'), 'status','-D',cluster],capture_output=True)
    if status.returncode:
        run('pg_ctl','start','-D',cluster,'-l',DATA/'postgres.log',
            '-o','-p 55472 -h 127.0.0.1 -c timezone=UTC','-w')
    os.environ['DATABASE_URL'] = 'postgresql+psycopg://studio:'+password.read_text().strip()+'@127.0.0.1:55472/postgres'

def ready():
    try:
        with urlopen(f'http://127.0.0.1:{PORT}/api/v1/auth/status',timeout=1) as res:
            return res.status == 200
    except OSError:
        return False

def show():
    for _ in range(60):
        if ready():
            webbrowser.open(f'http://127.0.0.1:{PORT}')
            return
        time.sleep(.5)

if __name__=='__main__':
    os.chdir(BASE)
    if not ready():
        database()
        if '--db' in sys.argv:
            sys.exit()
        import uvicorn
        from backend.main import app
        if '--open' in sys.argv:
            Timer(.2,show).start()
        uvicorn.run(app,host='127.0.0.1',port=PORT)
    elif '--open' in sys.argv:
        show()

