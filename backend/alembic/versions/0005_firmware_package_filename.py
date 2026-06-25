"""Add firmware_filename to firmware_packages

Revision ID: 0005
Revises: 0004
Create Date: 2026-06-18 00:00:00.000000
"""
from typing import Sequence, Union
import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: Union[str, None] = "0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "firmware_packages",
        sa.Column("firmware_filename", sa.String(256), nullable=True,
                  comment="Main .ld firmware image filename (e.g. sip_590.ld)"),
    )


def downgrade() -> None:
    op.drop_column("firmware_packages", "firmware_filename")
