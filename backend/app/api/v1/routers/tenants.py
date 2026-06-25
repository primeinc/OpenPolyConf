import math
from uuid import UUID
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, func

from app.api.v1.deps import CurrentUser, DB, get_pagination, require_role
from app.core.rbac import Role
from app.models.tenant import Tenant
from app.models.phone import Phone
from app.schemas.tenant import TenantCreate, TenantUpdate, TenantRead
from app.schemas.common import PaginatedResponse, MessageResponse

router = APIRouter(tags=["tenants"])


@router.get("", response_model=PaginatedResponse[TenantRead])
async def list_tenants(
    db: DB,
    current_user: CurrentUser,
    pagination: Annotated[dict, Depends(get_pagination)],
):
    base_q = select(Tenant)
    if current_user.role != Role.GLOBAL_ADMIN.value:
        base_q = base_q.where(Tenant.id == current_user.tenant_id)

    count_result = await db.execute(select(func.count()).select_from(base_q.subquery()))
    total = count_result.scalar()

    phone_count_sq = (
        select(Phone.tenant_id, func.count(Phone.id).label("phone_count"))
        .where(Phone.is_active == True)  # noqa: E712
        .group_by(Phone.tenant_id)
        .subquery()
    )
    data_q = (
        select(Tenant, func.coalesce(phone_count_sq.c.phone_count, 0).label("phone_count"))
        .outerjoin(phone_count_sq, Tenant.id == phone_count_sq.c.tenant_id)
    )
    if current_user.role != Role.GLOBAL_ADMIN.value:
        data_q = data_q.where(Tenant.id == current_user.tenant_id)

    result = await db.execute(data_q.offset(pagination["offset"]).limit(pagination["page_size"]))
    rows = result.all()

    items = []
    for row in rows:
        tenant, phone_count = row[0], row[1]
        item = TenantRead.model_validate(tenant)
        item.phone_count = phone_count
        items.append(item)

    return PaginatedResponse(
        items=items, total=total, page=pagination["page"],
        page_size=pagination["page_size"],
        pages=math.ceil(total / pagination["page_size"]) if total else 0,
    )


@router.post(
    "",
    response_model=TenantRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_role(Role.GLOBAL_ADMIN))],
)
async def create_tenant(body: TenantCreate, db: DB, current_user: CurrentUser):
    # Check slug uniqueness
    existing = await db.execute(select(Tenant).where(Tenant.slug == body.slug))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail=f"Slug '{body.slug}' is already in use")

    tenant = Tenant(**body.model_dump())
    db.add(tenant)
    await db.flush()
    await db.refresh(tenant)
    return tenant


@router.get("/{tenant_id}", response_model=TenantRead)
async def get_tenant(tenant_id: UUID, db: DB, current_user: CurrentUser):
    if current_user.role != Role.GLOBAL_ADMIN.value and current_user.tenant_id != tenant_id:
        raise HTTPException(status_code=403, detail="Access denied")
    result = await db.execute(select(Tenant).where(Tenant.id == tenant_id))
    tenant = result.scalar_one_or_none()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")
    return tenant


@router.put("/{tenant_id}", response_model=TenantRead)
async def update_tenant(tenant_id: UUID, body: TenantUpdate, db: DB, current_user: CurrentUser):
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    if current_user.role == Role.TENANT_ADMIN.value and current_user.tenant_id != tenant_id:
        raise HTTPException(status_code=403, detail="Access denied")

    result = await db.execute(select(Tenant).where(Tenant.id == tenant_id))
    tenant = result.scalar_one_or_none()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    for field, value in body.model_dump(exclude_none=True).items():
        setattr(tenant, field, value)

    await db.flush()
    await db.refresh(tenant)
    return tenant


@router.delete(
    "/{tenant_id}",
    response_model=MessageResponse,
    dependencies=[Depends(require_role(Role.GLOBAL_ADMIN))],
)
async def delete_tenant(tenant_id: UUID, db: DB, current_user: CurrentUser):
    result = await db.execute(select(Tenant).where(Tenant.id == tenant_id))
    tenant = result.scalar_one_or_none()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")
    await db.delete(tenant)
    return MessageResponse(message=f"Tenant '{tenant.name}' deleted")
