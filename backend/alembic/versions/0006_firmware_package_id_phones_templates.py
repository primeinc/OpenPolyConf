"""Add firmware_package_id to phones and templates

Revision ID: 0006
Revises: 0005
Create Date: 2026-06-18 00:00:00.000000
"""
from typing import Sequence, Union
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from alembic import op

revision: str = "0006"
down_revision: Union[str, None] = "0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "phones",
        sa.Column(
            "firmware_package_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("firmware_packages.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "templates",
        sa.Column(
            "firmware_package_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("firmware_packages.id", ondelete="SET NULL"),
            nullable=True,
            index=True,
        ),
    )


def downgrade() -> None:
    op.drop_column("templates", "firmware_package_id")
    op.drop_column("phones", "firmware_package_id")
