from __future__ import annotations

from sqlalchemy import String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin


class SystemSecret(Base, TimestampMixin):
    """Key/value store for auto-generated system secrets (Fernet-encrypted values)."""

    __tablename__ = "system_secrets"

    key: Mapped[str] = mapped_column(String(128), primary_key=True)
    value_enc: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        comment="Fernet-encrypted secret value — use secret_store helpers to read/write",
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<SystemSecret key={self.key!r}>"
