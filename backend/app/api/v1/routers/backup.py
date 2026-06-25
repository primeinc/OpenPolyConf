import asyncio
import math
from pathlib import Path
from uuid import UUID
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import FileResponse
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import CurrentUser, DB, get_pagination, get_client_ip
from app.core.rbac import Role
from app.models.backup_job import BackupJob
from app.schemas.backup import BackupCreate, BackupJobRead, RestoreRequest
from app.schemas.common import PaginatedResponse, MessageResponse
from app.services.audit import write_audit_log
from app.services.backup import run_backup

router = APIRouter(tags=["backup"])


async def _run_backup_task(job_id: UUID, database_url: str) -> None:
    """
    Background task: open a fresh DB session (the request session may be closed by then)
    and run the backup job.
    """
    from app.db.session import AsyncSessionLocal
    async with AsyncSessionLocal() as session:
        try:
            result = await session.execute(select(BackupJob).where(BackupJob.id == job_id))
            job = result.scalar_one_or_none()
            if not job:
                return
            await run_backup(db=session, job=job)
            await session.commit()
        except Exception:
            await session.rollback()
            raise


@router.post("", response_model=BackupJobRead, status_code=status.HTTP_202_ACCEPTED)
async def create_backup(
    body: BackupCreate,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """
    Create a backup job and run it asynchronously.
    GlobalAdmin or TenantAdmin.
    """
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    # Full-platform backups require GlobalAdmin
    if body.backup_type == "full" and current_user.role != Role.GLOBAL_ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Full platform backups require GlobalAdmin role",
        )

    # Determine effective tenant_id
    if current_user.role == Role.GLOBAL_ADMIN.value:
        effective_tenant_id = body.tenant_id  # may be None for full backup
    else:
        effective_tenant_id = current_user.tenant_id

    job = BackupJob(
        tenant_id=effective_tenant_id,
        backup_type=body.backup_type,
        destination="local",
        status="pending",
        created_by=current_user.id,
    )
    db.add(job)
    await db.flush()
    await db.refresh(job)

    await write_audit_log(
        db=db,
        action="backup.create",
        tenant_id=effective_tenant_id,
        user_id=current_user.id,
        resource_type="backup_job",
        resource_id=job.id,
        ip_address=get_client_ip(request),
        details={"backup_type": body.backup_type},
    )

    # Capture job_id before the session potentially closes
    job_id = job.id

    # Schedule the backup to run as a background task after this request commits
    from app.core.config import get_settings
    settings = get_settings()
    asyncio.create_task(_run_backup_task(job_id, settings.database_url))

    return job


@router.get("", response_model=PaginatedResponse[BackupJobRead])
async def list_backups(
    db: DB,
    current_user: CurrentUser,
    pagination: Annotated[dict, Depends(get_pagination)],
):
    """List backup jobs. GlobalAdmin sees all; TenantAdmin sees their tenant's jobs."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    q = select(BackupJob).order_by(BackupJob.created_at.desc())
    if current_user.role != Role.GLOBAL_ADMIN.value:
        q = q.where(BackupJob.tenant_id == current_user.tenant_id)

    count_result = await db.execute(select(func.count()).select_from(q.subquery()))
    total = count_result.scalar()

    result = await db.execute(q.offset(pagination["offset"]).limit(pagination["page_size"]))
    jobs = result.scalars().all()

    return PaginatedResponse(
        items=jobs,
        total=total,
        page=pagination["page"],
        page_size=pagination["page_size"],
        pages=math.ceil(total / pagination["page_size"]) if total else 0,
    )


@router.get("/{job_id}", response_model=BackupJobRead)
async def get_backup(job_id: UUID, db: DB, current_user: CurrentUser):
    """Get the status of a backup job."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    result = await db.execute(select(BackupJob).where(BackupJob.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup job not found")

    # Scope check
    if current_user.role == Role.TENANT_ADMIN.value and job.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    return job


@router.get("/{job_id}/download")
async def download_backup(job_id: UUID, db: DB, current_user: CurrentUser):
    """Download the archive for a completed backup job."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    result = await db.execute(select(BackupJob).where(BackupJob.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup job not found")

    # Scope check
    if current_user.role == Role.TENANT_ADMIN.value and job.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    if job.status != "completed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Backup is not ready for download (status: {job.status})",
        )

    if not job.archive_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Archive path not set on this backup job")

    archive_path = Path(job.archive_path)
    if not archive_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Archive file not found on disk",
        )

    return FileResponse(
        path=str(archive_path),
        filename=archive_path.name,
        media_type="application/gzip",
    )


@router.post("/restore", response_model=MessageResponse)
async def restore_backup(
    body: RestoreRequest,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """
    Restore from a backup archive. GlobalAdmin only.
    Currently validates the archive path and returns a confirmation;
    full restore is a manual DBA operation for safety.
    """
    if current_user.role != Role.GLOBAL_ADMIN.value:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only GlobalAdmin can perform restores")

    archive_path = Path(body.archive_path)
    if not archive_path.exists():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Archive not found at path: {body.archive_path}",
        )

    if not archive_path.suffix in {".gz", ".tar"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Archive must be a .tar.gz file",
        )

    await write_audit_log(
        db=db,
        action="backup.restore",
        tenant_id=None,
        user_id=current_user.id,
        ip_address=get_client_ip(request),
        details={"archive_path": str(archive_path)},
    )

    return MessageResponse(
        message=(
            f"Restore request acknowledged for archive '{archive_path.name}'. "
            "Contact your database administrator to apply the restore."
        )
    )
