from __future__ import annotations

import uuid
from typing import Optional, TYPE_CHECKING

from sqlalchemy import String, Integer, ForeignKey, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.phone import Phone
    from app.models.tenant import Tenant


class BLFEntry(Base, TimestampMixin):
    __tablename__ = "blf_entries"

    __table_args__ = (
        UniqueConstraint("phone_id", "slot_index", name="uq_blf_phone_slot"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default="gen_random_uuid()",
    )
    phone_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("phones.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    slot_index: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        comment="0-based BLF key position on the phone",
    )
    label: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    blf_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="normal",
        server_default="normal",
        comment="normal | automata — controls attendant.resourceList.x.type",
    )
    target_uri: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        comment='e.g. "1001" or "sip:1001@domain.com"',
    )
    type: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="BLF",
        comment="BLF | SPEED_DIAL | PARK | PRESENCE | LINE",
    )

    # ---------------------------------------------------------------------------
    # Relationships
    # ---------------------------------------------------------------------------
    phone: Mapped["Phone"] = relationship(
        "Phone", back_populates="blf_entries", lazy="select"
    )
    tenant: Mapped["Tenant"] = relationship("Tenant", lazy="select")

    def __repr__(self) -> str:  # pragma: no cover
        return (
            f"<BLFEntry id={self.id} phone_id={self.phone_id} "
            f"slot={self.slot_index} uri={self.target_uri!r}>"
        )
