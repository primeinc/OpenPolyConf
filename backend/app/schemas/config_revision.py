from typing import Optional
from uuid import UUID
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class ConfigRevisionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    phone_id: UUID
    tenant_id: UUID
    revision_number: int
    xml_content: str
    config_snapshot: Optional[dict]
    xml_sha256: Optional[str]
    created_by: Optional[UUID]
    created_at: datetime
    change_summary: Optional[str]


class ConfigRevisionListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    phone_id: UUID
    revision_number: int
    xml_sha256: Optional[str]
    created_by: Optional[UUID]
    created_at: datetime
    change_summary: Optional[str]


class DiffRequest(BaseModel):
    revision_a: int
    revision_b: int


class DiffResponse(BaseModel):
    revision_a: int
    revision_b: int
    diff_text: str
    added_lines: int
    removed_lines: int


class RollbackRequest(BaseModel):
    change_summary: Optional[str] = None
