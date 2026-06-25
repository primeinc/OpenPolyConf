import re
from typing import Optional
from uuid import UUID
from datetime import datetime
from pydantic import BaseModel, ConfigDict, field_validator


def normalize_mac(v: str) -> str:
    cleaned = re.sub(r"[:\-\.]", "", v).upper()
    if not re.fullmatch(r"[0-9A-F]{12}", cleaned):
        raise ValueError(f"Invalid MAC address: {v!r}")
    return cleaned


class PhoneCreate(BaseModel):
    mac_address: str
    model: str
    tenant_id: Optional[UUID] = None  # required for GlobalAdmin, ignored for scoped roles
    display_name: Optional[str] = None
    extension: Optional[str] = None
    sip_user: str
    sip_password: str  # plaintext — encrypted before storage
    sip_domain: str
    sip_proxy: Optional[str] = None
    sip_registrar: Optional[str] = None
    sip_port: int = 5060
    sip_transport: str = "UDP"
    timezone: str = "America/New_York"
    template_id: Optional[UUID] = None
    firmware_package_id: Optional[UUID] = None
    vlan_id: Optional[int] = None
    qos_dscp: int = 46
    notes: Optional[str] = None
    serial_number: Optional[str] = None
    acs_device_id: Optional[str] = None
    status: Optional[str] = None
    config_overrides: Optional[dict] = None

    @field_validator("mac_address")
    @classmethod
    def validate_mac(cls, v: str) -> str:
        return normalize_mac(v)

    @field_validator("model")
    @classmethod
    def validate_model(cls, v: str) -> str:
        allowed = {"VVX250", "VVX350", "VVX410", "VVX450", "VVX501", "VVX601"}
        if v not in allowed:
            raise ValueError(f"Model must be one of {allowed}")
        return v

    @field_validator("sip_transport")
    @classmethod
    def validate_transport(cls, v: str) -> str:
        allowed = {"UDP", "TCP", "TLS"}
        if v.upper() not in allowed:
            raise ValueError(f"Transport must be one of {allowed}")
        return v.upper()


class PhoneUpdate(BaseModel):
    tenant_id: Optional[UUID] = None  # GlobalAdmin only — reassign tenant
    display_name: Optional[str] = None
    extension: Optional[str] = None
    sip_user: Optional[str] = None
    sip_password: Optional[str] = None  # plaintext
    sip_domain: Optional[str] = None
    sip_proxy: Optional[str] = None
    sip_registrar: Optional[str] = None
    sip_port: Optional[int] = None
    sip_transport: Optional[str] = None
    timezone: Optional[str] = None
    template_id: Optional[UUID] = None
    firmware_package_id: Optional[UUID] = None
    vlan_id: Optional[int] = None
    qos_dscp: Optional[int] = None
    notes: Optional[str] = None
    serial_number: Optional[str] = None
    status: Optional[str] = None
    acs_device_id: Optional[str] = None
    is_active: Optional[bool] = None
    config_overrides: Optional[dict] = None


class PhoneRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    tenant_id: UUID
    mac_address: str
    serial_number: Optional[str]
    model: str
    extension: Optional[str]
    display_name: Optional[str]
    sip_user: str
    sip_domain: str
    sip_proxy: Optional[str]
    sip_registrar: Optional[str]
    sip_port: int
    sip_transport: str
    timezone: str
    template_id: Optional[UUID]
    firmware_package_id: Optional[UUID]
    vlan_id: Optional[int]
    qos_dscp: int
    last_provision_at: Optional[datetime]
    provision_count: int
    acs_device_id: Optional[str]
    status: str
    notes: Optional[str]
    config_overrides: Optional[dict] = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class PhoneListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    tenant_id: UUID
    tenant_name: Optional[str] = None
    mac_address: str
    model: str
    extension: Optional[str]
    display_name: Optional[str]
    sip_domain: str
    sip_user: str
    acs_device_id: Optional[str]
    status: str
    firmware_package_id: Optional[UUID] = None
    last_provision_at: Optional[datetime]
    created_at: datetime


class BulkImportRow(BaseModel):
    mac_address: str
    model: str
    display_name: Optional[str] = None
    extension: Optional[str] = None
    sip_user: str
    sip_password: str
    sip_domain: str
    sip_port: int = 5060
    sip_transport: str = "UDP"
    blf_1: Optional[str] = None
    blf_2: Optional[str] = None
    blf_3: Optional[str] = None
    blf_4: Optional[str] = None
    blf_5: Optional[str] = None
    blf_6: Optional[str] = None
    blf_7: Optional[str] = None
    blf_8: Optional[str] = None
    blf_9: Optional[str] = None
    blf_10: Optional[str] = None

    @field_validator("mac_address")
    @classmethod
    def validate_mac(cls, v: str) -> str:
        return normalize_mac(v)


class BulkImportRowError(BaseModel):
    row: int
    mac_address: Optional[str]
    errors: list[str]


class BulkImportResult(BaseModel):
    total_rows: int
    valid_rows: int
    invalid_rows: int
    errors: list[BulkImportRowError]
    imported_count: int
    dry_run: bool
