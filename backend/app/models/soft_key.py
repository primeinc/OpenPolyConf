from __future__ import annotations

import uuid
from typing import TYPE_CHECKING

from sqlalchemy import String, Integer, Boolean, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.phone import Phone


class SoftKey(Base, TimestampMixin):
    __tablename__ = "soft_keys"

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
    phone_state: Mapped[str] = mapped_column(
        String(16), nullable=False, default="onhook",
        comment="onhook | offhook | incall",
    )
    slot_index: Mapped[int] = mapped_column(Integer, nullable=False)
    label: Mapped[str] = mapped_column(String(64), nullable=False)
    action: Mapped[str] = mapped_column(
        String(1024),
        nullable=False,
        default="",
        server_default="",
    )
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    phone: Mapped["Phone"] = relationship("Phone", back_populates="soft_keys")
