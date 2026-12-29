"""Store external asset metadata and persistent authentication limits."""
import sqlalchemy as sa
from alembic import op

revision = '002'
down_revision = '001'


def upgrade():
    op.add_column('asset', sa.Column('url', sa.Text(), server_default='', nullable=False))
    op.add_column('asset', sa.Column('media_type', sa.String(64), server_default='', nullable=False))
    op.add_column('asset', sa.Column('storage', sa.String(16), server_default='local', nullable=False))
    op.create_table(
        'auth_attempt',
        sa.Column('key', sa.String(64), primary_key=True),
        sa.Column('expires', sa.DateTime(timezone=True), nullable=False),
        sa.Column('attempts', sa.Integer(), nullable=False),
    )
    op.create_index('ix_auth_attempt_expires', 'auth_attempt', ['expires'])
