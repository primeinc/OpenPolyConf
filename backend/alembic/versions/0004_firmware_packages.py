"""Add firmware_packages table and tenant firmware_package_id

Revision ID: 0004
Revises: 0003
Create Date: 2026-06-18 00:00:00.000000
"""
from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from alembic import op

revision: str = "0004"
down_revision: Union[str, None] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "firmware_packages",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("name", sa.String(256), nullable=False),
        sa.Column("version", sa.String(64), nullable=False),
        sa.Column("notes", sa.Text, nullable=True),
        sa.Column("storage_path", sa.String(512), nullable=False),
        sa.Column("sip_ld_exists", sa.Boolean, nullable=False, server_default="false"),
        sa.Column("sip_ver_exists", sa.Boolean, nullable=False, server_default="false"),
        sa.Column("file_count", sa.Integer, nullable=False, server_default="0"),
        sa.Column("zip_size", sa.Integer, nullable=True),
        sa.Column("is_active", sa.Boolean, nullable=False, server_default="true"),
        sa.Column("uploaded_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), onupdate=sa.func.now(), nullable=False),
    )

    op.add_column(
        "tenants",
        sa.Column(
            "firmware_package_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("firmware_packages.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_tenants_firmware_package_id", "tenants", ["firmware_package_id"])


def downgrade() -> None:
    op.drop_index("ix_tenants_firmware_package_id", table_name="tenants")
    op.drop_column("tenants", "firmware_package_id")
    op.drop_table("firmware_packages")
