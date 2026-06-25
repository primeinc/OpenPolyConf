"""
Provisioning service — orchestrates XML generation, config versioning, and audit logging.
"""
from __future__ import annotations
import hashlib
import logging
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.encryption import decrypt_sip_password
from app.services.secret_store import get_or_create_secret
from app.models.blf_entry import BLFEntry
from app.models.config_revision import ConfigRevision
from app.models.phone import Phone
from app.models.soft_key import SoftKey
from app.models.speed_dial import SpeedDial
from app.models.template import Template
from app.models.tenant import Tenant
from app.services.audit import write_audit_log
from app.services.template_merger import resolve_template
from app.services.xml_generator import get_xml_generator

logger = logging.getLogger(__name__)
settings = get_settings()


async def _get_next_revision_number(db: AsyncSession, phone_id: UUID) -> int:
    """Get the next revision number for a phone."""
    # Note: FOR UPDATE cannot be used with aggregate functions in PostgreSQL.
    # We get the max revision number from a subquery instead.
    result = await db.execute(
        select(func.max(ConfigRevision.revision_number))
        .where(ConfigRevision.phone_id == phone_id)
    )
    last = result.scalar()
    return (last or 0) + 1


async def _get_last_xml_sha256(db: AsyncSession, phone_id: UUID) -> Optional[str]:
    result = await db.execute(
        select(ConfigRevision.xml_sha256)
        .where(ConfigRevision.phone_id == phone_id)
        .order_by(ConfigRevision.revision_number.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()


async def provision_phone(
    db: AsyncSession,
    phone: Phone,
    requesting_user_id: Optional[UUID] = None,
    ip_address: Optional[str] = None,
    force_revision: bool = False,
    base_url: Optional[str] = None,
) -> str:
    """
    Generate (or retrieve cached) provisioning XML for a phone.
    Creates a new ConfigRevision if the rendered XML differs from the last revision.
    Returns the XML string.
    """
    settings = get_settings()
    tenant: Tenant = phone.tenant  # type: ignore[assignment]

    # Resolve merged template config
    merged_config = await resolve_template(db, phone.template_id)

    # Merge tenant SIP defaults into config
    config = {
        "default_registrar": tenant.default_sip_server or "",
        "default_proxy": tenant.default_sip_server or "",
        "sip_transport": tenant.default_transport,
        "sip_proxy_port": tenant.default_sip_port,
        "sip_registrar_port": tenant.default_sip_port,
        **merged_config,
    }

    # Per-phone config overrides win over template config
    if phone.config_overrides:
        config.update(phone.config_overrides)

    # Decrypt SIP password (plaintext only in memory, never logged)
    sip_password_plaintext = decrypt_sip_password(phone.sip_password_enc) if phone.sip_password_enc else ""

    # Load BLF entries
    blf_result = await db.execute(
        select(BLFEntry)
        .where(BLFEntry.phone_id == phone.id)
        .order_by(BLFEntry.slot_index)
    )
    blf_entries = list(blf_result.scalars().all())

    # Load speed dials
    sd_result = await db.execute(
        select(SpeedDial)
        .where(SpeedDial.phone_id == phone.id)
        .order_by(SpeedDial.position)
    )
    speed_dials = list(sd_result.scalars().all())

    # Load soft keys (EFK)
    sk_result = await db.execute(
        select(SoftKey)
        .where(SoftKey.phone_id == phone.id)
        .order_by(SoftKey.slot_index)
    )
    soft_key_entries = list(sk_result.scalars().all())

    # Derive the provisioning server URL.
    # DOMAIN setting always wins — it is the externally-reachable address phones use.
    # request.base_url can be "http://backend:8000" when called from inside Docker,
    # which the phone cannot reach. Only fall back to base_url when DOMAIN is not
    # explicitly configured (i.e. still the default "localhost").
    _domain = getattr(settings, "domain", "localhost")
    if _domain and _domain != "localhost":
        _scheme_host = f"http://{_domain}"
    elif base_url:
        _scheme_host = base_url.rstrip("/")
    else:
        _scheme_host = "http://localhost"
    boot_server = config.get("boot_server", f"{_scheme_host}/polycom/{tenant.slug}")

    # prov_password is not injected — template defaults to "polycom".
    # VVX phones reject values longer than 32 chars for device.prov.password, and
    # provisioning is open (MAC-based URL, no server-side auth), so no secret needed.
    acs_shared_password = await get_or_create_secret(db, "acs_shared_password")

    # Inject provisioning credentials into config so the template renders them
    config.setdefault("prov_user", "polycom")

    # Decrypt per-phone CPE password; generate one if this is an older phone record
    if phone.acs_cpe_password_enc:
        cpe_password = decrypt_sip_password(phone.acs_cpe_password_enc)
    else:
        import secrets as _secrets
        from app.core.encryption import encrypt_sip_password
        cpe_password = _secrets.token_urlsafe(24)
        phone.acs_cpe_password_enc = encrypt_sip_password(cpe_password)
        await db.flush()

    config["tr069_cpe_username"] = config.get("tr069_cpe_username", "PlcmSpip")
    config["tr069_cpe_password"] = cpe_password

    # Get current revision number for rendering
    rev_result = await db.execute(
        select(func.max(ConfigRevision.revision_number))
        .where(ConfigRevision.phone_id == phone.id)
    )
    current_rev = (rev_result.scalar() or 0)

    generator = get_xml_generator()
    xml_content = generator.render_device_config(
        phone=phone,
        tenant=tenant,
        merged_config=config,
        blf_entries=blf_entries,
        speed_dials=speed_dials,
        soft_keys=soft_key_entries,
        sip_password_plaintext=sip_password_plaintext,
        revision_number=current_rev + 1,
        boot_server=boot_server,
        acs_url=getattr(settings, "genieacs_cwmp_url", ""),
        acs_username=getattr(settings, "genieacs_username", "admin"),
        acs_password=acs_shared_password,
        firmware_url="",
    )

    # SHA256 deduplication — only create revision if content changed
    new_sha256 = hashlib.sha256(xml_content.encode()).hexdigest()
    last_sha256 = await _get_last_xml_sha256(db, phone.id)

    if force_revision or new_sha256 != last_sha256:
        next_rev = await _get_next_revision_number(db, phone.id)
        revision = ConfigRevision(
            phone_id=phone.id,
            tenant_id=phone.tenant_id,
            revision_number=next_rev,
            xml_content=xml_content,
            config_snapshot=config,
            xml_sha256=new_sha256,
            created_by=requesting_user_id,
            change_summary="Auto-generated on provision request",
        )
        db.add(revision)

        # Update phone provision stats
        phone.last_provision_at = datetime.now(tz=timezone.utc)
        phone.provision_count = (phone.provision_count or 0) + 1
        if phone.status == "Discovered" or phone.status == "Staged":
            phone.status = "Provisioned"

        await db.flush()

        # Prune old revisions
        await _prune_old_revisions(db, phone.id)

    # Audit log
    await write_audit_log(
        db=db,
        action="phone.provision",
        tenant_id=phone.tenant_id,
        user_id=requesting_user_id,
        resource_type="phone",
        resource_id=phone.id,
        details={"mac_address": phone.mac_address, "sha256": new_sha256},
        ip_address=ip_address,
    )

    return xml_content


async def _prune_old_revisions(db: AsyncSession, phone_id: UUID) -> None:
    """Delete revisions older than max_revisions_per_phone."""
    max_revisions = get_settings().max_revisions_per_phone
    result = await db.execute(
        select(ConfigRevision.id)
        .where(ConfigRevision.phone_id == phone_id)
        .order_by(ConfigRevision.revision_number.desc())
        .offset(max_revisions)
    )
    old_ids = [row[0] for row in result.fetchall()]
    if old_ids:
        for old_id in old_ids:
            rev = await db.get(ConfigRevision, old_id)
            if rev:
                await db.delete(rev)
        await db.flush()


async def get_revision_diff(
    db: AsyncSession,
    phone_id: UUID,
    revision_a: int,
    revision_b: int,
) -> dict:
    """Compute unified diff between two config revisions."""
    import difflib

    async def get_rev(rev_num: int) -> Optional[ConfigRevision]:
        r = await db.execute(
            select(ConfigRevision)
            .where(ConfigRevision.phone_id == phone_id)
            .where(ConfigRevision.revision_number == rev_num)
        )
        return r.scalar_one_or_none()

    rev_a = await get_rev(revision_a)
    rev_b = await get_rev(revision_b)

    if not rev_a or not rev_b:
        raise ValueError(f"Revision not found: a={revision_a}, b={revision_b}")

    lines_a = rev_a.xml_content.splitlines(keepends=True)
    lines_b = rev_b.xml_content.splitlines(keepends=True)

    diff = list(difflib.unified_diff(
        lines_a,
        lines_b,
        fromfile=f"revision-{revision_a}",
        tofile=f"revision-{revision_b}",
        lineterm="",
    ))
    diff_text = "\n".join(diff)
    added = sum(1 for l in diff if l.startswith("+") and not l.startswith("+++"))
    removed = sum(1 for l in diff if l.startswith("-") and not l.startswith("---"))

    return {
        "revision_a": revision_a,
        "revision_b": revision_b,
        "diff_text": diff_text,
        "added_lines": added,
        "removed_lines": removed,
    }


async def rollback_to_revision(
    db: AsyncSession,
    phone: Phone,
    revision_number: int,
    requesting_user_id: Optional[UUID] = None,
    change_summary: Optional[str] = None,
) -> str:
    """
    Restore a phone's config to a historical revision.
    Creates a new revision with the historical XML content.
    """
    result = await db.execute(
        select(ConfigRevision)
        .where(ConfigRevision.phone_id == phone.id)
        .where(ConfigRevision.revision_number == revision_number)
    )
    historical = result.scalar_one_or_none()
    if not historical:
        raise ValueError(f"Revision {revision_number} not found for phone {phone.id}")

    # Apply historical config snapshot back to phone
    if historical.config_snapshot:
        snap = historical.config_snapshot
        # Update phone SIP fields from snapshot if present
        if "sip_user" in snap:
            phone.sip_user = snap["sip_user"]
        if "sip_domain" in snap:
            phone.sip_domain = snap["sip_domain"]
        if "sip_port" in snap:
            phone.sip_port = snap["sip_port"]
        if "sip_transport" in snap:
            phone.sip_transport = snap["sip_transport"]

    # Create new revision with historical XML
    next_rev = await _get_next_revision_number(db, phone.id)
    new_revision = ConfigRevision(
        phone_id=phone.id,
        tenant_id=phone.tenant_id,
        revision_number=next_rev,
        xml_content=historical.xml_content,
        config_snapshot=historical.config_snapshot,
        xml_sha256=historical.xml_sha256,
        created_by=requesting_user_id,
        change_summary=change_summary or f"Rollback to revision {revision_number}",
    )
    db.add(new_revision)

    phone.last_provision_at = datetime.now(tz=timezone.utc)
    await db.flush()

    await write_audit_log(
        db=db,
        action="phone.config.rollback",
        tenant_id=phone.tenant_id,
        user_id=requesting_user_id,
        resource_type="phone",
        resource_id=phone.id,
        details={"rolled_back_to": revision_number, "new_revision": next_rev},
    )

    return historical.xml_content
