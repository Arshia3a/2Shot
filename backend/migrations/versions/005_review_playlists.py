"""Persistent project-scoped review playlists."""
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID
from alembic import op
revision='005'
down_revision='004'

def upgrade():
    op.create_table('reviewplaylist',
        sa.Column('id', UUID(as_uuid=True), primary_key=True),
        sa.Column('created', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated', sa.DateTime(timezone=True), nullable=False),
        sa.Column('project', UUID(as_uuid=True), sa.ForeignKey('project.id', ondelete='CASCADE'), nullable=False),
        sa.Column('owner', UUID(as_uuid=True), sa.ForeignKey('employee.id', ondelete='CASCADE'), nullable=False),
        sa.Column('name', sa.String(120), nullable=False),
        sa.Column('revision', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('shots', JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")))
    for key in ('updated','owner','project'):
        op.create_index('ix_reviewplaylist_'+key,'reviewplaylist',[key])

def downgrade():
    op.drop_table('reviewplaylist')
