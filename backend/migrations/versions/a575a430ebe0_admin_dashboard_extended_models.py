"""admin_dashboard_extended_models

Revision ID: a575a430ebe0
Revises: 95b0188517fd
Create Date: 2026-04-16 17:59:05.046866

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'a575a430ebe0'
down_revision: Union[str, None] = '95b0188517fd'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # ── Create new enum types ────────────────────────────────────────────────
    project_priority_enum = postgresql.ENUM(
        'low', 'medium', 'high', 'critical',
        name='project_priority', create_type=False
    )
    project_priority_enum.create(op.get_bind(), checkfirst=True)

    # Extend project_status enum with new values (safe in Postgres)
    op.execute("ALTER TYPE project_status ADD VALUE IF NOT EXISTS 'on_hold'")
    op.execute("ALTER TYPE project_status ADD VALUE IF NOT EXISTS 'completed'")
    op.execute("ALTER TYPE project_status ADD VALUE IF NOT EXISTS 'cancelled'")

    # ── org_settings new columns ─────────────────────────────────────────────
    op.add_column('org_settings', sa.Column('org_name', sa.String(length=255), nullable=True))
    op.add_column('org_settings', sa.Column('org_logo_url', sa.Text(), nullable=True))
    op.add_column('org_settings', sa.Column('org_email', sa.String(length=255), nullable=True))
    op.add_column('org_settings', sa.Column('org_phone', sa.String(length=64), nullable=True))
    op.add_column('org_settings', sa.Column('org_website', sa.String(length=255), nullable=True))
    op.add_column('org_settings', sa.Column('org_address_line1', sa.String(length=255), nullable=True))
    op.add_column('org_settings', sa.Column('org_address_line2', sa.String(length=255), nullable=True))
    op.add_column('org_settings', sa.Column('org_city', sa.String(length=128), nullable=True))
    op.add_column('org_settings', sa.Column('org_state', sa.String(length=128), nullable=True))
    op.add_column('org_settings', sa.Column('org_country', sa.String(length=128), nullable=True))
    op.add_column('org_settings', sa.Column('org_postal_code', sa.String(length=32), nullable=True))
    op.add_column('org_settings', sa.Column('org_tax_id', sa.String(length=64), nullable=True))
    op.add_column('org_settings', sa.Column('timesheet_header_note', sa.Text(), nullable=True))
    op.add_column('org_settings', sa.Column('timesheet_footer_note', sa.Text(), nullable=True))
    op.add_column('org_settings', sa.Column('timesheet_columns_json', sa.Text(), nullable=True))

    # ── projects new columns ─────────────────────────────────────────────────
    op.add_column('projects', sa.Column(
        'priority',
        sa.Enum('low', 'medium', 'high', 'critical', name='project_priority'),
        nullable=False,
        server_default='medium'
    ))
    op.add_column('projects', sa.Column('client_name', sa.String(length=255), nullable=True))
    op.add_column('projects', sa.Column('client_email', sa.String(length=255), nullable=True))
    op.add_column('projects', sa.Column('client_phone', sa.String(length=64), nullable=True))
    op.add_column('projects', sa.Column('client_company', sa.String(length=255), nullable=True))
    op.add_column('projects', sa.Column('client_country', sa.String(length=128), nullable=True))
    op.add_column('projects', sa.Column(
        'is_international_client', sa.Boolean(), nullable=False, server_default='false'
    ))
    op.add_column('projects', sa.Column('start_date', sa.Date(), nullable=True))
    op.add_column('projects', sa.Column('deadline', sa.Date(), nullable=True))
    op.add_column('projects', sa.Column('estimated_hours', sa.Integer(), nullable=True))
    op.add_column('projects', sa.Column('budget', sa.Numeric(precision=12, scale=2), nullable=True))
    op.add_column('projects', sa.Column(
        'budget_currency', sa.String(length=3), nullable=False, server_default='USD'
    ))
    op.add_column('projects', sa.Column('tags', sa.Text(), nullable=True))

    # ── users new columns ────────────────────────────────────────────────────
    op.add_column('users', sa.Column('phone', sa.String(length=64), nullable=True))
    op.add_column('users', sa.Column('job_title', sa.String(length=255), nullable=True))
    op.add_column('users', sa.Column('employee_id', sa.String(length=64), nullable=True))
    op.add_column('users', sa.Column('org_name', sa.String(length=255), nullable=True))
    op.add_column('users', sa.Column('org_logo_url', sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column('users', 'org_logo_url')
    op.drop_column('users', 'org_name')
    op.drop_column('users', 'employee_id')
    op.drop_column('users', 'job_title')
    op.drop_column('users', 'phone')
    op.drop_column('projects', 'tags')
    op.drop_column('projects', 'budget_currency')
    op.drop_column('projects', 'budget')
    op.drop_column('projects', 'estimated_hours')
    op.drop_column('projects', 'deadline')
    op.drop_column('projects', 'start_date')
    op.drop_column('projects', 'is_international_client')
    op.drop_column('projects', 'client_country')
    op.drop_column('projects', 'client_company')
    op.drop_column('projects', 'client_phone')
    op.drop_column('projects', 'client_email')
    op.drop_column('projects', 'client_name')
    op.drop_column('projects', 'priority')
    op.drop_column('org_settings', 'timesheet_columns_json')
    op.drop_column('org_settings', 'timesheet_footer_note')
    op.drop_column('org_settings', 'timesheet_header_note')
    op.drop_column('org_settings', 'org_tax_id')
    op.drop_column('org_settings', 'org_postal_code')
    op.drop_column('org_settings', 'org_country')
    op.drop_column('org_settings', 'org_state')
    op.drop_column('org_settings', 'org_city')
    op.drop_column('org_settings', 'org_address_line2')
    op.drop_column('org_settings', 'org_address_line1')
    op.drop_column('org_settings', 'org_website')
    op.drop_column('org_settings', 'org_phone')
    op.drop_column('org_settings', 'org_email')
    op.drop_column('org_settings', 'org_logo_url')
    op.drop_column('org_settings', 'org_name')
    op.execute("DROP TYPE IF EXISTS project_priority")
