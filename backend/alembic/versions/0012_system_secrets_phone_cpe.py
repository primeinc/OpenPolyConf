"""add system_secrets table and per-phone acs_cpe_password_enc

Revision ID: 0012
Revises: 0011
Create Date: 2026-06-19
"""
from alembic import op
import sqlalchemy as sa

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "system_secrets",
        sa.Column("key", sa.String(128), primary_key=True),
        sa.Column("value_enc", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.add_column(
        "phones",
        sa.Column(
            "acs_cpe_password_enc",
            sa.String(512),
            nullable=True,
            comment="Fernet-encrypted per-phone TR-069 CPE password (device.tr069.cpe.password)",
        ),
    )


def downgrade() -> None:
    op.drop_column("phones", "acs_cpe_password_enc")
    op.drop_table("system_secrets")
