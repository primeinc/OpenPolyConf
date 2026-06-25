"""Add firmware_id to templates

Revision ID: 0003
Revises: 0002
Create Date: 2026-06-18 00:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from alembic import op

revision: str = "0003"
down_revision: Union[str, None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "templates",
        sa.Column(
            "firmware_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("firmware.id", ondelete="SET NULL"),
            nullable=True,
            comment="Optional firmware version this template targets; phones inherit it",
        ),
    )
    op.create_index("ix_templates_firmware_id", "templates", ["firmware_id"])


def downgrade() -> None:
    op.drop_index("ix_templates_firmware_id", table_name="templates")
    op.drop_column("templates", "firmware_id")
