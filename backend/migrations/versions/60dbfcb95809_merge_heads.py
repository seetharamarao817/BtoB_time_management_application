"""merge_heads

Revision ID: 60dbfcb95809
Revises: 967f1447a772, e1f2a3b4c5d6
Create Date: 2026-04-17 00:04:41.620183

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = '60dbfcb95809'
down_revision: Union[str, None] = ('967f1447a772', 'e1f2a3b4c5d6')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
