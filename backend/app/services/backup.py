"""
Backup and restore service.
Creates gzipped tar archives of all tenant data, templates, and config revisions.
Stores to local ./data/backups/ directory.
"""
from __future__ import annotations
import gzip
import json
import logging
import os
import tarfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.backup_job import BackupJob
from app.models.tenant import Tenant
from app.models.phone import Phone
from app.models.blf_entry import BLFEntry
from app.models.speed_dial import SpeedDial
from app.models.template import Template
from app.models.config_revision import ConfigRevision
from app.services.audit import write_audit_log

logger = logging.getLogger(__name__)


async def run_backup(
    db: AsyncSession,
    job: BackupJob,
) -> None:
    """
    Execute a backup job. Updates job status in-place.
    Exports JSON data + config revisions to a gzipped tar archive.
    """
    settings = get_settings()
    backup_dir = Path(settings.backup_dir)
    backup_dir.mkdir(parents=True, exist_ok=True)

    timestamp = datetime.now(tz=timezone.utc).strftime("%Y%m%d_%H%M%S")
    archive_name = f"openpolyconf_{job.backup_type}_{timestamp}.tar.gz"
    archive_path = backup_dir / archive_name

    job.status = "running"
    job.started_at = datetime.now(tz=timezone.utc)
    await db.flush()

    try:
        # Collect data based on backup type
        export_data: dict = {"version": "1.0", "created_at": timestamp, "type": job.backup_type}

        if job.backup_type == "full" or job.backup_type == "tenant":
            export_data["tenants"] = await _export_tenants(db, job.tenant_id)
            export_data["phones"] = await _export_phones(db, job.tenant_id)
            export_data["templates"] = await _export_templates(db, job.tenant_id)
            export_data["config_revisions"] = await _export_config_revisions(db, job.tenant_id, limit=10)

        json_data = json.dumps(export_data, default=str, indent=2).encode("utf-8")

        with tarfile.open(archive_path, "w:gz") as tar:
            import io
            json_bytes = io.BytesIO(json_data)
            info = tarfile.TarInfo(name="backup.json")
            info.size = len(json_data)
            tar.addfile(info, json_bytes)

        file_size = archive_path.stat().st_size
        job.status = "completed"
        job.completed_at = datetime.now(tz=timezone.utc)
        job.archive_path = str(archive_path)
        job.file_size = file_size
        await db.flush()

        await write_audit_log(
            db=db,
            action="backup.completed",
            tenant_id=job.tenant_id,
            user_id=job.created_by,
            resource_type="backup_job",
            resource_id=job.id,
            details={"archive": archive_name, "size": file_size},
        )
        logger.info("Backup completed: %s (%d bytes)", archive_path, file_size)

    except Exception as exc:
        job.status = "failed"
        job.completed_at = datetime.now(tz=timezone.utc)
        job.error_message = str(exc)
        await db.flush()
        logger.error("Backup failed: %s", exc)
        raise


async def _export_tenants(db: AsyncSession, tenant_id: Optional[UUID]) -> list[dict]:
    q = select(Tenant)
    if tenant_id:
        q = q.where(Tenant.id == tenant_id)
    result = await db.execute(q)
    tenants = result.scalars().all()
    return [
        {
            "id": str(t.id), "slug": t.slug, "name": t.name,
            "default_sip_server": t.default_sip_server,
            "default_sip_port": t.default_sip_port,
            "default_transport": t.default_transport,
            "settings": t.settings,
        }
        for t in tenants
    ]


async def _export_phones(db: AsyncSession, tenant_id: Optional[UUID]) -> list[dict]:
    q = select(Phone)
    if tenant_id:
        q = q.where(Phone.tenant_id == tenant_id)
    result = await db.execute(q)
    phones = result.scalars().all()
    return [
        {
            "id": str(p.id), "tenant_id": str(p.tenant_id),
            "mac_address": p.mac_address, "model": p.model,
            "display_name": p.display_name, "extension": p.extension,
            "sip_user": p.sip_user,
            # sip_password_enc stored as-is (encrypted) for restore
            "sip_password_enc": p.sip_password_enc,
            "sip_domain": p.sip_domain, "sip_port": p.sip_port,
            "sip_transport": p.sip_transport, "status": p.status,
        }
        for p in phones
    ]


async def _export_templates(db: AsyncSession, tenant_id: Optional[UUID]) -> list[dict]:
    q = select(Template)
    if tenant_id:
        q = q.where((Template.tenant_id == tenant_id) | (Template.tenant_id.is_(None)))
    result = await db.execute(q)
    templates = result.scalars().all()
    return [
        {
            "id": str(t.id), "tenant_id": str(t.tenant_id) if t.tenant_id else None,
            "name": t.name, "config_data": t.config_data,
            "model_filter": t.model_filter, "is_default": t.is_default,
        }
        for t in templates
    ]


async def _export_config_revisions(
    db: AsyncSession,
    tenant_id: Optional[UUID],
    limit: int = 10,
) -> list[dict]:
    """Export last N revisions per phone."""
    q = select(ConfigRevision).order_by(ConfigRevision.revision_number.desc())
    if tenant_id:
        q = q.where(ConfigRevision.tenant_id == tenant_id)
    q = q.limit(limit * 1000)  # reasonable cap
    result = await db.execute(q)
    revisions = result.scalars().all()
    return [
        {
            "id": str(r.id), "phone_id": str(r.phone_id),
            "revision_number": r.revision_number,
            "xml_content": r.xml_content,
            "xml_sha256": r.xml_sha256,
            "created_at": str(r.created_at),
            "change_summary": r.change_summary,
        }
        for r in revisions
    ]
