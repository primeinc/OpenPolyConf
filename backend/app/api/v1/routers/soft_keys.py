from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete

from app.db.session import get_db
from app.api.v1.deps import get_current_user, require_permission
from app.models.soft_key import SoftKey
from app.models.phone import Phone
from app.schemas.soft_key import SoftKeyRead, SoftKeyBulkUpdate
from app.core.rbac import Role

router = APIRouter(prefix="/phones/{phone_id}/soft-keys", tags=["soft-keys"])


async def _get_phone_or_404(phone_id: UUID, db: AsyncSession, current_user):
    result = await db.execute(
        select(Phone).where(Phone.id == phone_id, Phone.is_active == True)
    )
    phone = result.scalar_one_or_none()
    if not phone:
        raise HTTPException(404, "Phone not found")
    if current_user.role != Role.GLOBAL_ADMIN and phone.tenant_id != current_user.tenant_id:
        raise HTTPException(403, "Access denied")
    return phone


@router.get("", response_model=list[SoftKeyRead])
async def list_soft_keys(
    phone_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    await _get_phone_or_404(phone_id, db, current_user)
    result = await db.execute(
        select(SoftKey)
        .where(SoftKey.phone_id == phone_id)
        .order_by(SoftKey.slot_index)
    )
    return result.scalars().all()


@router.put("", response_model=list[SoftKeyRead])
async def bulk_update_soft_keys(
    phone_id: UUID,
    payload: SoftKeyBulkUpdate,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(require_permission("blf:update")),
):
    await _get_phone_or_404(phone_id, db, current_user)
    await db.execute(delete(SoftKey).where(SoftKey.phone_id == phone_id))
    new_keys = []
    for i, sk in enumerate(payload.soft_keys):
        entry = SoftKey(
            phone_id=phone_id,
            phone_state=sk.phone_state,
            slot_index=sk.slot_index if sk.slot_index is not None else i,
            label=sk.label,
            action=sk.action,
            enabled=sk.enabled,
        )
        db.add(entry)
        new_keys.append(entry)
    await db.commit()
    for sk in new_keys:
        await db.refresh(sk)
    return new_keys
