from pathlib import Path
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlmodel import create_engine, Session, select
from .models import Department
from .settings import database_url

engine = create_engine(database_url(),pool_pre_ping=True)
departments = ['Executive Management','Production Management','Story and Script','Character Design',
               'Concept Art','Storyboard and Layout','3D Modeling','Rigging','Animation','AI Video Production',
               'Lighting and Rendering','Editing and Post-production','Sound Design','Quality Control',
               'Marketing and Publishing','Research and Development']
pipeline = [('Development',1),('Story and Script',2),('Visual Development',4),('Character Design',3),
            ('Concept Art and Look Development',4),('Storyboard',5),('Layout and Pre-production',5),
            ('Animation Production',8),('Rendering',10),('Editing and Post-production',11),
            ('Sound Design',12),('Quality Control',13),('Marketing and Publishing',14)]

def migrate():
    cfg=Config()
    cfg.set_main_option('script_location',str(Path(__file__).parent/'migrations'))
    with engine.begin() as conn:
        conn.execute(text('SELECT pg_advisory_xact_lock(825002)'))
        cfg.attributes['connection']=conn
        command.upgrade(cfg,'head')
        with Session(conn) as s:
            if not s.exec(select(Department)).first():
                s.add_all([Department(name=n) for n in departments])
                s.flush()

def db():
    with Session(engine,expire_on_commit=False) as s:
        yield s

