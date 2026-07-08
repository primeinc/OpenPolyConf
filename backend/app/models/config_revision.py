from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional, TYPE_CHECKING

from sqlalchemy import (
    String,
    Integer,
    DateTime,
    Text,
    ForeignKey,
    UniqueConstraint,
    Index,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.db.types import PortableJSONB

if TYPE_CHECKING:
    from app.models.phone import Phone
    from app.models.tenant import Tenant
    from app.models.user import User


class ConfigRevision(Base):
    """
    Append-only configuration revision for a phone.

    Deliberately omits updated_at — rows are never mutated after creation.
    """

    __tablename__ = "config_revisions"

    __table_args__ = (
        UniqueConstraint(
            "phone_id", "revision_number", name="uq_config_revision_phone_rev"
        ),
        Index(
            "ix_config_revisions_phone_revision_desc",
            "phone_id",
            "revision_number",
            postgresql_ops={"revision_number": "DESC"},
        ),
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
    revision_number: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        comment="Monotonically increasing per phone, managed by the application layer",
    )
    xml_content: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        comment="Full rendered XML configuration sent to the phone",
    )
    config_snapshot: Mapped[Optional[dict]] = mapped_column(
        PortableJSONB,
        nullable=True,
        comment="Optional JSON snapshot of the source config data at provision time",
    )
    xml_sha256: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    change_summary: Mapped[Optional[str]] = mapped_column(
        String(512),
        nullable=True,
        comment="Human-readable description of what changed in this revision",
    )

    # ---------------------------------------------------------------------------
    # Relationships
    # ---------------------------------------------------------------------------
    phone: Mapped["Phone"] = relationship(
        "Phone", back_populates="config_revisions", lazy="select"
    )
    tenant: Mapped["Tenant"] = relationship("Tenant", lazy="select")
    author: Mapped[Optional["User"]] = relationship(
        "User", foreign_keys=[created_by], lazy="select"
    )

    def __repr__(self) -> str:  # pragma: no cover
        return (
            f"<ConfigRevision id={self.id} phone_id={self.phone_id} "
            f"rev={self.revision_number}>"
        )
