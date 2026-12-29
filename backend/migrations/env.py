from alembic import context
from backend.models import SQLModel
context.configure(connection=context.config.attributes['connection'],target_metadata=SQLModel.metadata)
with context.begin_transaction():
    context.run_migrations()

