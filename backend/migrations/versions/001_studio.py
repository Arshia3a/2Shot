"""Initial studio schema."""
from alembic import op
from pathlib import Path

revision='001'
down_revision=None

def upgrade():
    op.execute(Path(__file__).with_suffix('.sql').read_text(encoding='utf8'))

