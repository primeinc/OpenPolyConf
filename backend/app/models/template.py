from __future__ import annotations

import uuid
from typing import Optional, List, TYPE_CHECKING

from sqlalchemy import String, Boolean, Text, ForeignKey, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.db.types import PortableJSONB, PortableStringArray

if TYPE_CHECKING:
    from app.models.tenant import Tenant
    from app.models.phone import Phone
    from app.models.firmware_package import FirmwarePackage


class Template(Base, TimestampMixin):
    __tablename__ = "templates"

    __table_args__ = (
        UniqueConstraint("tenant_id", "name", name="uq_template_tenant_name"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default="gen_random_uuid()",
    )
    tenant_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
        comment="NULL means this is a global template available to all tenants",
    )
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    model_filter: Mapped[Optional[List[str]]] = mapped_column(
        PortableStringArray,
        nullable=True,
        comment="List of VVX model strings this template applies to. Empty/NULL = all models.",
    )
    parent_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("templates.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
        comment="Self-referential FK for template inheritance",
    )
    firmware_package_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("firmware_packages.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    config_data: Mapped[dict] = mapped_column(
        PortableJSONB,
        nullable=False,
        default=dict,
        comment="Structured phone configuration overrides stored as JSONB",
    )
    is_default: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # ---------------------------------------------------------------------------
    # Relationships
    # ---------------------------------------------------------------------------
    tenant: Mapped[Optional["Tenant"]] = relationship(
        "Tenant", back_populates="templates", lazy="select"
    )
    parent: Mapped[Optional["Template"]] = relationship(
        "Template",
        remote_side="Template.id",
        back_populates="children",
        lazy="select",
    )
    children: Mapped[List["Template"]] = relationship(
        "Template",
        back_populates="parent",
        lazy="select",
    )
    firmware_package: Mapped[Optional["FirmwarePackage"]] = relationship(
        "FirmwarePackage", lazy="select", foreign_keys=[firmware_package_id]
    )
    phones: Mapped[List["Phone"]] = relationship(
        "Phone", back_populates="template", lazy="select"
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Template id={self.id} name={self.name!r} tenant_id={self.tenant_id}>"
