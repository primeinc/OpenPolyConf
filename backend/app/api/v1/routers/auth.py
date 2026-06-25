import hashlib
from datetime import datetime, timezone, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_db, get_current_user, get_client_ip, CurrentUser, DB
from app.core.config import get_settings
from app.core.security import (
    create_access_token, create_refresh_token, decode_token,
    verify_password, get_password_hash, generate_jti
)
from app.models.user import User
from app.models.refresh_token import RefreshToken
from app.schemas.user import UserLogin, TokenResponse, RefreshRequest, UserRead
from app.services.audit import write_audit_log

router = APIRouter(tags=["auth"])
settings = get_settings()


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@router.post("/login", response_model=TokenResponse)
async def login(
    credentials: UserLogin,
    request: Request,
    db: DB,
):
    result = await db.execute(select(User).where(User.email == credentials.email))
    user = result.scalar_one_or_none()

    if not user or not verify_password(credentials.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account is disabled")

    access_token = create_access_token({
        "sub": str(user.id),
        "tenant_id": str(user.tenant_id) if user.tenant_id else None,
        "role": user.role,
        "jti": generate_jti(),
    })
    refresh_token_str = create_refresh_token({
        "sub": str(user.id),
        "jti": generate_jti(),
    })

    # Store refresh token hash
    refresh_record = RefreshToken(
        user_id=user.id,
        token_hash=_hash_token(refresh_token_str),
        expires_at=datetime.now(tz=timezone.utc) + timedelta(days=settings.refresh_token_expire_days),
    )
    db.add(refresh_record)

    # Update last login
    user.last_login_at = datetime.now(tz=timezone.utc)

    await write_audit_log(
        db=db,
        action="user.login",
        tenant_id=user.tenant_id,
        user_id=user.id,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )

    return TokenResponse(access_token=access_token, refresh_token=refresh_token_str)


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(
    body: RefreshRequest,
    db: DB,
):
    try:
        payload = decode_token(body.refresh_token)
    except HTTPException:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    token_hash = _hash_token(body.refresh_token)
    result = await db.execute(
        select(RefreshToken)
        .where(RefreshToken.token_hash == token_hash)
        .where(RefreshToken.revoked == False)  # noqa: E712
    )
    record = result.scalar_one_or_none()

    if not record or record.expires_at.replace(tzinfo=timezone.utc) < datetime.now(tz=timezone.utc):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired or not found")

    # Revoke old token
    record.revoked = True

    # Load user
    result = await db.execute(select(User).where(User.id == record.user_id))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    # Issue new pair
    new_access = create_access_token({
        "sub": str(user.id),
        "tenant_id": str(user.tenant_id) if user.tenant_id else None,
        "role": user.role,
        "jti": generate_jti(),
    })
    new_refresh = create_refresh_token({"sub": str(user.id), "jti": generate_jti()})

    new_record = RefreshToken(
        user_id=user.id,
        token_hash=_hash_token(new_refresh),
        expires_at=datetime.now(tz=timezone.utc) + timedelta(days=settings.refresh_token_expire_days),
    )
    db.add(new_record)

    return TokenResponse(access_token=new_access, refresh_token=new_refresh)


@router.post("/logout")
async def logout(
    body: RefreshRequest,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    token_hash = _hash_token(body.refresh_token)
    result = await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    record = result.scalar_one_or_none()
    if record:
        record.revoked = True

    await write_audit_log(
        db=db,
        action="user.logout",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        ip_address=get_client_ip(request),
    )

    return {"message": "Logged out successfully"}


@router.get("/me", response_model=UserRead)
async def get_me(current_user: CurrentUser):
    return current_user
