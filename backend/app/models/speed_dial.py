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


class SpeedDial(Base, TimestampMixin):
    __tablename__ = "speed_dials"

    __table_args__ = (
        UniqueConstraint("phone_id", "position", name="uq_speed_dial_phone_position"),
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
    position: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        comment="1-based or 0-based dial position on the phone",
    )
    label: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    number: Mapped[str] = mapped_column(String(64), nullable=False)

    # ---------------------------------------------------------------------------
    # Relationships
    # ---------------------------------------------------------------------------
    phone: Mapped["Phone"] = relationship(
        "Phone", back_populates="speed_dials", lazy="select"
    )
    tenant: Mapped["Tenant"] = relationship("Tenant", lazy="select")

    def __repr__(self) -> str:  # pragma: no cover
        return (
            f"<SpeedDial id={self.id} phone_id={self.phone_id} "
            f"position={self.position} number={self.number!r}>"
        )
