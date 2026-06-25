"""
ACS Sync Service — automatically discovers phones from GenieACS and creates
Phone records in the database for any device not yet tracked.

Runs on a schedule and can also be triggered manually via the API.
"""
from __future__ import annotations

import logging
import re
from typing import Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import AsyncSessionLocal
from app.models.phone import Phone
from app.models.tenant import Tenant
from app.services.genieacs_client import get_genieacs_client

logger = logging.getLogger(__name__)

# Polycom OUI prefixes — used to filter non-Polycom devices
POLYCOM_OUIS = {"0004F2", "64167F", "00E075"}

# Map GenieACS ProductClass → our model names
_MODEL_MAP: dict[str, str] = {
    "VVX-VVX_250": "VVX250",
    "VVX-VVX_350": "VVX350",
    "VVX-VVX_410": "VVX410",
    "VVX-VVX_450": "VVX450",
    "VVX-VVX_501": "VVX501",
    "VVX-VVX_601": "VVX601",
    "VVX250": "VVX250",
    "VVX350": "VVX350",
    "VVX410": "VVX410",
    "VVX450": "VVX450",
    "VVX501": "VVX501",
    "VVX601": "VVX601",
}
SUPPORTED_MODELS = set(_MODEL_MAP.values())


def _normalize_mac(raw: str) -> Optional[str]:
    """Strip separators, uppercase, validate 12 hex chars."""
    cleaned = re.sub(r"[:\-\.]", "", raw or "").upper()
    if re.fullmatch(r"[0-9A-F]{12}", cleaned):
        return cleaned
    return None


def _extract_mac(device: dict) -> Optional[str]:
    """Extract a normalized MAC from a GenieACS device record."""
    serial = (
        (device.get("DeviceID") or {}).get("SerialNumber")
        or (device.get("_deviceId") or {}).get("_SerialNumber")
        or ""
    )
    return _normalize_mac(serial)


def _extract_model(device: dict) -> str:
    """Map GenieACS ProductClass to our model string."""
    product_class = (
        (device.get("DeviceID") or {}).get("ProductClass")
        or (device.get("_deviceId") or {}).get("_ProductClass")
        or ""
    )
    # Try direct map first
    if product_class in _MODEL_MAP:
        return _MODEL_MAP[product_class]
    # Try regex match: "VVX-VVX_410" → "VVX410"
    m = re.search(r"VVX[_-]?(\d{3})", product_class, re.IGNORECASE)
    if m:
        candidate = f"VVX{m.group(1)}"
        if candidate in SUPPORTED_MODELS:
            return candidate
    return "VVX350"  # safe fallback


def _is_polycom(device: dict) -> bool:
    """Return True if this looks like a Polycom VVX device."""
    manufacturer = (
        (device.get("DeviceID") or {}).get("Manufacturer")
        or (device.get("_deviceId") or {}).get("_Manufacturer")
        or ""
    ).lower()
    if "polycom" in manufacturer or "poly" in manufacturer:
        return True
    # Check OUI prefix of serial/MAC
    mac = _extract_mac(device)
    if mac:
        oui = mac[:6].upper()
        if oui in POLYCOM_OUIS:
            return True
    return False


async def sync_acs_devices(
    tenant_id: Optional[UUID] = None,
) -> dict:
    """
    Fetch all devices from GenieACS and ensure each Polycom phone has a
    corresponding Phone record in the database.

    - Creates new records (status=Discovered) for unknown MACs.
    - Links acs_device_id to existing records where it wasn't set.
    - Returns a summary dict.

    If tenant_id is None, uses the first active tenant (GlobalAdmin context).
    """
    client = get_genieacs_client()

    try:
        devices = await client.get_devices()
    except Exception as exc:
        logger.warning("ACS sync: failed to reach GenieACS — %s", exc)
        return {"error": str(exc), "created": 0, "linked": 0, "skipped": 0}

    created = 0
    linked = 0
    skipped = 0

    async with AsyncSessionLocal() as db:
        # Resolve target tenant
        target_tenant_id = tenant_id
        if target_tenant_id is None:
            result = await db.execute(
                select(Tenant).where(Tenant.is_active == True).limit(1)  # noqa: E712
            )
            first_tenant = result.scalar_one_or_none()
            if not first_tenant:
                return {"error": "No active tenant found", "created": 0, "linked": 0, "skipped": 0}
            target_tenant_id = first_tenant.id

        for device in devices:
            if not _is_polycom(device):
                skipped += 1
                continue

            mac = _extract_mac(device)
            if not mac:
                skipped += 1
                continue

            acs_id: str = device.get("_id", "")
            model = _extract_model(device)

            # Check if phone already exists by MAC
            result = await db.execute(
                select(Phone).where(Phone.mac_address == mac)
            )
            existing = result.scalar_one_or_none()

            if existing:
                # Link acs_device_id if not already set
                if not existing.acs_device_id and acs_id:
                    existing.acs_device_id = acs_id
                    linked += 1
                    logger.info("ACS sync: linked acs_device_id=%s to phone %s", acs_id, mac)
                else:
                    skipped += 1
            else:
                # Create a new discovered phone record
                phone = Phone(
                    mac_address=mac,
                    model=model,
                    tenant_id=target_tenant_id,
                    status="Discovered",
                    acs_device_id=acs_id,
                    sip_user="",
                    sip_password_enc="",   # empty — must be configured before provisioning
                    sip_domain="",
                    is_active=True,
                )
                db.add(phone)
                created += 1
                logger.info("ACS sync: created phone record for MAC=%s model=%s", mac, model)

        try:
            await db.commit()
        except Exception as exc:
            await db.rollback()
            logger.error("ACS sync: DB commit failed — %s", exc)
            return {"error": str(exc), "created": 0, "linked": 0, "skipped": skipped}

    logger.info(
        "ACS sync complete: created=%d linked=%d skipped=%d",
        created, linked, skipped,
    )
    return {"created": created, "linked": linked, "skipped": skipped, "total_devices": len(devices)}
