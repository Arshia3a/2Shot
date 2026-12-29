"""Store video duration supplied by preview storage, for proportional playlist timeline."""
import sqlalchemy as sa
from alembic import op
revision='007'
down_revision='006'

def upgrade():
    op.add_column('asset',sa.Column('duration_ms',sa.Integer(),nullable=True))

def downgrade():
    op.drop_column('asset','duration_ms')
