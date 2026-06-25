import math
import secrets as _secrets
from uuid import UUID
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File, Query, status
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.v1.deps import CurrentUser, DB, get_pagination, get_client_ip
from app.core.config import get_settings
from app.core.encryption import encrypt_sip_password
from app.core.rbac import Role
from app.models.phone import Phone
from app.models.tenant import Tenant
from app.schemas.phone import PhoneCreate, PhoneUpdate, PhoneRead, PhoneListItem, BulkImportResult
from app.schemas.common import PaginatedResponse, MessageResponse
from app.services.audit import write_audit_log
from app.services.csv_importer import import_phones_from_csv
from app.services.firmware_package import get_package_dir, resolve_model_firmware_file
from app.services.genieacs_client import get_genieacs_client

router = APIRouter(tags=["phones"])


def _check_phone_tenant_access(phone: Phone, current_user) -> None:
    """Raise 403 if the current user cannot access this phone's tenant."""
    if current_user.role != Role.GLOBAL_ADMIN.value:
        if phone.tenant_id != current_user.tenant_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")


def _resolve_tenant_id(current_user, requested_tenant_id: Optional[UUID] = None) -> UUID:
    """Return the effective tenant_id for queries, enforcing scope."""
    if current_user.role == Role.GLOBAL_ADMIN.value:
        return requested_tenant_id  # may be None (list all)
    return current_user.tenant_id


@router.get("", response_model=PaginatedResponse[PhoneListItem])
async def list_phones(
    db: DB,
    current_user: CurrentUser,
    pagination: Annotated[dict, Depends(get_pagination)],
    tenant_id: Optional[UUID] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    model: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
):
    """List phones, optionally filtered by tenant, status, model or search string."""
    q = select(Phone).where(Phone.is_active == True)  # noqa: E712

    # Tenant scoping
    if current_user.role == Role.GLOBAL_ADMIN.value:
        if tenant_id:
            q = q.where(Phone.tenant_id == tenant_id)
    else:
        q = q.where(Phone.tenant_id == current_user.tenant_id)

    if status_filter:
        q = q.where(Phone.status == status_filter)
    if model:
        q = q.where(Phone.model == model)
    if search:
        like = f"%{search}%"
        from sqlalchemy import or_
        q = q.where(
            or_(
                Phone.mac_address.ilike(like),
                Phone.display_name.ilike(like),
                Phone.extension.ilike(like),
                Phone.sip_user.ilike(like),
            )
        )

    count_result = await db.execute(select(func.count()).select_from(q.subquery()))
    total = count_result.scalar()

    result = await db.execute(
        q.options(selectinload(Phone.tenant))
        .offset(pagination["offset"])
        .limit(pagination["page_size"])
    )
    phones = result.scalars().all()

    items = [
        PhoneListItem(
            id=p.id,
            tenant_id=p.tenant_id,
            tenant_name=p.tenant.name if p.tenant else None,
            mac_address=p.mac_address,
            model=p.model,
            extension=p.extension,
            display_name=p.display_name,
            sip_domain=p.sip_domain,
            sip_user=p.sip_user,
            acs_device_id=p.acs_device_id,
            status=p.status,
            last_provision_at=p.last_provision_at,
            created_at=p.created_at,
        )
        for p in phones
    ]

    return PaginatedResponse(
        items=items,
        total=total,
        page=pagination["page"],
        page_size=pagination["page_size"],
        pages=math.ceil(total / pagination["page_size"]) if total else 0,
    )


@router.post("", response_model=PhoneRead, status_code=status.HTTP_201_CREATED)
async def create_phone(
    body: PhoneCreate,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Create a new phone. Technician and above."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    # Determine tenant_id
    if current_user.role == Role.GLOBAL_ADMIN.value:
        target_tenant_id = body.tenant_id
        if target_tenant_id is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="GlobalAdmin must specify tenant_id when creating a phone",
            )
    else:
        target_tenant_id = current_user.tenant_id
        if target_tenant_id is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User has no tenant assigned")

    # Validate SIP password is present
    if not body.sip_password or not body.sip_password.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="SIP password is required")

    # Check MAC uniqueness
    existing = await db.execute(select(Phone).where(Phone.mac_address == body.mac_address))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"MAC address '{body.mac_address}' already exists")

    data = body.model_dump(exclude={"sip_password", "tenant_id"})
    data["sip_password_enc"] = encrypt_sip_password(body.sip_password)
    data["tenant_id"] = target_tenant_id
    data["acs_cpe_password_enc"] = encrypt_sip_password(_secrets.token_urlsafe(24))

    phone = Phone(**data)
    db.add(phone)
    await db.flush()
    await db.refresh(phone)

    await write_audit_log(
        db=db,
        action="phone.create",
        tenant_id=phone.tenant_id,
        user_id=current_user.id,
        resource_type="phone",
        resource_id=phone.id,
        ip_address=get_client_ip(request),
        details={"mac_address": phone.mac_address, "model": phone.model},
    )

    return phone


@router.post("/bulk-import", response_model=BulkImportResult)
async def bulk_import_phones(
    request: Request,
    db: DB,
    current_user: CurrentUser,
    file: UploadFile = File(...),
    dry_run: bool = Query(True),
):
    """Bulk import phones from a CSV file. Use dry_run=true to validate without committing."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    if current_user.tenant_id is None and current_user.role != Role.GLOBAL_ADMIN.value:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User has no tenant assigned")

    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only CSV files are accepted")

    contents = await file.read()
    result = await import_phones_from_csv(
        db=db,
        csv_content=contents,
        tenant_id=current_user.tenant_id,
        dry_run=dry_run,
        requesting_user_id=current_user.id,
    )

    if not dry_run and result.imported_count > 0:
        await write_audit_log(
            db=db,
            action="phone.bulk_import",
            tenant_id=current_user.tenant_id,
            user_id=current_user.id,
            ip_address=get_client_ip(request),
            details={
                "imported_count": result.imported_count,
                "total_rows": result.total_rows,
                "invalid_rows": result.invalid_rows,
            },
        )

    return result


@router.get("/{phone_id}", response_model=PhoneRead)
async def get_phone(phone_id: UUID, db: DB, current_user: CurrentUser):
    """Get a phone by ID."""
    result = await db.execute(select(Phone).where(Phone.id == phone_id))
    phone = result.scalar_one_or_none()
    if not phone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Phone not found")
    _check_phone_tenant_access(phone, current_user)
    return phone


@router.put("/{phone_id}", response_model=PhoneRead)
async def update_phone(
    phone_id: UUID,
    body: PhoneUpdate,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Update a phone. Technician and above."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    result = await db.execute(select(Phone).where(Phone.id == phone_id))
    phone = result.scalar_one_or_none()
    if not phone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Phone not found")
    _check_phone_tenant_access(phone, current_user)

    update_data = body.model_dump(exclude_none=True)

    # Only GlobalAdmin can reassign a phone to a different tenant
    if "tenant_id" in update_data and current_user.role != Role.GLOBAL_ADMIN.value:
        update_data.pop("tenant_id")

    # Handle SIP password encryption — skip if empty string (keep existing encrypted value)
    if "sip_password" in update_data:
        pwd = update_data.pop("sip_password")
        if pwd:
            update_data["sip_password_enc"] = encrypt_sip_password(pwd)

    for field, value in update_data.items():
        setattr(phone, field, value)

    await db.flush()
    await db.refresh(phone)

    await write_audit_log(
        db=db,
        action="phone.update",
        tenant_id=phone.tenant_id,
        user_id=current_user.id,
        resource_type="phone",
        resource_id=phone.id,
        ip_address=get_client_ip(request),
        details={"fields_changed": list(update_data.keys())},
    )

    return phone


@router.delete("/{phone_id}", response_model=MessageResponse)
async def delete_phone(
    phone_id: UUID,
    request: Request,
    db: DB,
    current_user: CurrentUser,
):
    """Hard-delete a phone record."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    result = await db.execute(select(Phone).where(Phone.id == phone_id))
    phone = result.scalar_one_or_none()
    if not phone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Phone not found")
    _check_phone_tenant_access(phone, current_user)

    mac = phone.mac_address
    tenant_id = phone.tenant_id

    await write_audit_log(
        db=db,
        action="phone.delete",
        tenant_id=tenant_id,
        user_id=current_user.id,
        resource_type="phone",
        resource_id=phone.id,
        ip_address=get_client_ip(request),
        details={"mac_address": mac},
    )

    await db.delete(phone)
    await db.flush()

    return MessageResponse(message=f"Phone '{mac}' deleted")


@router.post("/{phone_id}/push-firmware")
async def push_firmware(
    phone_id: UUID,
    request: Request,
    db: DB,
    current_user: CurrentUser,
) -> dict:
    """
    Push firmware upgrade to a phone via TR-069 Download RPC.

    Resolves the correct .sip.ld file from the phone's firmware package
    (or falls back to the tenant's package), uploads it to the GenieACS
    file store if not already present, then queues the Download task.
    """
    if current_user.role not in [
        Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value
    ]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    result = await db.execute(
        select(Phone)
        .options(
            selectinload(Phone.firmware_package),
            selectinload(Phone.tenant).selectinload(Tenant.firmware_package),
        )
        .where(Phone.id == phone_id)
    )
    phone = result.scalar_one_or_none()
    if not phone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Phone not found")
    _check_phone_tenant_access(phone, current_user)

    if not phone.acs_device_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Phone has no ACS device ID — it has not yet registered via TR-069"
        )

    # Phone-level package overrides tenant package
    package = phone.firmware_package or phone.tenant.firmware_package
    if not package:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No firmware package assigned to this phone or its tenant"
        )

    settings = get_settings()
    pkg_dir = get_package_dir(settings.firmware_dir, package.id)
    file_name = resolve_model_firmware_file(pkg_dir, phone.model)
    if not file_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"No firmware file found for model '{phone.model}' in package '{package.name}'"
        )

    file_path = pkg_dir / file_name
    oui = phone.acs_device_id.split("-")[0] if "-" in phone.acs_device_id else ""
    # Polycom product-class uses space separator: VVX250 → VVX 250
    product_class = phone.model[:3] + " " + phone.model[3:] if len(phone.model) > 3 else phone.model

    acs = get_genieacs_client()
    try:
        await acs.ensure_firmware_in_store(
            file_id=file_name,
            file_path=file_path,
            oui=oui,
            product_class=product_class,
            version=package.version,
        )
        task = await acs.download_firmware(phone.acs_device_id, file_name)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"GenieACS error: {exc}")

    await write_audit_log(
        db=db,
        action="phone.push_firmware",
        tenant_id=phone.tenant_id,
        user_id=current_user.id,
        resource_type="phone",
        resource_id=phone.id,
        ip_address=get_client_ip(request),
        details={"acs_device_id": phone.acs_device_id, "file": file_name, "package": package.name},
    )

    return {"message": "Firmware push queued", "file": file_name, "package": package.name, "task": task}
