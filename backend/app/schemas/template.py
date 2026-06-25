from typing import Optional
from uuid import UUID
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class TemplateCreate(BaseModel):
    name: str
    description: Optional[str] = None
    model_filter: list[str] = []
    parent_id: Optional[UUID] = None
    firmware_package_id: Optional[UUID] = None
    config_data: dict = {}
    is_default: bool = False


class TemplateUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    model_filter: Optional[list[str]] = None
    parent_id: Optional[UUID] = None
    firmware_package_id: Optional[UUID] = None
    config_data: Optional[dict] = None
    is_default: Optional[bool] = None


class TemplateRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    tenant_id: Optional[UUID]
    name: str
    description: Optional[str]
    model_filter: list[str]
    parent_id: Optional[UUID]
    firmware_package_id: Optional[UUID]
    config_data: dict
    is_default: bool
    created_at: datetime
    updated_at: datetime
