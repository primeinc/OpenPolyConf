from typing import Optional, Literal
from uuid import UUID
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class BackupCreate(BaseModel):
    backup_type: Literal["full", "tenant", "phones"] = "full"
    tenant_id: Optional[UUID] = None


class BackupJobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    tenant_id: Optional[UUID]
    status: str
    backup_type: str
    destination: str
    archive_path: Optional[str]
    file_size: Optional[int]
    started_at: Optional[datetime]
    completed_at: Optional[datetime]
    error_message: Optional[str]
    created_by: Optional[UUID]
    created_at: datetime
    updated_at: datetime


class RestoreRequest(BaseModel):
    archive_path: str
