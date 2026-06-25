from typing import Optional
from uuid import UUID
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class BLFEntryCreate(BaseModel):
    slot_index: int
    label: Optional[str] = None
    target_uri: str
    type: str = "BLF"
    blf_type: str = "normal"


class BLFEntryUpdate(BaseModel):
    slot_index: Optional[int] = None
    label: Optional[str] = None
    target_uri: Optional[str] = None
    type: Optional[str] = None
    blf_type: Optional[str] = None


class BLFEntryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    phone_id: UUID
    tenant_id: UUID
    slot_index: int
    label: Optional[str]
    target_uri: str
    type: str
    blf_type: str
    created_at: datetime
    updated_at: datetime


class BLFBulkUpdate(BaseModel):
    entries: list[BLFEntryCreate]
