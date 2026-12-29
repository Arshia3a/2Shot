"""Version-scoped non-destructive review overlays."""
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID
from alembic import op

revision = '003'
down_revision = '002'

def upgrade():
    op.create_table(
        'mediareview',
        sa.Column('asset', UUID(as_uuid=True), sa.ForeignKey('asset.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('revision', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('fps', sa.Float(), nullable=True),
        sa.Column('marks', JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column('editor', UUID(as_uuid=True), sa.ForeignKey('employee.id'), nullable=True),
        sa.Column('updated', sa.DateTime(timezone=True), nullable=False),
    )

def downgrade():
    op.drop_table('mediareview')
