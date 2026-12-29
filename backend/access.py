from uuid import UUID
from datetime import timedelta
from hashlib import scrypt, sha256
from secrets import token_urlsafe, compare_digest
from fastapi import APIRouter, HTTPException, Depends, Response, Request
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy import text, delete
from sqlmodel import Session, select
from .models import Employee, Department, Login, Account, now
from .db import db, departments, engine
from .settings import hosted, setup_token

auth = APIRouter(prefix='/api/v1/auth',tags=['Authentication'])
roles = ['Director','Manager','Supervisor','Employee']


def require(ok, message='Permission denied', code=403):
    if not ok:
        raise HTTPException(code,message)


def hash_password(password,salt=None):
    salt = salt or token_urlsafe(16)
    return salt+':'+scrypt(password.encode(),salt=salt.encode(),n=16384,p=1,r=8).hex()


def digest(token):
    return sha256(token.encode()).hexdigest()


def user(request:Request,s:Session=Depends(db)):
    token=request.cookies.get('studio','')
    account=s.exec(select(Account).join(Login).where(Login.token==digest(token), Login.expires>now())).first()
    require(account and s.get(Employee,account.employee).status=='Active','Please sign in',401)
    return account


def management(u):
    return u.role in ('Director','Manager')


class Credentials(BaseModel):
    model_config=ConfigDict(extra='forbid')
    username:str=Field(min_length=2,max_length=64,pattern=r'^[\w.\-]+$')
    password:str=Field(min_length=8,max_length=128)
    name:str=Field(default='',max_length=120)


class NewAccount(Credentials):
    employee:UUID
    role:str


@auth.get('/status')
def status(s:Session=Depends(db)):
    setup = (not hosted or bool(setup_token)) and not bool(s.exec(select(Account)).first())
    return {'setup': setup, 'setupToken': setup and hosted}


class InitialCredentials(Credentials):
    setup_token: str = Field(default='', max_length=256)


def limit_attempts(operation, username):
    if not hosted:
        return
    instant = now()
    limits = [(digest(operation), 60), (digest(operation + ':' + username), 10)]
    with engine.begin() as conn:
        conn.execute(text('DELETE FROM auth_attempt WHERE expires <= :instant'), {'instant': instant})
        for key, limit in limits:
            attempt = conn.execute(text("""
                INSERT INTO auth_attempt (key, expires, attempts) VALUES (:key, :expires, 1)
                ON CONFLICT (key) DO UPDATE SET attempts = auth_attempt.attempts + 1
                WHERE auth_attempt.attempts < :limit RETURNING attempts
            """), {'key': key, 'expires': instant + timedelta(minutes=5), 'limit': limit}).scalar()
            if attempt is None:
                break
    if attempt is None:
        raise HTTPException(429, 'Too many attempts. Try again in five minutes.',
                            headers={'Retry-After': '300'})


@auth.post('/{operation}')
def sign(operation:str, data:InitialCredentials,response:Response,s:Session=Depends(db)):
    username=data.username.lower()
    require(operation in ('setup','login'),'Unknown action',404)
    if operation=='setup':
        if hosted:
            require(bool(setup_token), 'Studio setup is disabled', 404)
            limit_attempts(operation, username)
            require(compare_digest(digest(data.setup_token), digest(setup_token)),
                    'Check your setup token', 403)
            require(len(data.password)>=12,'Choose a password with at least 12 characters',422)
        s.exec(text('SELECT pg_advisory_xact_lock(825001)'))
        require(not s.exec(select(Account)).first(),'Already configured')
        require(data.name.strip(),'Enter your name',422)
        dept=s.exec(select(Department).where(Department.name==departments[0])).first()
        if not dept:
            dept=Department(name=departments[0])
            s.add(dept)
            s.flush()
        director=Employee(name=data.name.strip(),department=dept.id,job='Studio Director',category='Studio Director')
        s.add(director)
        s.flush()
        account=Account(employee=director.id,role='Director',username=username,digest=hash_password(data.password))
        s.add(account)
        s.flush()
    else:
        limit_attempts(operation, username)
        account=s.exec(select(Account).where(Account.username==username)).first()
        stored = account.digest if account else 'unused:' + '0' * 128
        matches = compare_digest(stored, hash_password(data.password, stored.split(':')[0]))
        require(account and matches
                and s.get(Employee,account.employee).status=='Active','Check your login details',401)
    token=token_urlsafe(40)
    s.exec(delete(Login).where(Login.expires<now()))
    s.add(Login(account=account.id,token=digest(token),expires=now()+timedelta(days=7)))
    s.commit()
    response.set_cookie('studio',token,httponly=True,secure=hosted,samesite='strict',max_age=604800)
    return {'role':account.role}


@auth.delete('/session')
def logout(request:Request,response:Response,s:Session=Depends(db)):
    s.exec(delete(Login).where(Login.token==digest(request.cookies.get('studio',''))))
    s.commit()
    response.delete_cookie('studio',secure=hosted,httponly=True,samesite='strict')
    return {'ok':True}

