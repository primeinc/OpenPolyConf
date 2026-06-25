"""
Firmware management service.
Stores firmware packages to ./data/firmware/{model}/{version}/ on local filesystem.
Supports single-file uploads (sip.ld) and full ZIP package uploads.
"""
from __future__ import annotations
import hashlib
import io
import logging
import os
import zipfile
from pathlib import Path
from typing import Optional
from uuid import UUID

import aiofiles
from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.firmware import Firmware
from app.services.audit import write_audit_log

logger = logging.getLogger(__name__)

# Files from Polycom firmware package that we want to serve
_KEEP_EXTENSIONS = {".ld", ".ver", ".cfg", ".xml", ".wav", ".xsd"}


async def upload_firmware(
    db: AsyncSession,
    file: UploadFile,
    model: str,
    version: str,
    tenant_id: Optional[UUID],
    uploaded_by: Optional[UUID],
    ip_address: Optional[str] = None,
) -> Firmware:
    """
    Save an uploaded firmware file or ZIP package to disk and create a DB record.
    - Single file: saved directly (sip.ld, sip.ver, etc.)
    - ZIP package: extracted to {model}/{version}/ directory; sip.ld is the primary file.
    """
    settings = get_settings()
    filename = file.filename or f"{model}-{version}.ld"
    is_zip = filename.lower().endswith(".zip")

    # Read full content into memory (firmware packages are typically <200MB)
    content = await file.read()

    if is_zip:
        return await _upload_zip(
            db=db,
            content=content,
            model=model,
            version=version,
            tenant_id=tenant_id,
            uploaded_by=uploaded_by,
            ip_address=ip_address,
        )
    else:
        return await _upload_single(
            db=db,
            content=content,
            filename=filename,
            model=model,
            version=version,
            tenant_id=tenant_id,
            uploaded_by=uploaded_by,
            ip_address=ip_address,
        )


async def _upload_single(
    db: AsyncSession,
    content: bytes,
    filename: str,
    model: str,
    version: str,
    tenant_id: Optional[UUID],
    uploaded_by: Optional[UUID],
    ip_address: Optional[str] = None,
) -> Firmware:
    settings = get_settings()
    firmware_dir = Path(settings.firmware_dir) / model / version
    firmware_dir.mkdir(parents=True, exist_ok=True)

    safe_filename = os.path.basename(filename)
    file_path = firmware_dir / safe_filename

    async with aiofiles.open(file_path, "wb") as f:
        await f.write(content)

    sha256 = hashlib.sha256(content).hexdigest()
    relative_path = str(file_path.relative_to(settings.firmware_dir))

    return await _create_firmware_record(
        db=db,
        model=model,
        version=version,
        filename=safe_filename,
        relative_path=relative_path,
        file_size=len(content),
        sha256=sha256,
        tenant_id=tenant_id,
        uploaded_by=uploaded_by,
        ip_address=ip_address,
    )


async def _upload_zip(
    db: AsyncSession,
    content: bytes,
    model: str,
    version: str,
    tenant_id: Optional[UUID],
    uploaded_by: Optional[UUID],
    ip_address: Optional[str] = None,
) -> Firmware:
    settings = get_settings()
    extract_dir = Path(settings.firmware_dir) / model / version
    extract_dir.mkdir(parents=True, exist_ok=True)

    primary_file: Optional[Path] = None
    primary_sha256 = ""
    primary_size = 0

    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        for member in zf.infolist():
            if member.is_dir():
                continue
            # Only extract files with useful extensions
            member_path = Path(member.filename)
            if member_path.suffix.lower() not in _KEEP_EXTENSIONS:
                continue

            # Flatten Config/ and VVXLocalization/ subdirs into the extract dir
            # e.g. Config/sip-basic.cfg → extract_dir/sip-basic.cfg
            dest = extract_dir / member_path.name
            dest.parent.mkdir(parents=True, exist_ok=True)

            file_bytes = zf.read(member.filename)
            async with aiofiles.open(dest, "wb") as f:
                await f.write(file_bytes)

            # Track the primary firmware binary (sip.ld)
            if member_path.name.lower() == "sip.ld":
                primary_file = dest
                primary_sha256 = hashlib.sha256(file_bytes).hexdigest()
                primary_size = len(file_bytes)

            logger.debug("Extracted firmware file: %s → %s", member.filename, dest)

    if primary_file is None:
        # Fall back to first .ld file found
        ld_files = list(extract_dir.glob("*.ld"))
        if ld_files:
            primary_file = ld_files[0]
            data = primary_file.read_bytes()
            primary_sha256 = hashlib.sha256(data).hexdigest()
            primary_size = len(data)
        else:
            raise ValueError("No .ld firmware binary found in ZIP package")

    relative_path = str(primary_file.relative_to(settings.firmware_dir))
    logger.info(
        "Firmware ZIP extracted: model=%s version=%s dir=%s primary=%s",
        model, version, extract_dir, primary_file.name,
    )

    return await _create_firmware_record(
        db=db,
        model=model,
        version=version,
        filename=primary_file.name,
        relative_path=relative_path,
        file_size=primary_size,
        sha256=primary_sha256,
        tenant_id=tenant_id,
        uploaded_by=uploaded_by,
        ip_address=ip_address,
    )


async def _create_firmware_record(
    db: AsyncSession,
    model: str,
    version: str,
    filename: str,
    relative_path: str,
    file_size: int,
    sha256: str,
    tenant_id: Optional[UUID],
    uploaded_by: Optional[UUID],
    ip_address: Optional[str] = None,
) -> Firmware:
    firmware = Firmware(
        tenant_id=tenant_id,
        model=model,
        version=version,
        filename=filename,
        file_path=relative_path,
        file_size=file_size,
        sha256=sha256,
        is_active=True,
        uploaded_by=uploaded_by,
    )
    db.add(firmware)
    await db.flush()

    await write_audit_log(
        db=db,
        action="firmware.upload",
        tenant_id=tenant_id,
        user_id=uploaded_by,
        resource_type="firmware",
        resource_id=firmware.id,
        details={"model": model, "version": version, "filename": filename, "sha256": sha256, "size": file_size},
        ip_address=ip_address,
    )

    return firmware


async def delete_firmware(
    db: AsyncSession,
    firmware: Firmware,
    requesting_user_id: Optional[UUID] = None,
) -> None:
    """Delete firmware file from disk and remove DB record."""
    settings = get_settings()
    full_path = Path(settings.firmware_dir) / firmware.file_path

    if full_path.exists():
        full_path.unlink()
        logger.info("Deleted firmware file: %s", full_path)

    await write_audit_log(
        db=db,
        action="firmware.delete",
        tenant_id=firmware.tenant_id,
        user_id=requesting_user_id,
        resource_type="firmware",
        resource_id=firmware.id,
        details={"model": firmware.model, "version": firmware.version},
    )

    await db.delete(firmware)
    await db.flush()


def get_firmware_url(firmware: Firmware, base_url: str) -> str:
    """Generate the public URL for a firmware file (served by genieacs-fs or backend)."""
    return f"{base_url.rstrip('/')}/firmware/{firmware.model}/{firmware.filename}"
