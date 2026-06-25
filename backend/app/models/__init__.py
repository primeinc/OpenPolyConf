"""
Import all models here so Alembic can discover them during autogenerate.
"""

from app.models.tenant import Tenant  # noqa: F401
from app.models.user import User  # noqa: F401
from app.models.phone import Phone  # noqa: F401
from app.models.blf_entry import BLFEntry  # noqa: F401
from app.models.speed_dial import SpeedDial  # noqa: F401
from app.models.template import Template  # noqa: F401
from app.models.firmware_package import FirmwarePackage  # noqa: F401
from app.models.config_revision import ConfigRevision  # noqa: F401
from app.models.audit_log import AuditLog  # noqa: F401
from app.models.backup_job import BackupJob  # noqa: F401
