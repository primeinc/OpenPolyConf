from typing import Optional
from pydantic import BaseModel


class ProvisioningURLInfo(BaseModel):
    tenant_slug: str
    mac_address: str
    config_url: str
    master_url: str


class XMLPreviewResponse(BaseModel):
    xml_content: str
    revision_number: Optional[int] = None


class ACSCredentials(BaseModel):
    acs_url: str
    cwmp_url: str
    username: str
    password: str
    qr_data: str
