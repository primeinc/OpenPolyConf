from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict


class FirmwarePackageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    version: str
    notes: Optional[str] = None
    storage_path: str
    bootstrap_cfg_exists: bool = False
    sip_ld_exists: bool
    sip_ver_exists: bool
    file_count: int
    zip_size: Optional[int] = None
    is_active: bool
    uploaded_by: Optional[uuid.UUID] = None
    created_at: datetime
    updated_at: datetime


class FirmwarePackageUpdate(BaseModel):
    name: Optional[str] = None
    version: Optional[str] = None
    notes: Optional[str] = None
    is_active: Optional[bool] = None
