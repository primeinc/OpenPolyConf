from uuid import UUID
from typing import List

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import select, delete

from app.api.v1.deps import CurrentUser, DB, get_client_ip
from app.core.rbac import Role
from app.models.speed_dial import SpeedDial
from app.models.phone import Phone
from app.schemas.speed_dial import SpeedDialCreate, SpeedDialRead, SpeedDialBulkUpdate
from app.schemas.common import MessageResponse
from app.services.audit import write_audit_log

router = APIRouter(tags=["speed_dials"])


async def _get_phone_or_403(phone_id: UUID, db, current_user) -> Phone:
    """Load phone and enforce tenant access."""
    result = await db.execute(select(Phone).where(Phone.id == phone_id))
    phone = result.scalar_one_or_none()
    if not phone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Phone not found")
    if current_user.role != Role.GLOBAL_ADMIN.value and phone.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    return phone


@router.get("/phones/{phone_id}/speed-dials", response_model=List[SpeedDialRead])
async def list_speed_dials(phone_id: UUID, db: DB, current_user: CurrentUser):
    """List all speed dial entries for a phone, ordered by position."""
    phone = await _get_phone_or_403(phone_id, db, current_user)
    result = await db.execute(
        select(SpeedDial)
        .where(SpeedDial.phone_id == phone.id)
        .order_by(SpeedDial.position)
    )
    return result.scalars().all()


@router.post("/phones/{phone_id}/speed-dials", response_model=SpeedDialRead, status_code=status.HTTP_201_CREATED)
async def add_speed_dial(
    phone_id: UUID,
    body: SpeedDialCreate,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Add a single speed dial entry to a phone."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    phone = await _get_phone_or_403(phone_id, db, current_user)

    # Check for position conflict
    existing = await db.execute(
        select(SpeedDial)
        .where(SpeedDial.phone_id == phone.id)
        .where(SpeedDial.position == body.position)
    )
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Speed dial position {body.position} is already in use on this phone",
        )

    entry = SpeedDial(
        phone_id=phone.id,
        tenant_id=phone.tenant_id,
        position=body.position,
        label=body.label,
        number=body.number,
    )
    db.add(entry)
    await db.flush()
    await db.refresh(entry)

    await write_audit_log(
        db=db,
        action="speed_dial.create",
        tenant_id=phone.tenant_id,
        user_id=current_user.id,
        resource_type="speed_dial",
        resource_id=entry.id,
        ip_address=get_client_ip(request),
        details={"phone_id": str(phone.id), "position": body.position, "number": body.number},
    )

    return entry


@router.put("/phones/{phone_id}/speed-dials", response_model=List[SpeedDialRead])
async def bulk_replace_speed_dials(
    phone_id: UUID,
    body: SpeedDialBulkUpdate,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Bulk replace all speed dial entries for a phone. Deletes existing entries and inserts new ones."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    phone = await _get_phone_or_403(phone_id, db, current_user)

    # Delete all existing speed dials for this phone
    await db.execute(delete(SpeedDial).where(SpeedDial.phone_id == phone.id))

    new_entries = []
    for entry_data in body.entries:
        entry = SpeedDial(
            phone_id=phone.id,
            tenant_id=phone.tenant_id,
            position=entry_data.position,
            label=entry_data.label,
            number=entry_data.number,
        )
        db.add(entry)
        new_entries.append(entry)

    await db.flush()
    for e in new_entries:
        await db.refresh(e)

    await write_audit_log(
        db=db,
        action="speed_dial.bulk_replace",
        tenant_id=phone.tenant_id,
        user_id=current_user.id,
        resource_type="phone",
        resource_id=phone.id,
        ip_address=get_client_ip(request),
        details={"phone_id": str(phone.id), "entry_count": len(new_entries)},
    )

    return new_entries


@router.delete("/phones/{phone_id}/speed-dials/{entry_id}", response_model=MessageResponse)
async def delete_speed_dial(
    phone_id: UUID,
    entry_id: UUID,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Delete a single speed dial entry."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    phone = await _get_phone_or_403(phone_id, db, current_user)

    result = await db.execute(
        select(SpeedDial)
        .where(SpeedDial.id == entry_id)
        .where(SpeedDial.phone_id == phone.id)
    )
    entry = result.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Speed dial entry not found")

    await db.delete(entry)

    await write_audit_log(
        db=db,
        action="speed_dial.delete",
        tenant_id=phone.tenant_id,
        user_id=current_user.id,
        resource_type="speed_dial",
        resource_id=entry_id,
        ip_address=get_client_ip(request),
        details={"phone_id": str(phone.id), "position": entry.position},
    )

    return MessageResponse(message="Speed dial entry deleted")
