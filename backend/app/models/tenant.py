from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional, List, TYPE_CHECKING

from sqlalchemy import String, Boolean, Integer, DateTime, Text, ForeignKey, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.db.types import PortableJSONB

if TYPE_CHECKING:
    from app.models.user import User
    from app.models.phone import Phone
    from app.models.template import Template
    from app.models.firmware_package import FirmwarePackage
    from app.models.audit_log import AuditLog
    from app.models.backup_job import BackupJob


class Tenant(Base, TimestampMixin):
    __tablename__ = "tenants"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default="gen_random_uuid()",
    )
    slug: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        nullable=False,
        index=True,
        comment="URL-safe identifier, max 64 chars, must be unique across the platform",
    )
    name: Mapped[str] = mapped_column(String(256), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    logo_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)

    # SIP defaults applied to phones in this tenant
    default_sip_server: Mapped[Optional[str]] = mapped_column(String(256), nullable=True)
    default_sip_port: Mapped[int] = mapped_column(Integer, nullable=False, default=5060)
    default_transport: Mapped[str] = mapped_column(
        String(8), nullable=False, default="UDP"
    )

    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    # Firmware package assigned to all phones in this tenant.
    # use_alter breaks the tenants -> firmware_packages -> users -> tenants
    # FK cycle so metadata create_all/drop_all can sort the tables; the name
    # matches the PostgreSQL auto-generated constraint from migration 0004.
    firmware_package_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey(
            "firmware_packages.id",
            ondelete="SET NULL",
            use_alter=True,
            name="tenants_firmware_package_id_fkey",
        ),
        nullable=True,
        index=True,
    )

    # Arbitrary per-tenant configuration stored as JSONB
    settings: Mapped[dict] = mapped_column(PortableJSONB, nullable=False, default=dict)

    # ---------------------------------------------------------------------------
    # Relationships
    # ---------------------------------------------------------------------------
    users: Mapped[List["User"]] = relationship(
        "User", back_populates="tenant", lazy="select"
    )
    phones: Mapped[List["Phone"]] = relationship(
        "Phone", back_populates="tenant", lazy="select"
    )
    templates: Mapped[List["Template"]] = relationship(
        "Template", back_populates="tenant", lazy="select"
    )
    firmware_package: Mapped[Optional["FirmwarePackage"]] = relationship(
        "FirmwarePackage", back_populates="tenants", lazy="select"
    )
    audit_logs: Mapped[List["AuditLog"]] = relationship(
        "AuditLog", back_populates="tenant", lazy="select"
    )
    backup_jobs: Mapped[List["BackupJob"]] = relationship(
        "BackupJob", back_populates="tenant", lazy="select"
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Tenant id={self.id} slug={self.slug!r}>"
