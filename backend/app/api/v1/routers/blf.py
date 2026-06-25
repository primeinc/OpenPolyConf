from uuid import UUID
from typing import List

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import select, delete

from app.api.v1.deps import CurrentUser, DB, get_client_ip
from app.core.rbac import Role
from app.models.blf_entry import BLFEntry
from app.models.phone import Phone
from app.schemas.blf import BLFEntryCreate, BLFEntryRead, BLFBulkUpdate
from app.schemas.common import MessageResponse
from app.services.audit import write_audit_log

router = APIRouter(tags=["blf"])


async def _get_phone_or_403(phone_id: UUID, db, current_user) -> Phone:
    """Load phone and enforce tenant access."""
    result = await db.execute(select(Phone).where(Phone.id == phone_id))
    phone = result.scalar_one_or_none()
    if not phone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Phone not found")
    if current_user.role != Role.GLOBAL_ADMIN.value and phone.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    return phone


@router.get("/phones/{phone_id}/blf", response_model=List[BLFEntryRead])
async def list_blf(phone_id: UUID, db: DB, current_user: CurrentUser):
    """List all BLF entries for a phone, ordered by slot_index."""
    phone = await _get_phone_or_403(phone_id, db, current_user)
    result = await db.execute(
        select(BLFEntry)
        .where(BLFEntry.phone_id == phone.id)
        .order_by(BLFEntry.slot_index)
    )
    return result.scalars().all()


@router.post("/phones/{phone_id}/blf", response_model=BLFEntryRead, status_code=status.HTTP_201_CREATED)
async def add_blf_entry(
    phone_id: UUID,
    body: BLFEntryCreate,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Add a single BLF entry to a phone."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    phone = await _get_phone_or_403(phone_id, db, current_user)

    # Check for slot_index conflict
    existing = await db.execute(
        select(BLFEntry)
        .where(BLFEntry.phone_id == phone.id)
        .where(BLFEntry.slot_index == body.slot_index)
    )
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"BLF slot {body.slot_index} is already in use on this phone",
        )

    entry = BLFEntry(
        phone_id=phone.id,
        tenant_id=phone.tenant_id,
        slot_index=body.slot_index,
        label=body.label,
        target_uri=body.target_uri,
        type=body.type,
    )
    db.add(entry)
    await db.flush()
    await db.refresh(entry)

    await write_audit_log(
        db=db,
        action="blf.create",
        tenant_id=phone.tenant_id,
        user_id=current_user.id,
        resource_type="blf_entry",
        resource_id=entry.id,
        ip_address=get_client_ip(request),
        details={"phone_id": str(phone.id), "slot_index": body.slot_index, "target_uri": body.target_uri},
    )

    return entry


@router.put("/phones/{phone_id}/blf", response_model=List[BLFEntryRead])
async def bulk_replace_blf(
    phone_id: UUID,
    body: BLFBulkUpdate,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Bulk replace all BLF entries for a phone. Deletes existing entries and inserts new ones."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    phone = await _get_phone_or_403(phone_id, db, current_user)

    # Delete all existing entries for this phone
    await db.execute(delete(BLFEntry).where(BLFEntry.phone_id == phone.id))

    new_entries = []
    for entry_data in body.entries:
        entry = BLFEntry(
            phone_id=phone.id,
            tenant_id=phone.tenant_id,
            slot_index=entry_data.slot_index,
            label=entry_data.label,
            target_uri=entry_data.target_uri,
            type=entry_data.type,
        )
        db.add(entry)
        new_entries.append(entry)

    await db.flush()
    for e in new_entries:
        await db.refresh(e)

    await write_audit_log(
        db=db,
        action="blf.bulk_replace",
        tenant_id=phone.tenant_id,
        user_id=current_user.id,
        resource_type="phone",
        resource_id=phone.id,
        ip_address=get_client_ip(request),
        details={"phone_id": str(phone.id), "entry_count": len(new_entries)},
    )

    return new_entries


@router.delete("/phones/{phone_id}/blf/{entry_id}", response_model=MessageResponse)
async def delete_blf_entry(
    phone_id: UUID,
    entry_id: UUID,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Delete a single BLF entry."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    phone = await _get_phone_or_403(phone_id, db, current_user)

    result = await db.execute(
        select(BLFEntry)
        .where(BLFEntry.id == entry_id)
        .where(BLFEntry.phone_id == phone.id)
    )
    entry = result.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="BLF entry not found")

    await db.delete(entry)

    await write_audit_log(
        db=db,
        action="blf.delete",
        tenant_id=phone.tenant_id,
        user_id=current_user.id,
        resource_type="blf_entry",
        resource_id=entry_id,
        ip_address=get_client_ip(request),
        details={"phone_id": str(phone.id), "slot_index": entry.slot_index},
    )

    return MessageResponse(message="BLF entry deleted")
