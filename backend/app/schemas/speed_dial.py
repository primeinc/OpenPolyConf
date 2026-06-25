from typing import Optional
from uuid import UUID
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class SpeedDialCreate(BaseModel):
    position: int
    label: Optional[str] = None
    number: str


class SpeedDialUpdate(BaseModel):
    position: Optional[int] = None
    label: Optional[str] = None
    number: Optional[str] = None


class SpeedDialRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    phone_id: UUID
    tenant_id: UUID
    position: int
    label: Optional[str]
    number: str
    created_at: datetime
    updated_at: datetime


class SpeedDialBulkUpdate(BaseModel):
    entries: list[SpeedDialCreate]
