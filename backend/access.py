from uuid import UUID
from datetime import timedelta
from hashlib import scrypt, sha256
from secrets import token_urlsafe, compare_digest
from fastapi import APIRouter, HTTPException, Depends, Response, Request
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy import text, delete
from sqlmodel import Session, select
from .models import Employee, Department, Login, Account, now
from .db import db, departments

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
    return {'setup':not bool(s.exec(select(Account)).first())}


@auth.post('/{operation}')
def sign(operation:str, data:Credentials,response:Response,s:Session=Depends(db)):
    username=data.username.lower()
    if operation=='setup':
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
        require(operation=='login','Unknown action',404)
        account=s.exec(select(Account).where(Account.username==username)).first()
        require(account and compare_digest(account.digest,hash_password(data.password,account.digest.split(':')[0]))
                and s.get(Employee,account.employee).status=='Active','Check your login details',401)
    token=token_urlsafe(40)
    s.exec(delete(Login).where(Login.expires<now()))
    s.add(Login(account=account.id,token=digest(token),expires=now()+timedelta(days=7)))
    s.commit()
    response.set_cookie('studio',token,httponly=True,samesite='strict',max_age=604800)
    return {'role':account.role}


@auth.delete('/session')
def logout(request:Request,response:Response,s:Session=Depends(db)):
    s.exec(delete(Login).where(Login.token==digest(request.cookies.get('studio',''))))
    s.commit()
    response.delete_cookie('studio')
    return {'ok':True}

