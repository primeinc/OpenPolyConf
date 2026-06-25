"""
Async helpers for reading and writing auto-generated system secrets.

Secrets are stored in the ``system_secrets`` table, Fernet-encrypted with the
same key used for SIP passwords.  Values are never logged.

Known keys
----------
prov_password       HTTP Basic Auth password phones use to fetch provisioning configs.
                    Username is always "polycom".
acs_shared_password Password the phone sends to GenieACS as device.tr069.acs.password.
"""
from __future__ import annotations

import logging
import secrets as _secrets

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.encryption import decrypt_sip_password as _dec, encrypt_sip_password as _enc
from app.models.system_secret import SystemSecret

logger = logging.getLogger(__name__)


async def get_secret(db: AsyncSession, key: str) -> str | None:
    row = await db.get(SystemSecret, key)
    return _dec(row.value_enc) if row else None


async def set_secret(db: AsyncSession, key: str, value: str) -> None:
    row = await db.get(SystemSecret, key)
    if row:
        row.value_enc = _enc(value)
    else:
        db.add(SystemSecret(key=key, value_enc=_enc(value)))
    await db.flush()


async def get_or_create_secret(db: AsyncSession, key: str, length: int = 32) -> str:
    """Return the existing secret or generate and persist a new one."""
    existing = await get_secret(db, key)
    if existing:
        return existing
    value = _secrets.token_urlsafe(length)
    await set_secret(db, key, value)
    logger.info("Generated new system secret: %s", key)
    return value
