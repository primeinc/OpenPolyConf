"""
Firmware package management — upload Poly VVX split-firmware ZIP packages.

One package (sip.ld + sip.ver + *.sip.ld) is assigned per tenant.
All phones in the tenant automatically pull firmware on next provisioning resync.
"""
import logging
import tempfile
from pathlib import Path
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, status
from sqlalchemy import select

from app.api.v1.deps import CurrentUser, DB, require_role
from app.core.config import get_settings
from app.core.rbac import Role
from app.models.firmware_package import FirmwarePackage
from app.schemas.firmware_package import FirmwarePackageRead, FirmwarePackageUpdate
from app.services.firmware_package import (
    extract_firmware_zip,
    get_package_dir,
    delete_package_files,
    list_package_files,
)

logger = logging.getLogger(__name__)
router = APIRouter(tags=["firmware-packages"])


@router.get("", response_model=list[FirmwarePackageRead])
async def list_firmware_packages(db: DB, current_user: CurrentUser):
    result = await db.execute(
        select(FirmwarePackage).order_by(FirmwarePackage.created_at.desc())
    )
    return result.scalars().all()


@router.post("/upload", response_model=FirmwarePackageRead,
             dependencies=[Depends(require_role(Role.GLOBAL_ADMIN))])
async def upload_firmware_package(
    db: DB,
    current_user: CurrentUser,
    file: UploadFile = File(...),
    name: str = Form(...),
    version: str = Form(...),
    notes: Optional[str] = Form(None),
):
    settings = get_settings()

    if not file.filename or not file.filename.lower().endswith(".zip"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Firmware package must be a .zip file",
        )

    # Create the DB record first to get an ID for the storage directory
    package = FirmwarePackage(
        name=name,
        version=version,
        notes=notes,
        storage_path="",  # set after extraction
        uploaded_by=current_user.id,
    )
    db.add(package)
    await db.flush()  # get the ID

    pkg_dir = get_package_dir(settings.firmware_dir, package.id)
    storage_path = str(Path("packages") / str(package.id))
    package.storage_path = storage_path

    # Write upload to a temp file then extract
    try:
        content = await file.read()
        with tempfile.NamedTemporaryFile(suffix=".zip", delete=False) as tmp:
            tmp.write(content)
            tmp_path = Path(tmp.name)

        stats = extract_firmware_zip(tmp_path, pkg_dir)
        # Keep the original ZIP for possible re-extraction (copy across device boundary)
        import shutil
        zip_dest = pkg_dir / "original.zip"
        shutil.copy2(tmp_path, zip_dest)
        tmp_path.unlink(missing_ok=True)

        package.bootstrap_cfg_exists = stats["bootstrap_cfg_exists"]
        package.sip_ld_exists = stats["sip_ld_exists"]
        package.sip_ver_exists = stats["sip_ver_exists"]
        package.file_count = stats["file_count"]
        package.zip_size = len(content)

        await db.commit()
        await db.refresh(package)

        logger.info(
            "Firmware package uploaded: id=%s version=%s files=%d",
            package.id, version, stats["file_count"],
        )
        return package

    except Exception as exc:
        await db.rollback()
        delete_package_files(settings.firmware_dir, package.id)
        logger.error("Firmware package upload failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to extract firmware package: {exc}",
        )


@router.get("/{package_id}/files")
async def list_package_file_list(
    package_id: UUID,
    db: DB,
    current_user: CurrentUser,
):
    settings = get_settings()
    result = await db.execute(select(FirmwarePackage).where(FirmwarePackage.id == package_id))
    pkg = result.scalar_one_or_none()
    if not pkg:
        raise HTTPException(status_code=404, detail="Package not found")
    return {"files": list_package_files(settings.firmware_dir, package_id)}


@router.put("/{package_id}", response_model=FirmwarePackageRead,
            dependencies=[Depends(require_role(Role.GLOBAL_ADMIN))])
async def update_firmware_package(
    package_id: UUID,
    body: FirmwarePackageUpdate,
    db: DB,
    current_user: CurrentUser,
):
    result = await db.execute(select(FirmwarePackage).where(FirmwarePackage.id == package_id))
    pkg = result.scalar_one_or_none()
    if not pkg:
        raise HTTPException(status_code=404, detail="Package not found")

    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(pkg, field, value)

    await db.commit()
    await db.refresh(pkg)
    return pkg


@router.delete("/{package_id}", status_code=status.HTTP_204_NO_CONTENT,
               dependencies=[Depends(require_role(Role.GLOBAL_ADMIN))])
async def delete_firmware_package(
    package_id: UUID,
    db: DB,
    current_user: CurrentUser,
):
    settings = get_settings()
    result = await db.execute(select(FirmwarePackage).where(FirmwarePackage.id == package_id))
    pkg = result.scalar_one_or_none()
    if not pkg:
        raise HTTPException(status_code=404, detail="Package not found")

    delete_package_files(settings.firmware_dir, package_id)
    await db.delete(pkg)
    await db.commit()
