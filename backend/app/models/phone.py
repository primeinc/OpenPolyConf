from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional, List, TYPE_CHECKING

from sqlalchemy import (
    String,
    Boolean,
    Integer,
    DateTime,
    Text,
    ForeignKey,
    Index,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.db.types import PortableJSONB

if TYPE_CHECKING:
    from app.models.tenant import Tenant
    from app.models.template import Template
    from app.models.firmware_package import FirmwarePackage
    from app.models.blf_entry import BLFEntry
    from app.models.speed_dial import SpeedDial
    from app.models.config_revision import ConfigRevision
    from app.models.soft_key import SoftKey


class Phone(Base, TimestampMixin):
    __tablename__ = "phones"

    __table_args__ = (
        Index("ix_phones_tenant_id", "tenant_id"),
        Index("ix_phones_mac_address", "mac_address"),
        Index("ix_phones_tenant_sip_domain", "tenant_id", "sip_domain"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default="gen_random_uuid()",
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
    )

    # ---------------------------------------------------------------------------
    # Device identity
    # ---------------------------------------------------------------------------
    mac_address: Mapped[str] = mapped_column(
        String(12),
        unique=True,
        nullable=False,
        comment="Normalised MAC: 12 uppercase hex chars, no separators. E.g. '0004F2AB1234'",
    )
    serial_number: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    model: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        comment="VVX250 | VVX350 | VVX410 | VVX450 | VVX501 | VVX601",
    )

    # ---------------------------------------------------------------------------
    # Display / directory identity
    # ---------------------------------------------------------------------------
    extension: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    display_name: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)

    # ---------------------------------------------------------------------------
    # SIP credentials & routing
    # ---------------------------------------------------------------------------
    sip_user: Mapped[str] = mapped_column(String(128), nullable=False)
    sip_password_enc: Mapped[str] = mapped_column(
        String(512),
        nullable=False,
        comment="Fernet-encrypted SIP password",
    )
    sip_domain: Mapped[str] = mapped_column(String(253), nullable=False)
    sip_proxy: Mapped[Optional[str]] = mapped_column(String(253), nullable=True)
    sip_registrar: Mapped[Optional[str]] = mapped_column(String(253), nullable=True)
    sip_port: Mapped[int] = mapped_column(Integer, nullable=False, default=5060)
    sip_transport: Mapped[str] = mapped_column(String(8), nullable=False, default="UDP")

    # ---------------------------------------------------------------------------
    # Device settings
    # ---------------------------------------------------------------------------
    timezone: Mapped[str] = mapped_column(
        String(64), nullable=False, default="America/New_York"
    )
    template_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("templates.id", ondelete="SET NULL"),
        nullable=True,
    )
    firmware_package_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("firmware_packages.id", ondelete="SET NULL"),
        nullable=True,
    )
    vlan_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    qos_dscp: Mapped[int] = mapped_column(Integer, nullable=False, default=46)

    # ---------------------------------------------------------------------------
    # Provisioning state
    # ---------------------------------------------------------------------------
    last_provision_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    provision_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    acs_device_id: Mapped[Optional[str]] = mapped_column(
        String(256),
        nullable=True,
        comment="GenieACS device ID string",
    )
    acs_cpe_password_enc: Mapped[Optional[str]] = mapped_column(
        String(512),
        nullable=True,
        comment="Fernet-encrypted per-phone TR-069 CPE password (device.tr069.cpe.password)",
    )
    status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="Discovered",
        comment="Discovered | Staged | Assigned | Provisioned | Deployed | Retired",
    )
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    config_overrides: Mapped[Optional[dict]] = mapped_column(
        PortableJSONB, nullable=True, default=None,
        comment="Per-phone config key overrides — merged over template config at provision time"
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    # ---------------------------------------------------------------------------
    # Relationships
    # ---------------------------------------------------------------------------
    tenant: Mapped["Tenant"] = relationship(
        "Tenant", back_populates="phones", lazy="select"
    )
    template: Mapped[Optional["Template"]] = relationship(
        "Template", back_populates="phones", lazy="select"
    )
    firmware_package: Mapped[Optional["FirmwarePackage"]] = relationship(
        "FirmwarePackage", foreign_keys=[firmware_package_id], lazy="select"
    )
    blf_entries: Mapped[List["BLFEntry"]] = relationship(
        "BLFEntry",
        back_populates="phone",
        cascade="all, delete-orphan",
        lazy="select",
    )
    speed_dials: Mapped[List["SpeedDial"]] = relationship(
        "SpeedDial",
        back_populates="phone",
        cascade="all, delete-orphan",
        lazy="select",
    )
    config_revisions: Mapped[List["ConfigRevision"]] = relationship(
        "ConfigRevision",
        back_populates="phone",
        cascade="all, delete-orphan",
        lazy="select",
        order_by="ConfigRevision.revision_number.desc()",
    )
    soft_keys: Mapped[List["SoftKey"]] = relationship(
        "SoftKey",
        back_populates="phone",
        cascade="all, delete-orphan",
        lazy="select",
        order_by="SoftKey.slot_index",
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Phone id={self.id} mac={self.mac_address!r} model={self.model!r}>"
