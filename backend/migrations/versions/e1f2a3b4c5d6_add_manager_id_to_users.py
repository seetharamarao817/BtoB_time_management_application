"""add manager_id to users

Revision ID: e1f2a3b4c5d6
Revises: d9248cd2ede5
Create Date: 2026-04-17 00:03:00

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = 'e1f2a3b4c5d6'
down_revision = 'd9248cd2ede5'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        'users',
        sa.Column('manager_id', postgresql.UUID(as_uuid=True), nullable=True)
    )
    op.create_foreign_key(
        'fk_users_manager_id',
        'users', 'users',
        ['manager_id'], ['id'],
        ondelete='SET NULL'
    )
    # Also add the new notification type enum values if column exists
    op.execute(
        "ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'role_changed'"
    )
    op.execute(
        "ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'manager_assigned'"
    )
    op.execute(
        "ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'project_role_changed'"
    )
    op.execute(
        "ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'removed_from_project'"
    )


def downgrade() -> None:
    op.drop_constraint('fk_users_manager_id', 'users', type_='foreignkey')
    op.drop_column('users', 'manager_id')
