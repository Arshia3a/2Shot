"""Private MCP OAuth client registrations, single-use grants, hashed rotating tokens."""
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID
from alembic import op

revision='004'
down_revision='003'

def upgrade():
    op.create_table('mcpclient',
        sa.Column('client_id',sa.String(80),primary_key=True),
        sa.Column('redirect_uri',sa.String(512),unique=True,nullable=False),
        sa.Column('created',sa.DateTime(timezone=True),nullable=False))
    op.create_table('mcpgrant',
        sa.Column('digest',sa.String(64),primary_key=True),
        sa.Column('client_id',sa.String(80),sa.ForeignKey('mcpclient.client_id'),nullable=False),
        sa.Column('account',UUID(as_uuid=True),sa.ForeignKey('account.id'),nullable=False),
        sa.Column('redirect_uri',sa.Text(),nullable=False),
        sa.Column('challenge',sa.String(128),nullable=False),
        sa.Column('scope',sa.Text(),nullable=False),
        sa.Column('expires',sa.DateTime(timezone=True),nullable=False))
    op.create_index('ix_mcpgrant_expires','mcpgrant',['expires'])
    op.create_table('mcptoken',
        sa.Column('digest',sa.String(64),primary_key=True),
        sa.Column('refresh_digest',sa.String(64),unique=True,nullable=False),
        sa.Column('client_id',sa.String(80),sa.ForeignKey('mcpclient.client_id'),nullable=False),
        sa.Column('account',UUID(as_uuid=True),sa.ForeignKey('account.id'),nullable=False),
        sa.Column('scope',sa.Text(),nullable=False),
        sa.Column('expires',sa.DateTime(timezone=True),nullable=False),
        sa.Column('refresh_expires',sa.DateTime(timezone=True),nullable=False),
        sa.Column('created',sa.DateTime(timezone=True),nullable=False))
    op.create_index('ix_mcptoken_expires','mcptoken',['expires'])

def downgrade():
    op.drop_table('mcptoken')
    op.drop_table('mcpgrant')
    op.drop_table('mcpclient')
