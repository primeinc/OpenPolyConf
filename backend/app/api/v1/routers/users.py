import math
from uuid import UUID
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import CurrentUser, DB, get_pagination, get_client_ip
from app.core.rbac import Role
from app.core.security import get_password_hash, verify_password
from app.models.user import User
from app.schemas.user import UserCreate, UserUpdate, UserRead, PasswordChange
from app.schemas.common import PaginatedResponse, MessageResponse
from app.services.audit import write_audit_log

router = APIRouter(tags=["users"])


@router.get("", response_model=PaginatedResponse[UserRead])
async def list_users(
    db: DB,
    current_user: CurrentUser,
    pagination: Annotated[dict, Depends(get_pagination)],
):
    """List users. GlobalAdmin sees all users; TenantAdmin/others see only their tenant's users."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    q = select(User)
    if current_user.role != Role.GLOBAL_ADMIN.value:
        q = q.where(User.tenant_id == current_user.tenant_id)

    count_result = await db.execute(select(func.count()).select_from(q.subquery()))
    total = count_result.scalar()

    result = await db.execute(q.offset(pagination["offset"]).limit(pagination["page_size"]))
    users = result.scalars().all()

    return PaginatedResponse(
        items=users,
        total=total,
        page=pagination["page"],
        page_size=pagination["page_size"],
        pages=math.ceil(total / pagination["page_size"]) if total else 0,
    )


@router.post("", response_model=UserRead, status_code=status.HTTP_201_CREATED)
async def create_user(
    body: UserCreate,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Create a new user. GlobalAdmin can create users in any tenant; TenantAdmin only in their own."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    # TenantAdmin can only create users within their own tenant
    target_tenant_id = body.tenant_id
    if current_user.role == Role.TENANT_ADMIN.value:
        if target_tenant_id and target_tenant_id != current_user.tenant_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot create users in another tenant")
        target_tenant_id = current_user.tenant_id
        # TenantAdmin cannot create GlobalAdmin users
        if body.role == Role.GLOBAL_ADMIN.value:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="TenantAdmin cannot create GlobalAdmin users")

    # Check email uniqueness
    existing = await db.execute(select(User).where(User.email == body.email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Email '{body.email}' is already registered")

    user = User(
        email=body.email,
        hashed_password=get_password_hash(body.password),
        role=body.role,
        tenant_id=target_tenant_id,
        is_active=body.is_active,
    )
    db.add(user)
    await db.flush()
    await db.refresh(user)

    await write_audit_log(
        db=db,
        action="user.create",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        resource_type="user",
        resource_id=user.id,
        ip_address=get_client_ip(request),
        details={"email": body.email, "role": body.role},
    )

    return user


@router.get("/{user_id}", response_model=UserRead)
async def get_user(user_id: UUID, db: DB, current_user: CurrentUser):
    """Get a user by ID. Users can read themselves; admins can read their scope."""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    # Permission check
    if current_user.role == Role.GLOBAL_ADMIN.value:
        pass  # can see anyone
    elif current_user.role == Role.TENANT_ADMIN.value:
        if user.tenant_id != current_user.tenant_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    else:
        # Non-admin users can only see themselves
        if user.id != current_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    return user


@router.put("/{user_id}", response_model=UserRead)
async def update_user(
    user_id: UUID,
    body: UserUpdate,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Update a user. Admins can update users in their scope."""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    # Permission check
    if current_user.role == Role.GLOBAL_ADMIN.value:
        pass  # can update anyone
    elif current_user.role == Role.TENANT_ADMIN.value:
        if user.tenant_id != current_user.tenant_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        # TenantAdmin cannot elevate to GlobalAdmin
        if body.role == Role.GLOBAL_ADMIN.value:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot assign GlobalAdmin role")
    else:
        # Non-admins can only update themselves, and only email/password
        if user.id != current_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if body.role is not None or body.is_active is not None:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot change role or active status")

    update_data = body.model_dump(exclude_none=True)

    # Hash password if provided
    if "password" in update_data:
        update_data["hashed_password"] = get_password_hash(update_data.pop("password"))

    for field, value in update_data.items():
        setattr(user, field, value)

    await db.flush()
    await db.refresh(user)

    await write_audit_log(
        db=db,
        action="user.update",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        resource_type="user",
        resource_id=user.id,
        ip_address=get_client_ip(request),
        details={"fields_changed": list(update_data.keys())},
    )

    return user


@router.delete("/{user_id}", response_model=MessageResponse)
async def delete_user(
    user_id: UUID,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Delete a user. GlobalAdmin can delete any user; TenantAdmin can delete users in their tenant."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if current_user.role == Role.TENANT_ADMIN.value and user.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    # Cannot delete yourself
    if user.id == current_user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot delete your own account")

    email = user.email
    await db.delete(user)

    await write_audit_log(
        db=db,
        action="user.delete",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        resource_type="user",
        resource_id=user_id,
        ip_address=get_client_ip(request),
        details={"email": email},
    )

    return MessageResponse(message=f"User '{email}' deleted")


@router.post("/{user_id}/password-change", response_model=MessageResponse)
async def change_password(
    user_id: UUID,
    body: PasswordChange,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """
    Change a user's password.
    Users can change their own password (must supply current_password).
    GlobalAdmin and TenantAdmin can reset passwords for users in their scope without current_password.
    """
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    is_self = user.id == current_user.id
    is_admin = current_user.role in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]

    # Scope check
    if not is_self:
        if not is_admin:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if current_user.role == Role.TENANT_ADMIN.value and user.tenant_id != current_user.tenant_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    # Self-service: verify current password
    if is_self:
        if not verify_password(body.current_password, user.hashed_password):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")

    user.hashed_password = get_password_hash(body.new_password)
    await db.flush()

    await write_audit_log(
        db=db,
        action="user.password_change",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        resource_type="user",
        resource_id=user.id,
        ip_address=get_client_ip(request),
    )

    return MessageResponse(message="Password changed successfully")
