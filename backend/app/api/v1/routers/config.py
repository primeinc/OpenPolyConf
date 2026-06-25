from uuid import UUID
from typing import List

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import CurrentUser, DB, get_client_ip, require_permission
from app.core.rbac import Role
from app.models.phone import Phone
from app.models.config_revision import ConfigRevision
from app.schemas.config_revision import (
    ConfigRevisionRead,
    ConfigRevisionListItem,
    DiffResponse,
    RollbackRequest,
)
from app.schemas.common import MessageResponse
from app.services.provisioning import (
    provision_phone,
    get_revision_diff,
    rollback_to_revision,
)

router = APIRouter(tags=["config"])


async def _get_phone_scoped(phone_id: UUID, db, current_user) -> Phone:
    """Load phone and enforce tenant-scoped access."""
    result = await db.execute(select(Phone).where(Phone.id == phone_id))
    phone = result.scalar_one_or_none()
    if not phone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Phone not found")
    if current_user.role != Role.GLOBAL_ADMIN.value and phone.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    return phone


@router.get("/phones/{phone_id}/config/preview")
async def preview_config(
    phone_id: UUID,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """
    Render the provisioning XML for a phone without saving a new revision.
    Returns the XML string directly as text/xml.
    """
    from fastapi.responses import Response
    from sqlalchemy import select as sa_select
    from app.models.tenant import Tenant

    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    phone = await _get_phone_scoped(phone_id, db, current_user)

    if not phone.sip_password_enc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Phone has no SIP password configured — save a SIP password before previewing config",
        )

    # Eagerly attach tenant so provision_phone can access it without async lazy-load
    tenant_result = await db.execute(sa_select(Tenant).where(Tenant.id == phone.tenant_id))
    tenant = tenant_result.scalar_one_or_none()
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
    phone.tenant = tenant  # type: ignore[assignment]

    xml_content = await provision_phone(
        db=db,
        phone=phone,
        requesting_user_id=current_user.id,
        ip_address=get_client_ip(request),
        force_revision=False,
        base_url=str(request.base_url).rstrip("/"),
    )

    return Response(content=xml_content, media_type="text/xml")


@router.get("/phones/{phone_id}/config/revisions", response_model=List[ConfigRevisionListItem])
async def list_revisions(
    phone_id: UUID,
    db: DB,
    current_user: CurrentUser,
):
    """List all config revisions for a phone, newest first."""
    phone = await _get_phone_scoped(phone_id, db, current_user)

    result = await db.execute(
        select(ConfigRevision)
        .where(ConfigRevision.phone_id == phone.id)
        .order_by(ConfigRevision.revision_number.desc())
    )
    return result.scalars().all()


@router.get("/phones/{phone_id}/config/revisions/diff", response_model=DiffResponse)
async def diff_revisions(
    phone_id: UUID,
    db: DB,
    current_user: CurrentUser,
    a: int,
    b: int,
):
    """Compute a unified diff between two revision numbers (a and b)."""
    phone = await _get_phone_scoped(phone_id, db, current_user)

    try:
        diff_data = await get_revision_diff(
            db=db,
            phone_id=phone.id,
            revision_a=a,
            revision_b=b,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))

    return DiffResponse(**diff_data)


@router.get("/phones/{phone_id}/config/revisions/{rev_num}", response_model=ConfigRevisionRead)
async def get_revision(
    phone_id: UUID,
    rev_num: int,
    db: DB,
    current_user: CurrentUser,
):
    """Get a specific revision by revision number."""
    phone = await _get_phone_scoped(phone_id, db, current_user)

    result = await db.execute(
        select(ConfigRevision)
        .where(ConfigRevision.phone_id == phone.id)
        .where(ConfigRevision.revision_number == rev_num)
    )
    revision = result.scalar_one_or_none()
    if not revision:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Revision {rev_num} not found for this phone",
        )

    return revision


@router.post("/phones/{phone_id}/config/revisions/{rev_num}/rollback", response_model=MessageResponse)
async def rollback_revision(
    phone_id: UUID,
    rev_num: int,
    body: RollbackRequest,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """
    Roll back a phone's configuration to a historical revision.
    Creates a new revision with the historical XML content.
    TenantAdmin and above.
    """
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    phone = await _get_phone_scoped(phone_id, db, current_user)

    try:
        await rollback_to_revision(
            db=db,
            phone=phone,
            revision_number=rev_num,
            requesting_user_id=current_user.id,
            change_summary=body.change_summary,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))

    return MessageResponse(message=f"Phone rolled back to revision {rev_num}")
