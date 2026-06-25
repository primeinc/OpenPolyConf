"""add blf_type to blf_entries

Revision ID: 0010
Revises: 0009
Create Date: 2026-06-19
"""
from alembic import op
import sqlalchemy as sa

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "blf_entries",
        sa.Column("blf_type", sa.String(20), nullable=False, server_default="normal"),
    )


def downgrade() -> None:
    op.drop_column("blf_entries", "blf_type")
