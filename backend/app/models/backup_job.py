from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional, TYPE_CHECKING

from sqlalchemy import String, Integer, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.tenant import Tenant
    from app.models.user import User


class BackupJob(Base, TimestampMixin):
    __tablename__ = "backup_jobs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default="gen_random_uuid()",
    )
    tenant_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
        comment="NULL means a full-platform backup (GlobalAdmin only)",
    )
    status: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="pending",
        comment="pending | running | completed | failed",
    )
    backup_type: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="full",
        comment="full | tenant | phones",
    )
    destination: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="local",
        comment="local (the only supported destination at this time)",
    )
    archive_path: Mapped[Optional[str]] = mapped_column(
        String(512),
        nullable=True,
        comment="Absolute path on the local filesystem where the archive was written",
    )
    file_size: Mapped[Optional[int]] = mapped_column(
        Integer,
        nullable=True,
        comment="Archive size in bytes",
    )
    started_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    completed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    error_message: Mapped[Optional[str]] = mapped_column(String(1024), nullable=True)
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    # ---------------------------------------------------------------------------
    # Relationships
    # ---------------------------------------------------------------------------
    tenant: Mapped[Optional["Tenant"]] = relationship(
        "Tenant", back_populates="backup_jobs", lazy="select"
    )
    creator: Mapped[Optional["User"]] = relationship(
        "User", foreign_keys=[created_by], lazy="select"
    )

    def __repr__(self) -> str:  # pragma: no cover
        return (
            f"<BackupJob id={self.id} type={self.backup_type!r} "
            f"status={self.status!r} tenant_id={self.tenant_id}>"
        )
