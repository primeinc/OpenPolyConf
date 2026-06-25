import math
from uuid import UUID
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Query, status
from sqlalchemy import select, func, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import CurrentUser, DB, get_pagination, get_client_ip
from app.core.rbac import Role
from app.models.template import Template
from app.schemas.template import TemplateCreate, TemplateUpdate, TemplateRead
from app.schemas.common import PaginatedResponse, MessageResponse
from app.services.audit import write_audit_log

router = APIRouter(tags=["templates"])


@router.get("", response_model=PaginatedResponse[TemplateRead])
async def list_templates(
    db: DB,
    current_user: CurrentUser,
    pagination: Annotated[dict, Depends(get_pagination)],
    include_global: bool = Query(True),
):
    """
    List templates scoped to the current user's tenant plus global templates (tenant_id IS NULL).
    GlobalAdmin sees all templates.
    """
    q = select(Template)

    if current_user.role == Role.GLOBAL_ADMIN.value:
        pass  # see all
    else:
        if include_global:
            q = q.where(
                or_(
                    Template.tenant_id == current_user.tenant_id,
                    Template.tenant_id.is_(None),
                )
            )
        else:
            q = q.where(Template.tenant_id == current_user.tenant_id)

    count_result = await db.execute(select(func.count()).select_from(q.subquery()))
    total = count_result.scalar()

    result = await db.execute(q.offset(pagination["offset"]).limit(pagination["page_size"]))
    templates = result.scalars().all()

    return PaginatedResponse(
        items=templates,
        total=total,
        page=pagination["page"],
        page_size=pagination["page_size"],
        pages=math.ceil(total / pagination["page_size"]) if total else 0,
    )


@router.post("", response_model=TemplateRead, status_code=status.HTTP_201_CREATED)
async def create_template(
    body: TemplateCreate,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Create a template. TenantAdmin and above."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    # Determine tenant_id for the template
    # GlobalAdmin can create global templates (tenant_id=None) or tenant-scoped templates
    # TenantAdmin can only create templates for their own tenant
    if current_user.role == Role.GLOBAL_ADMIN.value:
        tenant_id = current_user.tenant_id  # may be None = global template
    else:
        tenant_id = current_user.tenant_id

    # Check uniqueness within tenant scope
    existing = await db.execute(
        select(Template)
        .where(Template.name == body.name)
        .where(Template.tenant_id == tenant_id)
    )
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Template name '{body.name}' already exists in this tenant",
        )

    # Validate parent_id if provided
    if body.parent_id:
        parent_result = await db.execute(select(Template).where(Template.id == body.parent_id))
        if not parent_result.scalar_one_or_none():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Parent template not found")

    template = Template(
        tenant_id=tenant_id,
        name=body.name,
        description=body.description,
        model_filter=body.model_filter or [],
        parent_id=body.parent_id,
        config_data=body.config_data,
        is_default=body.is_default,
    )
    db.add(template)
    await db.flush()
    await db.refresh(template)

    await write_audit_log(
        db=db,
        action="template.create",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        resource_type="template",
        resource_id=template.id,
        ip_address=get_client_ip(request),
        details={"name": body.name},
    )

    return template


@router.get("/{template_id}", response_model=TemplateRead)
async def get_template(template_id: UUID, db: DB, current_user: CurrentUser):
    """Get a template by ID."""
    result = await db.execute(select(Template).where(Template.id == template_id))
    template = result.scalar_one_or_none()
    if not template:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found")

    # Access check: GlobalAdmin sees all; others see own-tenant or global templates
    if current_user.role != Role.GLOBAL_ADMIN.value:
        if template.tenant_id is not None and template.tenant_id != current_user.tenant_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    return template


@router.put("/{template_id}", response_model=TemplateRead)
async def update_template(
    template_id: UUID,
    body: TemplateUpdate,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Update a template. TenantAdmin and above."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    result = await db.execute(select(Template).where(Template.id == template_id))
    template = result.scalar_one_or_none()
    if not template:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found")

    # Scope check
    if current_user.role == Role.TENANT_ADMIN.value:
        if template.tenant_id != current_user.tenant_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    # Validate parent_id if being updated
    update_data = body.model_dump(exclude_none=True)
    if "parent_id" in update_data and update_data["parent_id"]:
        if update_data["parent_id"] == template_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Template cannot be its own parent")
        parent_result = await db.execute(select(Template).where(Template.id == update_data["parent_id"]))
        if not parent_result.scalar_one_or_none():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Parent template not found")

    for field, value in update_data.items():
        setattr(template, field, value)

    await db.flush()
    await db.refresh(template)

    await write_audit_log(
        db=db,
        action="template.update",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        resource_type="template",
        resource_id=template.id,
        ip_address=get_client_ip(request),
        details={"fields_changed": list(update_data.keys())},
    )

    return template


@router.delete("/{template_id}", response_model=MessageResponse)
async def delete_template(
    template_id: UUID,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Delete a template. TenantAdmin and above."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    result = await db.execute(select(Template).where(Template.id == template_id))
    template = result.scalar_one_or_none()
    if not template:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found")

    # Scope check
    if current_user.role == Role.TENANT_ADMIN.value:
        if template.tenant_id != current_user.tenant_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    name = template.name
    await db.delete(template)

    await write_audit_log(
        db=db,
        action="template.delete",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        resource_type="template",
        resource_id=template_id,
        ip_address=get_client_ip(request),
        details={"name": name},
    )

    return MessageResponse(message=f"Template '{name}' deleted")
