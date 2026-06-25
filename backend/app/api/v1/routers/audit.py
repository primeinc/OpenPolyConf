import math
from uuid import UUID
from typing import Annotated, Optional
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, func, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import CurrentUser, DB, get_pagination
from app.core.rbac import Role
from app.models.audit_log import AuditLog
from app.schemas.audit_log import AuditLogRead
from app.schemas.common import PaginatedResponse

router = APIRouter(tags=["audit"])


@router.get("", response_model=PaginatedResponse[AuditLogRead])
async def list_audit_logs(
    db: DB,
    current_user: CurrentUser,
    pagination: Annotated[dict, Depends(get_pagination)],
    action: Optional[str] = Query(None),
    user_id: Optional[UUID] = Query(None),
    tenant_id: Optional[UUID] = Query(None),
    resource_type: Optional[str] = Query(None),
    resource_id: Optional[UUID] = Query(None),
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
):
    """
    List audit log entries with optional filters.
    GlobalAdmin can see all tenants; TenantAdmin can see their own tenant only.
    """
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    q = select(AuditLog)

    # Tenant scoping
    if current_user.role == Role.GLOBAL_ADMIN.value:
        if tenant_id:
            q = q.where(AuditLog.tenant_id == tenant_id)
    else:
        # TenantAdmin can only see their own tenant's logs
        q = q.where(AuditLog.tenant_id == current_user.tenant_id)
        # Ignore tenant_id filter from query if not GlobalAdmin
        if tenant_id and tenant_id != current_user.tenant_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to that tenant's audit logs")

    # Apply filters
    if action:
        q = q.where(AuditLog.action == action)
    if user_id:
        q = q.where(AuditLog.user_id == user_id)
    if resource_type:
        q = q.where(AuditLog.resource_type == resource_type)
    if resource_id:
        q = q.where(AuditLog.resource_id == resource_id)
    if start_date:
        q = q.where(AuditLog.created_at >= start_date)
    if end_date:
        q = q.where(AuditLog.created_at <= end_date)

    # Order newest first
    q = q.order_by(AuditLog.created_at.desc())

    count_result = await db.execute(select(func.count()).select_from(q.subquery()))
    total = count_result.scalar()

    result = await db.execute(q.offset(pagination["offset"]).limit(pagination["page_size"]))
    logs = result.scalars().all()

    return PaginatedResponse(
        items=logs,
        total=total,
        page=pagination["page"],
        page_size=pagination["page_size"],
        pages=math.ceil(total / pagination["page_size"]) if total else 0,
    )


@router.get("/{log_id}", response_model=AuditLogRead)
async def get_audit_log(log_id: UUID, db: DB, current_user: CurrentUser):
    """Get a single audit log entry by ID."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    result = await db.execute(select(AuditLog).where(AuditLog.id == log_id))
    log = result.scalar_one_or_none()
    if not log:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Audit log entry not found")

    # Scope check
    if current_user.role == Role.TENANT_ADMIN.value:
        if log.tenant_id != current_user.tenant_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    return log
