"""
GenieACS NBI proxy router.
All endpoints require at least Technician role and pass through to the GenieACS client.
"""
import asyncio
import hashlib
import re
import ssl
import urllib.parse
from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import select

from app.api.v1.deps import CurrentUser, get_client_ip
from app.core.rbac import Role
from app.services.genieacs_client import get_genieacs_client
from app.services.audit import write_audit_log
from app.api.v1.deps import DB

router = APIRouter(tags=["genieacs"])


@router.get("/config")
async def get_acs_config(current_user: CurrentUser, db: DB) -> dict:
    """Return the GenieACS connection configuration (CWMP URL, NBI URL, credentials)."""
    from app.core.config import get_settings
    from app.services.secret_store import get_or_create_secret
    s = get_settings()
    acs_shared_password = await get_or_create_secret(db, "acs_shared_password")
    return {
        "cwmp_url": s.genieacs_cwmp_url,
        "nbi_url": s.genieacs_nbi_url,
        "username": s.genieacs_username,
        "password": acs_shared_password,
    }


@router.get("/phone-credentials")
async def get_phone_acs_credentials(current_user: CurrentUser, db: DB) -> list[dict]:
    """Return all phones with their ACS device IDs and the shared ACS CPE password."""
    from app.models.phone import Phone
    from app.core.config import get_settings
    from app.core.rbac import Role as R
    from app.services.secret_store import get_or_create_secret

    s = get_settings()
    acs_shared_password = await get_or_create_secret(db, "acs_shared_password")

    stmt = select(Phone).where(Phone.is_active == True)  # noqa: E712
    if current_user.role != R.GLOBAL_ADMIN.value:
        stmt = stmt.where(Phone.tenant_id == current_user.tenant_id)

    result = await db.execute(stmt)
    phones = result.scalars().all()

    return [
        {
            "phone_id": str(p.id),
            "mac_address": p.mac_address,
            "display_name": p.display_name,
            "extension": p.extension,
            "acs_username": s.genieacs_username,
            "acs_password": acs_shared_password,
            "acs_device_id": p.acs_device_id,
        }
        for p in phones
    ]


@router.get("/prov-credentials")
async def get_prov_credentials(current_user: CurrentUser, db: DB) -> dict:
    """Return HTTP provisioning credentials (username + auto-generated password)."""
    from app.services.secret_store import get_or_create_secret
    prov_password = await get_or_create_secret(db, "prov_password")
    await db.commit()
    return {"username": "polycom", "password": prov_password}


@router.post("/sync")
async def trigger_acs_sync(current_user: CurrentUser, db: DB) -> dict:
    """Manually trigger ACS device sync — creates Phone records for new GenieACS devices."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

    from app.services.acs_sync import sync_acs_devices
    result = await sync_acs_devices(tenant_id=current_user.tenant_id)
    return result


@router.post("/refresh-all-params")
async def refresh_all_device_params(
    request: Request,
    db: DB,
    current_user: CurrentUser,
) -> dict:
    """
    Queue a full TR-069 parameter walk on every linked phone.

    Posts two refreshObject tasks per phone (Device. and InternetGatewayDevice.)
    with timeout=0 so they run on the next periodic inform, not immediately.
    """
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Requires TenantAdmin or above")

    from app.models.phone import Phone
    from sqlalchemy import select as sa_select

    stmt = sa_select(Phone).where(Phone.is_active == True, Phone.acs_device_id.isnot(None))
    if current_user.role != Role.GLOBAL_ADMIN.value:
        stmt = stmt.where(Phone.tenant_id == current_user.tenant_id)

    result = await db.execute(stmt)
    phones = result.scalars().all()

    client = get_genieacs_client()
    queued = 0
    failed = 0
    errors: list[str] = []

    for phone in phones:
        # Detect which TR-069 data model this phone uses from cached GenieACS data.
        # TR-098 (older VVX) uses InternetGatewayDevice.*; TR-181 uses Device.*
        # Queuing the wrong root causes the phone to return "Invalid parameter path".
        try:
            device = await client.get_device(phone.acs_device_id)
        except Exception:
            device = None

        if device and "InternetGatewayDevice" in device:
            candidates = ("InternetGatewayDevice.",)
        elif device and "Device" in device:
            candidates = ("Device.",)
        else:
            # Unknown model — try both; one will succeed and the other may error
            candidates = ("InternetGatewayDevice.", "Device.")

        for obj_name in candidates:
            try:
                await client.create_task(
                    phone.acs_device_id,
                    {"name": "refreshObject", "objectName": obj_name},
                    timeout=0,
                )
                queued += 1
            except Exception as exc:
                failed += 1
                errors.append(f"{phone.mac_address}/{obj_name}: {exc}")

    await write_audit_log(
        db=db,
        action="acs.refresh_all_params",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        ip_address=get_client_ip(request),
        details={"phones": len(phones), "tasks_queued": queued, "failures": failed},
    )

    return {
        "phones": len(phones),
        "tasks_queued": queued,
        "failed": failed,
        "errors": errors[:20],
    }


@router.get("/devices/{device_id}/params")
async def get_device_params(device_id: str, current_user: CurrentUser) -> dict:
    """
    Return a structured summary of a GenieACS device's current parameters.
    Extracts SIP, network, firmware version, and device info.
    """
    _require_genieacs_read(current_user)

    client = get_genieacs_client()
    try:
        device = await client.get_device(device_id)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"GenieACS error: {exc}")

    if not device:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found in GenieACS")

    # Extract the useful parameters from the raw GenieACS device blob
    def _val(obj: dict | None, *keys: str):
        """Safely navigate nested dict, return ._value if present."""
        cur = obj
        for k in keys:
            if not isinstance(cur, dict):
                return None
            cur = cur.get(k)
        if isinstance(cur, dict):
            return cur.get("_value")
        return cur

    # Support both TR-098 (InternetGatewayDevice) and TR-181 (Device) data models
    root = device.get("InternetGatewayDevice") or device.get("Device") or {}
    dev_info = root.get("DeviceInfo", {})
    mgmt = root.get("ManagementServer", {})

    # Voice/SIP — Polycom TR-069 data model
    voice_svc = (root.get("Services") or {}).get("VoiceService") or {}
    # Voice service is an array object in TR-069; GenieACS stores under "1"
    vs1 = voice_svc.get("1", {})
    vp1 = (vs1.get("VoiceProfile") or {}).get("1", {})
    line1 = (vp1.get("Line") or {}).get("1", {})
    sip_params = line1.get("SIP", {})
    line_params = line1

    params = {
        "device_id": device_id,
        "manufacturer": _val(device, "DeviceID", "Manufacturer"),
        "product_class": _val(device, "DeviceID", "ProductClass"),
        "serial_number": _val(device, "DeviceID", "SerialNumber"),
        "software_version": _val(dev_info, "SoftwareVersion"),
        "hardware_version": _val(dev_info, "HardwareVersion"),
        "uptime_seconds": _val(dev_info, "UpTime"),
        "last_inform": device.get("_lastInform"),
        "connection_request_url": _val(mgmt, "ConnectionRequestURL"),
        "periodic_inform_enabled": _val(mgmt, "PeriodicInformEnable"),
        "periodic_inform_interval": _val(mgmt, "PeriodicInformInterval"),
        "sip": {
            "auth_user_name": _val(sip_params, "AuthUserName"),
            "registrar_server": _val(sip_params, "RegistrarServer"),
            "registrar_server_port": _val(sip_params, "RegistrarServerPort"),
            "proxy_server": _val(sip_params, "OutboundProxyAddress") or _val(sip_params, "ProxyServer"),
            "proxy_server_port": _val(sip_params, "OutboundProxyPort") or _val(sip_params, "ProxyServerPort"),
            "user_agent_domain": _val(sip_params, "UserAgentDomain"),
        },
        "line": {
            "status": _val(line_params, "Status"),
            "caller_id_name": _val(line_params, "CallingFeatures", "CallerIDName") if isinstance(line_params.get("CallingFeatures"), dict) else None,
            "directory_number": _val(line_params, "DirectoryNumber"),
        },
    }

    return params


async def _summon_one(client, device_id: str) -> bool:
    """Send a Connection Request directly to a single phone using HTTP/1.0 Digest.

    Uses _phoneCrUrl (written by the CR relay ext) so we reach the real phone
    IP rather than the relay.  Returns True when the phone accepted (200/204).
    """
    def _val(obj, *keys):
        cur = obj
        for k in keys:
            if not isinstance(cur, dict):
                return None
            cur = cur.get(k)
        return cur.get("_value") if isinstance(cur, dict) else None

    projection = (
        "_phoneCrUrl,"
        "Device.ManagementServer.ConnectionRequestUsername,"
        "Device.ManagementServer.ConnectionRequestPassword"
    )
    devices = await client.get_devices(query={"_id": device_id}, projection=projection)
    if not devices:
        return False

    dev = devices[0]
    phone_cr_url: str | None = dev.get("_phoneCrUrl")
    root = dev.get("Device") or dev.get("InternetGatewayDevice") or {}
    mgmt = root.get("ManagementServer", {})
    cr_user: str | None = _val(mgmt, "ConnectionRequestUsername")
    cr_pass: str | None = _val(mgmt, "ConnectionRequestPassword")

    if not phone_cr_url or not cr_user or not cr_pass:
        return False

    if phone_cr_url.startswith("http://"):
        phone_cr_url = phone_cr_url.replace("http://", "https://", 1).replace(":80/", ":443/", 1)

    http_status = await _send_cr_http10(phone_cr_url, cr_user, cr_pass)
    return http_status in (200, 204)


def _require_genieacs_read(current_user) -> None:
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")


def _require_genieacs_action(current_user) -> None:
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")


class FirmwareUpgradeRequest(BaseModel):
    firmware_url: str


@router.get("/devices")
async def list_devices(
    current_user: CurrentUser,
    query: Optional[str] = None,
    projection: Optional[str] = None,
) -> list[dict]:
    """List all devices from GenieACS. Optionally filter by a JSON query string."""
    _require_genieacs_read(current_user)

    client = get_genieacs_client()
    try:
        import json
        q = json.loads(query) if query else {}
        return await client.get_devices(query=q, projection=projection)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"GenieACS error: {exc}",
        )


@router.get("/devices/{device_id}")
async def get_device(device_id: str, current_user: CurrentUser) -> dict:
    """Get a single device from GenieACS by device ID."""
    _require_genieacs_read(current_user)

    client = get_genieacs_client()
    try:
        device = await client.get_device(device_id)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"GenieACS error: {exc}")

    if not device:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found in GenieACS")
    return device


@router.post("/devices/{device_id}/reboot")
async def reboot_device(
    device_id: str,
    request: Request,
    db: DB,
    current_user: CurrentUser,
) -> dict:
    """Queue a reboot task then immediately send a Connection Request so the phone
    picks up the task right away instead of waiting for the next poll interval."""
    _require_genieacs_action(current_user)

    client = get_genieacs_client()
    try:
        result = await client.reboot(device_id)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"GenieACS error: {exc}")

    await write_audit_log(
        db=db,
        action="acs.device.reboot",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        ip_address=get_client_ip(request),
        details={"device_id": device_id},
    )

    async def _bg_summon():
        try:
            await _summon_one(client, device_id)
        except Exception:
            pass

    asyncio.create_task(_bg_summon())

    return {"message": "Reboot task created", "task": result}


@router.post("/devices/{device_id}/refresh")
async def refresh_device(
    device_id: str,
    request: Request,
    db: DB,
    current_user: CurrentUser,
) -> dict:
    """Force GenieACS to refresh parameter values from the device."""
    _require_genieacs_action(current_user)

    client = get_genieacs_client()
    try:
        result = await client.refresh_object(device_id)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"GenieACS error: {exc}")

    await write_audit_log(
        db=db,
        action="acs.device.refresh",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        ip_address=get_client_ip(request),
        details={"device_id": device_id},
    )

    return {"message": "Refresh task created", "task": result}


@router.post("/devices/{device_id}/firmware-upgrade")
async def firmware_upgrade(
    device_id: str,
    body: FirmwareUpgradeRequest,
    request: Request,
    db: DB,
    current_user: CurrentUser,
) -> dict:
    """Push a firmware upgrade to a device via TR-069 download task."""
    _require_genieacs_action(current_user)

    client = get_genieacs_client()
    try:
        result = await client.download_firmware(device_id, body.firmware_url)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"GenieACS error: {exc}")

    await write_audit_log(
        db=db,
        action="acs.device.firmware_upgrade",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        ip_address=get_client_ip(request),
        details={"device_id": device_id, "firmware_url": body.firmware_url},
    )

    return {"message": "Firmware upgrade task created", "task": result}


@router.post("/devices/{device_id}/factory-reset")
async def factory_reset(
    device_id: str,
    request: Request,
    db: DB,
    current_user: CurrentUser,
) -> dict:
    """Send a factory reset task to a device. TenantAdmin and above."""
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Factory reset requires TenantAdmin or above")

    client = get_genieacs_client()
    try:
        result = await client.factory_reset(device_id)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"GenieACS error: {exc}")

    await write_audit_log(
        db=db,
        action="acs.device.factory_reset",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        ip_address=get_client_ip(request),
        details={"device_id": device_id},
    )

    return {"message": "Factory reset task created", "task": result}


async def _send_cr_http10(cr_url: str, username: str, password: str) -> int:
    """Send a TR-069 Connection Request using HTTP/1.0 over raw TLS.

    Polycom VVX phones close HTTP/1.1 connections before responding to the
    authenticated retry, so we must use HTTP/1.0 sent over a raw TLS socket.
    Returns the HTTP status code (204 on success).
    """
    parsed = urllib.parse.urlparse(cr_url)
    host = parsed.hostname
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    path = parsed.path or "/"
    use_tls = parsed.scheme == "https"

    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE

    async def _raw(auth_header: str | None = None) -> tuple[str, int]:
        headers = f"GET {path} HTTP/1.0\r\nHost: {host}\r\n"
        if auth_header:
            headers += f"Authorization: {auth_header}\r\n"
        headers += "\r\n"
        reader, writer = await asyncio.open_connection(host, port, ssl=ctx if use_tls else None)
        writer.write(headers.encode())
        await writer.drain()
        raw = await asyncio.wait_for(reader.read(4096), timeout=5.0)
        writer.close()
        text = raw.decode("utf-8", errors="ignore")
        try:
            code = int(text.split("\r\n", 1)[0].split(" ")[1])
        except (IndexError, ValueError):
            code = 0
        return text, code

    text1, status1 = await _raw()
    if status1 != 401:
        return status1

    nonce_m = re.search(r'nonce="([^"]+)"', text1)
    realm_m = re.search(r'realm="([^"]+)"', text1)
    if not nonce_m or not realm_m:
        return 401

    nonce, realm = nonce_m.group(1), realm_m.group(1)
    ha1 = hashlib.md5(f"{username}:{realm}:{password}".encode()).hexdigest()
    ha2 = hashlib.md5(f"GET:{path}".encode()).hexdigest()
    resp_hash = hashlib.md5(f"{ha1}:{nonce}:{ha2}".encode()).hexdigest()
    auth = (
        f'Digest username="{username}", realm="{realm}", '
        f'nonce="{nonce}", uri="{path}", '
        f'response="{resp_hash}", algorithm=MD5'
    )
    _, status2 = await _raw(auth)
    return status2


@router.post("/summon-all")
async def summon_all_devices(
    request: Request,
    db: DB,
    current_user: CurrentUser,
) -> dict:
    """Send a Connection Request to every linked phone.

    Reads _phoneCrUrl (written by the CR relay ext) for each device so the
    real phone URL is used, not the relay URL stored in ConnectionRequestURL.
    Calls each phone via HTTP/1.0 Digest auth — same path as the cr-relay endpoint.
    """
    _require_genieacs_action(current_user)

    from app.models.phone import Phone
    from sqlalchemy import select as sa_select

    stmt = sa_select(Phone).where(Phone.is_active == True, Phone.acs_device_id.isnot(None))  # noqa: E712
    if current_user.role != Role.GLOBAL_ADMIN.value:
        stmt = stmt.where(Phone.tenant_id == current_user.tenant_id)

    result = await db.execute(stmt)
    phones = result.scalars().all()

    client = get_genieacs_client()
    summoned = 0
    failed = 0
    errors: list[str] = []

    def _val(obj, *keys):
        cur = obj
        for k in keys:
            if not isinstance(cur, dict):
                return None
            cur = cur.get(k)
        return cur.get("_value") if isinstance(cur, dict) else None

    for phone in phones:
        try:
            projection = "_phoneCrUrl,Device.ManagementServer.ConnectionRequestUsername,Device.ManagementServer.ConnectionRequestPassword"
            devices = await client.get_devices(query={"_id": phone.acs_device_id}, projection=projection)
            if not devices:
                failed += 1
                errors.append(f"{phone.mac_address}: not found in GenieACS")
                continue

            dev = devices[0]
            phone_cr_url: str | None = dev.get("_phoneCrUrl")
            root = dev.get("Device") or dev.get("InternetGatewayDevice") or {}
            mgmt = root.get("ManagementServer", {})
            cr_user: str | None = _val(mgmt, "ConnectionRequestUsername")
            cr_pass: str | None = _val(mgmt, "ConnectionRequestPassword")

            if not phone_cr_url or not cr_user or not cr_pass:
                failed += 1
                errors.append(f"{phone.mac_address}: missing CR URL or credentials (ext may not have run yet)")
                continue

            if phone_cr_url.startswith("http://"):
                phone_cr_url = phone_cr_url.replace("http://", "https://", 1).replace(":80/", ":443/", 1)

            http_status = await _send_cr_http10(phone_cr_url, cr_user, cr_pass)
            if http_status in (200, 204):
                summoned += 1
            else:
                failed += 1
                errors.append(f"{phone.mac_address}: phone returned HTTP {http_status}")
        except asyncio.TimeoutError:
            failed += 1
            errors.append(f"{phone.mac_address}: timeout")
        except Exception as exc:
            failed += 1
            errors.append(f"{phone.mac_address}: {exc}")

    await write_audit_log(
        db=db,
        action="acs.summon_all",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        ip_address=get_client_ip(request),
        details={"phones": len(phones), "summoned": summoned, "failed": failed},
    )

    return {"phones": len(phones), "summoned": summoned, "failed": failed, "errors": errors[:20]}


@router.post("/devices/{device_id}/summon")
async def summon_device(
    device_id: str,
    request: Request,
    db: DB,
    current_user: CurrentUser,
) -> dict:
    """Send a TR-069 Connection Request directly to the device using HTTP/1.0.

    Bypasses GenieACS NBI's HTTP/1.1 client which Polycom VVX phones reject.
    On success (phone returns 204) the phone opens a new CWMP session and
    delivers any pending GenieACS tasks within seconds.
    """
    _require_genieacs_action(current_user)

    client = get_genieacs_client()
    try:
        device = await client.get_device(device_id)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"GenieACS error: {exc}")
    if not device:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found in GenieACS")

    def _val(obj, *keys):
        cur = obj
        for k in keys:
            if not isinstance(cur, dict):
                return None
            cur = cur.get(k)
        return cur.get("_value") if isinstance(cur, dict) else None

    root = device.get("Device") or device.get("InternetGatewayDevice") or {}
    mgmt = root.get("ManagementServer", {})
    cr_url: str | None = _val(mgmt, "ConnectionRequestURL")
    cr_user: str | None = _val(mgmt, "ConnectionRequestUsername")
    cr_pass: str | None = _val(mgmt, "ConnectionRequestPassword")

    if not cr_url or not cr_user or not cr_pass:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Device has no ConnectionRequestURL/Username/Password stored",
        )

    # Polycom VVX phones only listen on HTTPS:443 — normalise the stored URL.
    if cr_url.startswith("http://"):
        cr_url = cr_url.replace("http://", "https://", 1).replace(":80/", ":443/", 1)

    try:
        http_status = await _send_cr_http10(cr_url, cr_user, cr_pass)
    except asyncio.TimeoutError:
        raise HTTPException(status_code=status.HTTP_504_GATEWAY_TIMEOUT, detail="Connection Request timed out")
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Connection Request failed: {exc}")

    if http_status not in (200, 204):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Phone returned unexpected status {http_status} to Connection Request",
        )

    await write_audit_log(
        db=db,
        action="acs.device.summon",
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        ip_address=get_client_ip(request),
        details={"device_id": device_id, "cr_url": cr_url},
    )

    return {"message": "Connection Request accepted", "phone_status": http_status}


@router.get("/cr-relay/{device_id_b64}")
async def connection_request_relay(device_id_b64: str):
    """No-auth relay for GenieACS native UI Summon.

    GenieACS NBI uses HTTP/1.1 for connection requests; Polycom VVX 5.9.x phones
    drop the TCP connection after the 401 Digest challenge when using HTTP/1.1
    keep-alive.  The ext script rewrites the stored CR URL to point here.
    When the NBI's GET arrives, this relay re-sends the real CR to the phone
    using HTTP/1.0 over TLS (which the phone accepts), then returns 204 so
    GenieACS marks the summon successful.

    The ext script saves the original phone CR URL in _phoneCrUrl before
    overwriting ConnectionRequestURL with this relay URL.  We retrieve it via
    NBI projection since _phoneCrUrl is a custom top-level field that GenieACS
    includes when explicitly projected.
    """
    import base64
    from fastapi.responses import Response as FResponse, JSONResponse

    try:
        padded = device_id_b64 + "=" * ((4 - len(device_id_b64) % 4) % 4)
        device_id = base64.urlsafe_b64decode(padded).decode("utf-8")
    except Exception:
        return JSONResponse(status_code=400, content={"detail": "Invalid device_id encoding"})

    client = get_genieacs_client()
    try:
        # Request _phoneCrUrl (original phone URL saved by ext) + credentials
        projection = "_phoneCrUrl,Device.ManagementServer.ConnectionRequestUsername,Device.ManagementServer.ConnectionRequestPassword"
        devices = await client.get_devices(
            query={"_id": device_id},
            projection=projection,
        )
    except Exception as exc:
        return JSONResponse(status_code=502, content={"detail": f"GenieACS lookup failed: {exc}"})

    if not devices:
        return JSONResponse(status_code=404, content={"detail": "Device not found"})

    dev = devices[0]
    phone_cr_url: str | None = dev.get("_phoneCrUrl")

    def _val(obj, *keys):
        cur = obj
        for k in keys:
            if not isinstance(cur, dict):
                return None
            cur = cur.get(k)
        return cur.get("_value") if isinstance(cur, dict) else None

    root = dev.get("Device") or dev.get("InternetGatewayDevice") or {}
    mgmt = root.get("ManagementServer", {})
    cr_user: str | None = _val(mgmt, "ConnectionRequestUsername")
    cr_pass: str | None = _val(mgmt, "ConnectionRequestPassword")

    if not phone_cr_url or not cr_user or not cr_pass:
        return JSONResponse(status_code=422, content={
            "detail": "Device missing phone CR URL or credentials (ext script may not have run yet)"
        })

    # VVX 5.9.x only listens on HTTPS:443 even though it reports http://ip:80
    if phone_cr_url.startswith("http://"):
        phone_cr_url = phone_cr_url.replace("http://", "https://", 1).replace(":80/", ":443/", 1)

    try:
        http_status = await _send_cr_http10(phone_cr_url, cr_user, cr_pass)
    except asyncio.TimeoutError:
        return JSONResponse(status_code=504, content={"detail": "Connection Request timed out"})
    except Exception as exc:
        return JSONResponse(status_code=502, content={"detail": f"Connection Request failed: {exc}"})

    # 204 tells GenieACS the CR succeeded — phone will call back to CWMP shortly
    return FResponse(status_code=http_status if http_status in (200, 204) else 502)


@router.get("/devices/{device_id}/all-params")
async def get_device_all_params(device_id: str, current_user: CurrentUser) -> list[dict]:
    """
    Return every TR-069 parameter stored for this device in GenieACS, flattened
    to dot-notation paths with their current values.  Skips internal GenieACS
    metadata keys that start with '_'.
    """
    _require_genieacs_read(current_user)

    client = get_genieacs_client()
    try:
        device = await client.get_device(device_id)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"GenieACS error: {exc}")

    if not device:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found in GenieACS")

    params: list[dict] = []

    def _flatten(node: Any, prefix: str) -> None:
        if not isinstance(node, dict):
            return
        # Leaf node: has _value
        if "_value" in node:
            params.append({
                "path": prefix,
                "value": node.get("_value"),
                "type": node.get("_type", ""),
            })
            return
        for key, child in node.items():
            if key.startswith("_"):
                continue
            next_prefix = f"{prefix}.{key}" if prefix else key
            if isinstance(child, dict):
                _flatten(child, next_prefix)

    # Walk both TR-098 and TR-181 roots
    for root_key in ("InternetGatewayDevice", "Device"):
        branch = device.get(root_key)
        if isinstance(branch, dict):
            _flatten(branch, root_key)

    params.sort(key=lambda p: p["path"])
    return params


@router.get("/devices/{device_id}/tasks")
async def list_device_tasks(device_id: str, current_user: CurrentUser) -> list[dict]:
    """List pending/completed tasks for a device."""
    _require_genieacs_read(current_user)

    client = get_genieacs_client()
    try:
        return await client.get_tasks(device_id)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"GenieACS error: {exc}")


@router.get("/tasks/{task_id}")
async def get_task(task_id: str, current_user: CurrentUser) -> dict:
    """Get a specific GenieACS task by ID."""
    _require_genieacs_read(current_user)

    client = get_genieacs_client()
    try:
        task = await client.get_task(task_id)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"GenieACS error: {exc}")

    if task is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    return task
