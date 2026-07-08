"""
Import all models here so Alembic autogenerate and SQLAlchemy's mapper
configuration can discover every table — a model missing from this list
breaks relationship resolution (e.g. Phone.soft_keys) at first use.
"""

from app.models.tenant import Tenant
from app.models.user import User
from app.models.phone import Phone
from app.models.blf_entry import BLFEntry
from app.models.speed_dial import SpeedDial
from app.models.template import Template
from app.models.firmware_package import FirmwarePackage
from app.models.config_revision import ConfigRevision
from app.models.audit_log import AuditLog
from app.models.backup_job import BackupJob
from app.models.soft_key import SoftKey
from app.models.system_secret import SystemSecret
from app.models.refresh_token import RefreshToken

__all__ = [
    "Tenant",
    "User",
    "Phone",
    "BLFEntry",
    "SpeedDial",
    "Template",
    "FirmwarePackage",
    "ConfigRevision",
    "AuditLog",
    "BackupJob",
    "SoftKey",
    "SystemSecret",
    "RefreshToken",
]
