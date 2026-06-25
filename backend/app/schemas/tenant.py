import re
from typing import Optional
from uuid import UUID
from datetime import datetime
from pydantic import BaseModel, ConfigDict, field_validator


class TenantCreate(BaseModel):
    slug: str
    name: str
    description: Optional[str] = None
    logo_url: Optional[str] = None
    default_sip_server: Optional[str] = None
    default_sip_port: int = 5060
    default_transport: str = "UDP"
    settings: dict = {}

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, v: str) -> str:
        v = v.lower().strip()
        if not re.fullmatch(r"[a-z0-9][a-z0-9\-]{1,62}[a-z0-9]", v):
            raise ValueError("Slug must be 3-64 chars, lowercase alphanumeric and hyphens, not start/end with hyphen")
        return v

    @field_validator("default_transport")
    @classmethod
    def validate_transport(cls, v: str) -> str:
        allowed = {"UDP", "TCP", "TLS"}
        if v.upper() not in allowed:
            raise ValueError(f"Transport must be one of {allowed}")
        return v.upper()


class TenantUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    logo_url: Optional[str] = None
    default_sip_server: Optional[str] = None
    default_sip_port: Optional[int] = None
    default_transport: Optional[str] = None
    is_active: Optional[bool] = None
    settings: Optional[dict] = None
    firmware_package_id: Optional[UUID] = None


class TenantRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    slug: str
    name: str
    description: Optional[str]
    logo_url: Optional[str]
    default_sip_server: Optional[str]
    default_sip_port: int
    default_transport: str
    is_active: bool
    firmware_package_id: Optional[UUID] = None
    settings: dict
    phone_count: Optional[int] = None
    created_at: datetime
    updated_at: datetime
