"""
Database seed / bootstrap script.

Run directly for first-boot initialisation::

    python -m app.db.init_db

Or invoke ``init_db()`` from the FastAPI lifespan handler.

Safe to call on every startup — all operations are no-ops when the data
already exists.
"""
from __future__ import annotations

import asyncio

from sqlalchemy import select

from app.core.config import get_settings
from app.core.rbac import Role
from app.core.security import get_password_hash
from app.db.session import AsyncSessionLocal
from app.models.user import User
from app.services.secret_store import get_or_create_secret

# Import all models so SQLAlchemy's mapper can configure relationships
import app.models.tenant  # noqa: F401
import app.models.phone  # noqa: F401
import app.models.template  # noqa: F401
import app.models.firmware_package  # noqa: F401
import app.models.blf_entry  # noqa: F401
import app.models.speed_dial  # noqa: F401
import app.models.config_revision  # noqa: F401
import app.models.soft_key  # noqa: F401
import app.models.system_secret  # noqa: F401

settings = get_settings()


async def _bootstrap_admin(db) -> None:
    result = await db.execute(select(User))
    if result.scalars().first() is None:
        admin = User(
            email=settings.initial_admin_email,
            hashed_password=get_password_hash(settings.initial_admin_password),
            role=Role.GLOBAL_ADMIN,
            tenant_id=None,
            is_active=True,
        )
        db.add(admin)
        await db.flush()
        print(f"Created GlobalAdmin: {settings.initial_admin_email}")
    else:
        print("Admin user already exists — skipping.")


async def _bootstrap_secrets(db) -> None:
    """Generate system secrets if they don't exist yet. No-op on subsequent runs."""
    from app.services.secret_store import get_secret
    existed_prov = await get_secret(db, "prov_password") is not None
    existed_acs = await get_secret(db, "acs_shared_password") is not None
    await get_or_create_secret(db, "prov_password")
    await get_or_create_secret(db, "acs_shared_password")
    print(f"System secret 'prov_password': {'already exists' if existed_prov else 'generated'}")
    print(f"System secret 'acs_shared_password': {'already exists' if existed_acs else 'generated'}")


async def init_db() -> None:
    async with AsyncSessionLocal() as db:
        await _bootstrap_admin(db)
        await _bootstrap_secrets(db)
        await db.commit()
    print("Database initialisation complete.")


if __name__ == "__main__":
    asyncio.run(init_db())
