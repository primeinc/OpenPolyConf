"""
Bulk CSV import service for phones.
Supports dry-run mode (validate only) and commit mode (insert with full rollback on error).
"""
from __future__ import annotations
import csv
import io
import logging
from typing import Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.encryption import encrypt_sip_password
from app.models.blf_entry import BLFEntry
from app.models.phone import Phone
from app.schemas.phone import BulkImportRow, BulkImportResult, BulkImportRowError, normalize_mac

logger = logging.getLogger(__name__)

EXPECTED_COLUMNS = {
    "mac_address", "model", "sip_user", "sip_password", "sip_domain",
}
OPTIONAL_COLUMNS = {
    "display_name", "extension", "sip_port", "sip_transport",
    "blf_1", "blf_2", "blf_3", "blf_4", "blf_5",
    "blf_6", "blf_7", "blf_8", "blf_9", "blf_10",
}


async def import_phones_from_csv(
    db: AsyncSession,
    csv_content: str | bytes,
    tenant_id: UUID,
    dry_run: bool = True,
    requesting_user_id: Optional[UUID] = None,
) -> BulkImportResult:
    """
    Parse a CSV string/bytes and import phones for a tenant.

    In dry_run=True mode: validate all rows, return errors, make NO DB changes.
    In dry_run=False mode: import all valid rows in one transaction; if any DB error
    occurs, the entire import is rolled back.
    """
    if isinstance(csv_content, bytes):
        csv_content = csv_content.decode("utf-8-sig")  # handle BOM

    reader = csv.DictReader(io.StringIO(csv_content))
    rows = list(reader)
    total_rows = len(rows)

    errors: list[BulkImportRowError] = []
    valid_rows: list[BulkImportRow] = []
    seen_macs: set[str] = set()

    for row_idx, raw_row in enumerate(rows, start=2):  # row 1 = header
        row_errors: list[str] = []
        raw_mac = raw_row.get("mac_address", "").strip()

        # Validate required columns
        for col in EXPECTED_COLUMNS:
            if not raw_row.get(col, "").strip():
                row_errors.append(f"Missing required field: {col}")

        if row_errors:
            errors.append(BulkImportRowError(row=row_idx, mac_address=raw_mac or None, errors=row_errors))
            continue

        # Validate MAC
        try:
            normalized_mac = normalize_mac(raw_mac)
        except ValueError as e:
            errors.append(BulkImportRowError(row=row_idx, mac_address=raw_mac, errors=[str(e)]))
            continue

        # Check for duplicates within the CSV itself
        if normalized_mac in seen_macs:
            errors.append(BulkImportRowError(row=row_idx, mac_address=normalized_mac, errors=["Duplicate MAC address in CSV"]))
            continue
        seen_macs.add(normalized_mac)

        # Validate model
        allowed_models = {"VVX250", "VVX350", "VVX410", "VVX450", "VVX501", "VVX601"}
        model = raw_row.get("model", "").strip()
        if model not in allowed_models:
            errors.append(BulkImportRowError(row=row_idx, mac_address=normalized_mac, errors=[f"Invalid model: {model!r}. Must be one of {allowed_models}"]))
            continue

        # Parse optional BLF slots
        blf_fields = {f"blf_{i}": raw_row.get(f"blf_{i}", "").strip() or None for i in range(1, 11)}

        try:
            import_row = BulkImportRow(
                mac_address=normalized_mac,
                model=model,
                display_name=raw_row.get("display_name", "").strip() or None,
                extension=raw_row.get("extension", "").strip() or None,
                sip_user=raw_row.get("sip_user", "").strip(),
                sip_password=raw_row.get("sip_password", "").strip(),
                sip_domain=raw_row.get("sip_domain", "").strip(),
                sip_port=int(raw_row.get("sip_port", "5060") or "5060"),
                sip_transport=(raw_row.get("sip_transport", "UDP") or "UDP").upper(),
                **blf_fields,
            )
            valid_rows.append(import_row)
        except Exception as e:
            errors.append(BulkImportRowError(row=row_idx, mac_address=normalized_mac, errors=[str(e)]))

    if dry_run:
        return BulkImportResult(
            total_rows=total_rows,
            valid_rows=len(valid_rows),
            invalid_rows=len(errors),
            errors=errors,
            imported_count=0,
            dry_run=True,
        )

    # --- Commit mode ---
    imported_count = 0
    try:
        for import_row in valid_rows:
            # Check for existing MAC in DB
            existing = await db.execute(
                select(Phone).where(Phone.mac_address == import_row.mac_address)
            )
            if existing.scalar_one_or_none() is not None:
                errors.append(BulkImportRowError(
                    row=0,
                    mac_address=import_row.mac_address,
                    errors=["MAC address already exists in database"],
                ))
                continue

            encrypted_password = encrypt_sip_password(import_row.sip_password)

            phone = Phone(
                tenant_id=tenant_id,
                mac_address=import_row.mac_address,
                model=import_row.model,
                display_name=import_row.display_name,
                extension=import_row.extension,
                sip_user=import_row.sip_user,
                sip_password_enc=encrypted_password,
                sip_domain=import_row.sip_domain,
                sip_port=import_row.sip_port,
                sip_transport=import_row.sip_transport,
                status="Staged",
            )
            db.add(phone)
            await db.flush()  # get phone.id

            # Add BLF entries
            for slot_idx, blf_attr in enumerate(
                [import_row.blf_1, import_row.blf_2, import_row.blf_3, import_row.blf_4,
                 import_row.blf_5, import_row.blf_6, import_row.blf_7, import_row.blf_8,
                 import_row.blf_9, import_row.blf_10]
            ):
                if blf_attr:
                    blf = BLFEntry(
                        phone_id=phone.id,
                        tenant_id=tenant_id,
                        slot_index=slot_idx,
                        label=blf_attr,
                        target_uri=blf_attr,
                        type="BLF",
                    )
                    db.add(blf)

            imported_count += 1

        if errors:
            # Don't commit if any row had a DB-level error
            await db.rollback()
            return BulkImportResult(
                total_rows=total_rows,
                valid_rows=len(valid_rows),
                invalid_rows=len(errors),
                errors=errors,
                imported_count=0,
                dry_run=False,
            )

        await db.flush()

    except Exception as exc:
        await db.rollback()
        logger.error("Bulk import transaction failed: %s", exc)
        raise

    return BulkImportResult(
        total_rows=total_rows,
        valid_rows=len(valid_rows),
        invalid_rows=len(errors),
        errors=errors,
        imported_count=imported_count,
        dry_run=False,
    )
