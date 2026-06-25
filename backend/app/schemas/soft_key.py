from typing import Optional
from uuid import UUID
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class SoftKeyCreate(BaseModel):
    phone_state: str = "onhook"
    slot_index: int
    label: str
    action: str = ""
    enabled: bool = True


class SoftKeyUpdate(BaseModel):
    slot_index: Optional[int] = None
    label: Optional[str] = None
    action: Optional[str] = None
    enabled: Optional[bool] = None


class SoftKeyRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    phone_id: UUID
    phone_state: str
    slot_index: int
    label: str
    action: str
    enabled: bool
    created_at: datetime
    updated_at: datetime


class SoftKeyBulkUpdate(BaseModel):
    soft_keys: list[SoftKeyCreate]
