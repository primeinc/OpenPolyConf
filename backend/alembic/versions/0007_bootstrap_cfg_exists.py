"""Add bootstrap_cfg_exists to firmware_packages

Revision ID: 0007
Revises: 0006
Create Date: 2026-06-18 00:00:00.000000
"""
from typing import Sequence, Union
import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: Union[str, None] = "0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "firmware_packages",
        sa.Column("bootstrap_cfg_exists", sa.Boolean(), nullable=False, server_default="false"),
    )


def downgrade() -> None:
    op.drop_column("firmware_packages", "bootstrap_cfg_exists")
