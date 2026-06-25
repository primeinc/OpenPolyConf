"""
Shared pytest fixtures for all tests.
Uses a real PostgreSQL test database (requires TEST_DATABASE_URL env var,
falls back to SQLite for unit tests).
"""
import asyncio
import os
import uuid
from typing import AsyncGenerator

import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

# Use SQLite for tests unless a real Postgres URL is provided
TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "sqlite+aiosqlite:///:memory:"
)


@pytest.fixture(scope="session")
def event_loop():
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest_asyncio.fixture(scope="session")
async def engine():
    from app.db.base import Base
    import app.models  # noqa: F401

    eng = create_async_engine(
        TEST_DATABASE_URL,
        echo=False,
        connect_args={"check_same_thread": False} if "sqlite" in TEST_DATABASE_URL else {},
    )
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield eng
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await eng.dispose()


@pytest_asyncio.fixture
async def db(engine) -> AsyncGenerator[AsyncSession, None]:
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        yield session
        await session.rollback()


@pytest_asyncio.fixture
async def client(engine) -> AsyncGenerator[AsyncClient, None]:
    from app.main import app
    from app.db.session import get_db

    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async def override_get_db():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c

    app.dependency_overrides.clear()


@pytest_asyncio.fixture
async def test_tenant(db: AsyncSession):
    from app.models.tenant import Tenant
    tenant = Tenant(
        id=uuid.uuid4(),
        slug="test-tenant",
        name="Test Tenant",
        default_sip_server="pbx.test.com",
        default_sip_port=5060,
        default_transport="UDP",
    )
    db.add(tenant)
    await db.flush()
    return tenant


@pytest_asyncio.fixture
async def global_admin(db: AsyncSession):
    from app.models.user import User
    from app.core.security import get_password_hash
    user = User(
        id=uuid.uuid4(),
        email="admin@test.com",
        hashed_password=get_password_hash("testpassword"),
        role="GlobalAdmin",
        tenant_id=None,
        is_active=True,
    )
    db.add(user)
    await db.flush()
    return user


@pytest_asyncio.fixture
async def tenant_admin(db: AsyncSession, test_tenant):
    from app.models.user import User
    from app.core.security import get_password_hash
    user = User(
        id=uuid.uuid4(),
        email="tadmin@test.com",
        hashed_password=get_password_hash("testpassword"),
        role="TenantAdmin",
        tenant_id=test_tenant.id,
        is_active=True,
    )
    db.add(user)
    await db.flush()
    return user


def make_jwt(user) -> str:
    from app.core.security import create_access_token, generate_jti
    return create_access_token({
        "sub": str(user.id),
        "tenant_id": str(user.tenant_id) if user.tenant_id else None,
        "role": user.role,
        "jti": generate_jti(),
    })


@pytest.fixture
def admin_headers(global_admin):
    return {"Authorization": f"Bearer {make_jwt(global_admin)}"}


@pytest.fixture
def tenant_admin_headers(tenant_admin):
    return {"Authorization": f"Bearer {make_jwt(tenant_admin)}"}
