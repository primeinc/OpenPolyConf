"""
Provisioning endpoints — open, no auth required.
Polycom VVX phones connect directly to these URLs to retrieve their configuration.

Security model: MAC-based URLs + private network. No auth on provisioning so
phones can bootstrap without a chicken-and-egg credential problem.

Provisioning flow:
  1. Phone fetches 000000000000.cfg  → points to sip.ld + site.cfg + sip.cfg + $PN.cfg
  2. Phone fetches sip.ld            → firmware descriptor (from tenant's firmware package)
  3. Phone fetches sip.ver           → firmware version/model mapping
  4. Phone self-selects model image and downloads if newer
  5. Phone fetches site.cfg          → global: NTP, provisioning, features, TR-069
  6. Phone fetches sip.cfg           → global: SIP transport, codecs
  7. Phone fetches {MAC}.cfg         → phone-specific: SIP creds, BLF, speed dials
"""
import logging
from pathlib import Path
from xml.etree import ElementTree

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import Response, FileResponse
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.api.v1.deps import CurrentUser, DB, get_client_ip
from app.core.config import get_settings
from app.core.rbac import Role
from app.db.session import AsyncSessionLocal
from app.models.phone import Phone
from app.models.tenant import Tenant
from app.schemas.phone import normalize_mac
from app.services.firmware_package import get_package_dir, resolve_vvx_firmware_map
from app.services.provisioning import provision_phone
from app.services.xml_generator import get_xml_generator

logger = logging.getLogger(__name__)
router = APIRouter(tags=["provisioning"])



def _build_boot_server(request: Request, tenant_slug: str, settings) -> str:
    """Build the externally-reachable provisioning base URL for a tenant."""
    domain = getattr(settings, "domain", "localhost")
    if domain and domain != "localhost":
        return f"http://{domain}/polycom/{tenant_slug}"
    base = str(request.base_url).rstrip("/")
    return f"{base}/polycom/{tenant_slug}"


async def _load_tenant(tenant_slug: str) -> Tenant:
    """Load and validate a tenant by slug, with firmware_package eager loaded."""
    from app.db.session import AsyncSessionLocal
    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(Tenant)
            .options(selectinload(Tenant.firmware_package))
            .where(Tenant.slug == tenant_slug)
        )
        tenant = result.scalar_one_or_none()
    if not tenant or not tenant.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
    return tenant


# ---------------------------------------------------------------------------
# 000000000000.cfg — master bootstrap
# Serve the vendor's extracted file but patch CONFIG_FILES so phones load
# our provisioning chain: site.cfg → sip.cfg → $PN.cfg
# ---------------------------------------------------------------------------

_CONFIG_FILES_VALUE = "site.cfg,sip.cfg,$PN.cfg"


def _patch_bootstrap(raw_xml: bytes, vvx_map: dict[str, str]) -> bytes:
    """
    Patch the vendor's 000000000000.cfg:

    1. Set CONFIG_FILES on the root APPLICATION element so phones load our
       provisioning chain (site.cfg → sip.cfg → $PN.cfg).

    2. When the package uses per-model 3111-xxxxx-001.sip.ld firmware files
       (UCS 6.4.x split format), update every APPLICATION_VVXxxx child element's
       APP_FILE_PATH_VVXxxx attribute to the correct file. Also add entries for
       VVX models that are missing from the vendor's file (e.g. VVX 250/350/450
       which weren't in older 000000000000.cfg templates).

    Falls back to raw bytes on XML parse error.
    """
    try:
        text = raw_xml.decode("utf-8", errors="replace")
        root = ElementTree.fromstring(text)

        app = root if root.tag == "APPLICATION" else root.find("APPLICATION")
        if app is None:
            return raw_xml

        # ── Patch root CONFIG_FILES; clear root APP_FILE_PATH for split packages ─
        app.set("CONFIG_FILES", _CONFIG_FILES_VALUE)
        if vvx_map:
            # 6.4.x split package — each model has its own APP_FILE_PATH_VVXxxx;
            # root APP_FILE_PATH must be empty or phones may try to load a non-existent sip.ld
            app.set("APP_FILE_PATH", "")

        # ── Per-model firmware patching (6.4.x split packages only) ───────────
        if vvx_map:
            # Update existing APPLICATION_VVXxxx children
            existing_models: set[str] = set()
            for child in app:
                # Element tag is like APPLICATION_VVX410
                if not child.tag.startswith("APPLICATION_VVX"):
                    continue
                model = child.tag[len("APPLICATION_"):]   # e.g. "VVX410"
                existing_models.add(model)
                if model in vvx_map:
                    fw_file = vvx_map[model]
                    child.set(f"APP_FILE_PATH_{model}", fw_file)
                    # Preserve CONFIG_FILES_VVXxxx as empty — phones inherit root CONFIG_FILES
                    child.set(f"CONFIG_FILES_{model}", "")

            # Add APPLICATION_VVXxxx entries for models not in vendor's file
            for model, fw_file in sorted(vvx_map.items()):
                if model not in existing_models:
                    child = ElementTree.SubElement(app, f"APPLICATION_{model}")
                    child.tail = "\n  "
                    child.set(f"APP_FILE_PATH_{model}", fw_file)
                    child.set(f"CONFIG_FILES_{model}", "")

            logger.info("Bootstrap patched with per-model firmware map: %s", vvx_map)

        patched = ElementTree.tostring(root, encoding="unicode", xml_declaration=False)
        decl = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        return (decl + patched).encode("utf-8")
    except ElementTree.ParseError as exc:
        logger.warning("Could not patch 000000000000.cfg: %s — serving raw", exc)
        return raw_xml


@router.get("/{tenant_slug}/000000000000.cfg")
async def get_bootstrap_config(tenant_slug: str, request: Request):
    """
    Serve the vendor's 000000000000.cfg from the tenant's firmware package,
    with CONFIG_FILES patched to load our provisioning chain.
    Falls back to a minimal generated file if no package is assigned.
    """
    settings = get_settings()
    tenant = await _load_tenant(tenant_slug)

    if tenant.firmware_package:
        pkg_dir = get_package_dir(settings.firmware_dir, tenant.firmware_package.id)
        vendor_file = pkg_dir / "000000000000.cfg"
        if vendor_file.exists():
            raw = vendor_file.read_bytes()
            vvx_map = resolve_vvx_firmware_map(pkg_dir)
            patched = _patch_bootstrap(raw, vvx_map)
            logger.info(
                "Bootstrap served (patched vendor): tenant=%s models=%d ip=%s",
                tenant_slug, len(vvx_map),
                request.client.host if request.client else "?",
            )
            return Response(content=patched, media_type="text/xml")

    # No package or no vendor bootstrap file — generate a minimal one
    boot_server = _build_boot_server(request, tenant_slug, settings)
    generator = get_xml_generator()
    xml = generator.render_master_config(tenant=tenant, boot_server=boot_server)
    logger.info("Bootstrap served (generated fallback): tenant=%s ip=%s",
                tenant_slug, request.client.host if request.client else "?")
    return Response(content=xml, media_type="text/xml")


# ---------------------------------------------------------------------------
# site.cfg — global tenant settings
# ---------------------------------------------------------------------------

@router.get("/{tenant_slug}/site.cfg")
async def get_site_config(tenant_slug: str, request: Request):
    """Global site config: NTP, provisioning server, features, TR-069."""
    from app.db.session import AsyncSessionLocal
    from app.services.template_merger import resolve_template

    settings = get_settings()
    tenant = await _load_tenant(tenant_slug)
    boot_server = _build_boot_server(request, tenant_slug, settings)

    async with AsyncSessionLocal() as session:
        # Use tenant-level default template if it exists
        merged_config = await resolve_template(session, None)
        merged_config.update({
            "default_registrar": tenant.default_sip_server or "",
            "sip_transport": tenant.default_transport,
        })

    generator = get_xml_generator()
    xml = generator.render_site_config(
        tenant=tenant,
        merged_config=merged_config,
        boot_server=boot_server,
        acs_url=getattr(settings, "genieacs_cwmp_url", ""),
        acs_username=getattr(settings, "genieacs_username", "admin"),
        acs_password=getattr(settings, "genieacs_password", ""),
    )
    return Response(content=xml, media_type="text/xml")


# ---------------------------------------------------------------------------
# sip.cfg — global SIP transport + codec settings
# ---------------------------------------------------------------------------

@router.get("/{tenant_slug}/sip.cfg")
async def get_sip_config(tenant_slug: str, request: Request):
    """Global SIP config: transport, codecs, timers."""
    from app.db.session import AsyncSessionLocal
    from app.services.template_merger import resolve_template

    tenant = await _load_tenant(tenant_slug)

    async with AsyncSessionLocal() as session:
        merged_config = await resolve_template(session, None)
        merged_config.update({
            "sip_transport": tenant.default_transport,
        })

    generator = get_xml_generator()
    xml = generator.render_sip_config(tenant=tenant, merged_config=merged_config)
    return Response(content=xml, media_type="text/xml")


async def _serve_package_file(tenant_slug: str, filename: str) -> FileResponse:
    """Serve any file from the tenant's assigned firmware package directory.
    Supports subdirectory paths (e.g. languages/en.xml) while preventing traversal."""
    from app.db.session import AsyncSessionLocal
    settings = get_settings()

    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(Tenant)
            .options(selectinload(Tenant.firmware_package))
            .where(Tenant.slug == tenant_slug)
        )
        tenant = result.scalar_one_or_none()

    if not tenant or not tenant.is_active:
        raise HTTPException(status_code=404, detail="Tenant not found")
    if not tenant.firmware_package:
        raise HTTPException(status_code=404, detail="No firmware package assigned to this tenant")

    pkg_dir = get_package_dir(settings.firmware_dir, tenant.firmware_package.id)
    candidate = (pkg_dir / filename).resolve()

    # Prevent path traversal — resolved path must stay inside pkg_dir
    try:
        candidate.relative_to(pkg_dir.resolve())
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid path")

    if not candidate.exists() or not candidate.is_file():
        raise HTTPException(status_code=404, detail=f"File {filename!r} not in firmware package")

    return FileResponse(path=str(candidate), media_type="application/octet-stream",
                        filename=Path(filename).name)


# ---------------------------------------------------------------------------
# Per-device .cfg — SIP credentials, BLF, speed dials
# ---------------------------------------------------------------------------

async def _render_device_config(
    tenant_slug: str, mac: str, request: Request, source: str = "cfg",
) -> Response:
    from app.db.session import AsyncSessionLocal

    try:
        normalized_mac = normalize_mac(mac)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

    ip_address = request.client.host if request.client else "unknown"
    if fwd := request.headers.get("X-Forwarded-For"):
        ip_address = fwd.split(",")[0].strip()

    async with AsyncSessionLocal() as session:
        tenant_result = await session.execute(
            select(Tenant)
            .options(selectinload(Tenant.firmware_package))
            .where(Tenant.slug == tenant_slug)
        )
        tenant = tenant_result.scalar_one_or_none()

        if not tenant or not tenant.is_active:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")

        phone_result = await session.execute(
            select(Phone)
            .where(Phone.mac_address == normalized_mac)
            .where(Phone.tenant_id == tenant.id)
        )
        phone = phone_result.scalar_one_or_none()

        if not phone:
            logger.warning("Unknown MAC=%s tenant=%s ip=%s", normalized_mac, tenant_slug, ip_address)
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Phone not found")

        if not phone.is_active:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Phone is deactivated")

        phone.tenant = tenant  # type: ignore[assignment]

        try:
            xml_content = await provision_phone(
                db=session,
                phone=phone,
                requesting_user_id=None,
                ip_address=ip_address,
                force_revision=False,
                base_url=str(request.base_url).rstrip("/"),
            )
            await session.commit()
        except Exception as exc:
            await session.rollback()
            logger.error("Provisioning failed: MAC=%s tenant=%s: %s", normalized_mac, tenant_slug, exc)
            raise HTTPException(status_code=500, detail="Failed to generate device configuration")

    logger.info("Device config served: mac=%s tenant=%s source=%s ip=%s",
                normalized_mac, tenant_slug, source, ip_address)
    return Response(content=xml_content, media_type="text/xml")


@router.get("/{tenant_slug}/{mac}-phone.cfg")
async def get_device_phone_config(tenant_slug: str, mac: str, request: Request):
    return await _render_device_config(tenant_slug, mac, request, source="phone")


@router.get("/{tenant_slug}/{mac}-web.cfg")
async def get_device_web_config(tenant_slug: str, mac: str, request: Request):
    return await _render_device_config(tenant_slug, mac, request, source="web")


@router.get("/{tenant_slug}/{mac}.cfg")
async def get_device_config(tenant_slug: str, mac: str, request: Request):
    return await _render_device_config(tenant_slug, mac, request, source="cfg")


# ---------------------------------------------------------------------------
# Catch-all: serve any file from the tenant's firmware package
# sip_590.ld, sip.ld, sip.ver, 3111-46162-001.sip.ld, etc.
# ---------------------------------------------------------------------------

@router.get("/{tenant_slug}/{filename:path}")
async def serve_package_file(tenant_slug: str, filename: str):
    """
    Serve any file from the tenant's firmware package directory.
    Poly firmware packages are served as-is (opaque vendor artifacts).
    """
    return await _serve_package_file(tenant_slug, filename)


# ---------------------------------------------------------------------------
# Upload receiver (phones PUT boot logs back)
# ---------------------------------------------------------------------------

@router.put("/{tenant_slug}/{filename:path}")
async def receive_phone_upload(tenant_slug: str, filename: str, request: Request):
    ip = request.client.host if request.client else "?"
    body = await request.body()
    logger.info("Phone upload: tenant=%s file=%s ip=%s size=%d",
                tenant_slug, filename, ip, len(body))
    # Save boot/app logs for diagnostics
    if filename.endswith(("-boot.log", "-app.log", "-flash.log")):
        try:
            settings = get_settings()
            log_dir = Path(settings.FIRMWARE_DIR).parent / "phone_logs" / tenant_slug
            log_dir.mkdir(parents=True, exist_ok=True)
            log_path = log_dir / Path(filename).name
            log_path.write_bytes(body)
            logger.info("Saved phone log: %s", log_path)
        except Exception as exc:
            logger.warning("Could not save phone log %s: %s", filename, exc)
    return Response(status_code=200)


@router.head("/{tenant_slug}/{filename:path}")
async def head_phone_file(tenant_slug: str, filename: str):
    return Response(status_code=200)


# ---------------------------------------------------------------------------
# Authenticated preview
# ---------------------------------------------------------------------------

@router.get("/{tenant_slug}/{mac}/preview")
async def preview_device_config(
    tenant_slug: str, mac: str, request: Request, db: DB, current_user: CurrentUser,
):
    if current_user.role not in [
        Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value
    ]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    try:
        normalized_mac = normalize_mac(mac)
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Invalid MAC address: {mac!r}")

    tenant_result = await db.execute(
        select(Tenant)
        .options(selectinload(Tenant.firmware_package))
        .where(Tenant.slug == tenant_slug)
    )
    tenant = tenant_result.scalar_one_or_none()
    if not tenant or not tenant.is_active:
        raise HTTPException(status_code=404, detail="Tenant not found")

    if current_user.role != Role.GLOBAL_ADMIN.value and current_user.tenant_id != tenant.id:
        raise HTTPException(status_code=403, detail="Access denied")

    phone_result = await db.execute(
        select(Phone)
        .where(Phone.mac_address == normalized_mac)
        .where(Phone.tenant_id == tenant.id)
    )
    phone = phone_result.scalar_one_or_none()
    if not phone:
        raise HTTPException(status_code=404, detail=f"Phone '{normalized_mac}' not found")

    phone.tenant = tenant  # type: ignore[assignment]
    xml_content = await provision_phone(
        db=db,
        phone=phone,
        requesting_user_id=current_user.id,
        ip_address=get_client_ip(request),
        force_revision=False,
        base_url=str(request.base_url).rstrip("/"),
    )
    return Response(content=xml_content, media_type="text/xml")
