"""add phone config_overrides

Revision ID: 0009
Revises: 0008
Create Date: 2026-06-19
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("phones", sa.Column("config_overrides", JSONB, nullable=True))


def downgrade() -> None:
    op.drop_column("phones", "config_overrides")
