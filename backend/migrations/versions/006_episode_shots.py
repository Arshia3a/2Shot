"""Episode and shot hierarchy. Production cells reference existing tasks."""
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID
from alembic import op
revision='006'
down_revision='005'

def record_columns():
    return [sa.Column('id',UUID(as_uuid=True),primary_key=True),
            sa.Column('created',sa.DateTime(timezone=True),nullable=False),
            sa.Column('updated',sa.DateTime(timezone=True),nullable=False)]

def upgrade():
    op.create_table('episode',*record_columns(),
        sa.Column('project',UUID(as_uuid=True),sa.ForeignKey('project.id',ondelete='CASCADE'),nullable=False),
        sa.Column('code',sa.String(40),nullable=False),sa.Column('name',sa.String(180),nullable=False),
        sa.Column('character_mode',sa.String(10),nullable=False),
        sa.Column('character_source',UUID(as_uuid=True),sa.ForeignKey('asset.id',ondelete='SET NULL'),nullable=True),
        sa.UniqueConstraint('project','code'))
    op.create_table('shot',*record_columns(),
        sa.Column('episode',UUID(as_uuid=True),sa.ForeignKey('episode.id',ondelete='CASCADE'),nullable=False),
        sa.Column('code',sa.String(40),nullable=False),sa.Column('name',sa.String(180),nullable=False),
        sa.Column('position',sa.Integer(),nullable=False),sa.UniqueConstraint('episode','code'))
    op.create_table('episodework',
        sa.Column('task',UUID(as_uuid=True),sa.ForeignKey('task.id',ondelete='CASCADE'),primary_key=True),
        sa.Column('episode',UUID(as_uuid=True),sa.ForeignKey('episode.id',ondelete='CASCADE'),nullable=False),
        sa.Column('shot',UUID(as_uuid=True),sa.ForeignKey('shot.id',ondelete='CASCADE'),nullable=True),
        sa.Column('step',sa.String(24),nullable=False))
    for table,keys in [('episode',['project','updated']),('shot',['episode','updated']),('episodework',['episode','shot'])]:
        for k in keys:op.create_index('ix_'+table+'_'+k,table,[k])

def downgrade():
    op.drop_table('episodework');op.drop_table('shot');op.drop_table('episode')
