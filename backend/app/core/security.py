from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt as _bcrypt
from fastapi import HTTPException, status
from jose import JWTError, jwt

from app.core.config import get_settings

settings = get_settings()

ALGORITHM = "HS256"


@dataclass
class TokenPayload:
    sub: str
    tenant_id: Optional[str]
    role: str
    jti: str


def generate_jti() -> str:
    """Generate a unique JWT ID (used for token revocation checks)."""
    return secrets.token_hex(16)


def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    """
    Create a signed JWT access token.

    :param data: Payload dict. Must include 'sub'.
    :param expires_delta: Custom expiry. Defaults to settings.access_token_expire_minutes.
    :return: Encoded JWT string.
    """
    to_encode = data.copy()
    now = datetime.now(tz=timezone.utc)
    expire = now + (
        expires_delta
        if expires_delta is not None
        else timedelta(minutes=settings.access_token_expire_minutes)
    )
    to_encode.update(
        {
            "exp": expire,
            "iat": now,
            "type": "access",
            "jti": to_encode.get("jti", generate_jti()),
        }
    )
    return jwt.encode(to_encode, settings.secret_key, algorithm=ALGORITHM)


def create_refresh_token(data: dict) -> str:
    """
    Create a signed JWT refresh token with a longer expiry.

    :param data: Payload dict. Must include 'sub'.
    :return: Encoded JWT string.
    """
    to_encode = data.copy()
    now = datetime.now(tz=timezone.utc)
    expire = now + timedelta(days=settings.refresh_token_expire_days)
    to_encode.update(
        {
            "exp": expire,
            "iat": now,
            "type": "refresh",
            "jti": to_encode.get("jti", generate_jti()),
        }
    )
    return jwt.encode(to_encode, settings.secret_key, algorithm=ALGORITHM)


def decode_token(token: str) -> TokenPayload:
    """
    Decode and validate a JWT token.

    :param token: Raw JWT string.
    :return: TokenPayload dataclass.
    :raises HTTPException 401: If the token is invalid, expired, or missing required claims.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
    except JWTError:
        raise credentials_exception

    sub: Optional[str] = payload.get("sub")
    role: Optional[str] = payload.get("role")
    jti: Optional[str] = payload.get("jti")

    if sub is None or role is None or jti is None:
        raise credentials_exception

    return TokenPayload(
        sub=sub,
        tenant_id=payload.get("tenant_id"),
        role=role,
        jti=jti,
    )


def verify_password(plain: str, hashed: str) -> bool:
    """Verify a plaintext password against a bcrypt hash."""
    return _bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))


def get_password_hash(password: str) -> str:
    """Hash a plaintext password with bcrypt."""
    return _bcrypt.hashpw(password.encode("utf-8"), _bcrypt.gensalt()).decode("utf-8")
