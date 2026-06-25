from __future__ import annotations

import uuid
from typing import Optional, TYPE_CHECKING

from sqlalchemy import String, Boolean, Integer, Text, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.user import User
    from app.models.tenant import Tenant


class FirmwarePackage(Base, TimestampMixin):
    __tablename__ = "firmware_packages"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default="gen_random_uuid()",
    )
    name: Mapped[str] = mapped_column(String(256), nullable=False)
    version: Mapped[str] = mapped_column(String(64), nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    storage_path: Mapped[str] = mapped_column(
        String(512),
        nullable=False,
        comment="Relative path under /app/data/firmware/ where package files are extracted",
    )
    firmware_filename: Mapped[Optional[str]] = mapped_column(
        String(256),
        nullable=True,
        comment="Main .ld firmware image filename auto-detected from package (e.g. sip_590.ld)",
    )
    bootstrap_cfg_exists: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    sip_ld_exists: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    sip_ver_exists: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    file_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    zip_size: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    uploaded_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    uploader: Mapped[Optional["User"]] = relationship(
        "User", foreign_keys=[uploaded_by], lazy="select"
    )
    tenants: Mapped[list["Tenant"]] = relationship(
        "Tenant", back_populates="firmware_package", lazy="select"
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<FirmwarePackage id={self.id} version={self.version!r}>"
