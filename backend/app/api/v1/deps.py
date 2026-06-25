"""
FastAPI dependencies: authentication, authorization, tenant isolation, pagination.
"""
from typing import Optional, Annotated
from uuid import UUID

from fastapi import Depends, HTTPException, status, Request
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rbac import Role, PERMISSIONS
from app.core.security import decode_token
from app.db.session import get_db
from app.models.user import User
from app.models.tenant import Tenant

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")


async def get_current_user(
    token: Annotated[str, Depends(oauth2_scheme)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> User:
    payload = decode_token(token)
    result = await db.execute(select(User).where(User.id == UUID(payload.sub)))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
DB = Annotated[AsyncSession, Depends(get_db)]


def require_role(*roles: Role):
    """Dependency factory: require current user to have one of the given roles."""
    async def _check(current_user: CurrentUser):
        if current_user.role not in [r.value for r in roles]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient permissions. Required: {[r.value for r in roles]}",
            )
        return current_user
    return _check


def require_permission(permission: str):
    """Dependency factory: check current user's role against PERMISSIONS dict."""
    async def _check(current_user: CurrentUser):
        allowed_roles = PERMISSIONS.get(permission, set())
        if current_user.role not in {r.value for r in allowed_roles}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied: {permission}",
            )
        return current_user
    return _check


async def get_tenant_or_404(
    tenant_id: UUID,
    db: DB,
    current_user: CurrentUser,
) -> Tenant:
    """
    Load a tenant by ID.
    GlobalAdmin can access any tenant.
    Other roles can only access their own tenant.
    """
    if current_user.role != Role.GLOBAL_ADMIN.value:
        if current_user.tenant_id != tenant_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access to this tenant is not allowed")

    result = await db.execute(select(Tenant).where(Tenant.id == tenant_id))
    tenant = result.scalar_one_or_none()
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
    return tenant


def get_pagination(page: int = 1, page_size: int = 50):
    """Return pagination params with bounds checking."""
    page = max(1, page)
    page_size = max(1, min(200, page_size))
    return {"page": page, "page_size": page_size, "offset": (page - 1) * page_size}


def get_client_ip(request: Request) -> str:
    """Extract real client IP, accounting for X-Forwarded-For from NGINX."""
    forwarded_for = request.headers.get("X-Forwarded-For")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()
    return request.client.host if request.client else "unknown"
