"""
GenieACS NBI REST API client.
Used for device discovery, inventory, reboot, firmware upgrade.
All SIP provisioning data stays in PostgreSQL — not stored in GenieACS.
"""
from __future__ import annotations
import json
import logging
from pathlib import Path
from typing import Any, Optional

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class GenieACSClient:
    """Async HTTP client for GenieACS Northbound Interface (port 7557)."""

    def __init__(self) -> None:
        settings = get_settings()
        self._base_url = settings.genieacs_nbi_url
        self._auth = (settings.genieacs_username, settings.genieacs_password)
        self._client: Optional[httpx.AsyncClient] = None

    async def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                base_url=self._base_url,
                auth=self._auth,
                timeout=30.0,
                headers={"Content-Type": "application/json"},
            )
        return self._client

    async def close(self) -> None:
        if self._client and not self._client.is_closed:
            await self._client.aclose()

    # ------------------------------------------------------------------
    # Devices
    # ------------------------------------------------------------------

    async def get_devices(
        self,
        query: Optional[dict] = None,
        projection: Optional[str] = None,
    ) -> list[dict]:
        """List devices from GenieACS. query is a MongoDB-style filter dict."""
        client = await self._get_client()
        params: dict[str, Any] = {"query": json.dumps(query or {})}
        if projection:
            params["projection"] = projection
        resp = await client.get("/devices", params=params)
        resp.raise_for_status()
        return resp.json()

    async def get_device(self, device_id: str) -> Optional[dict]:
        """Get a single device by its GenieACS ID."""
        devices = await self.get_devices(query={"_id": device_id})
        return devices[0] if devices else None

    async def get_device_by_mac(self, mac_address: str) -> Optional[dict]:
        """Find a device by MAC address (normalized, no separators)."""
        # GenieACS stores MAC in DeviceID.SerialNumber for Polycom phones
        # Try multiple fields
        for field in ["DeviceID.SerialNumber", "_deviceId._SerialNumber"]:
            devices = await self.get_devices(query={field: mac_address})
            if devices:
                return devices[0]
        return None

    # ------------------------------------------------------------------
    # Tasks
    # ------------------------------------------------------------------

    async def create_task(
        self,
        device_id: str,
        task: dict,
        timeout: int = 3000,
    ) -> dict:
        """
        Create a task for a device. With timeout>0, GenieACS sends a Connection
        Request to the device and waits up to `timeout` ms for it to connect.
        """
        client = await self._get_client()
        params = {"timeout": timeout} if timeout > 0 else {}
        # URL-encode the device_id
        from urllib.parse import quote
        encoded_id = quote(device_id, safe="")
        resp = await client.post(
            f"/devices/{encoded_id}/tasks",
            params=params,
            content=json.dumps(task),
        )
        resp.raise_for_status()
        return resp.json()

    async def reboot(self, device_id: str) -> dict:
        """Send a reboot task to a device."""
        result = await self.create_task(device_id, {"name": "reboot"})
        logger.info("Reboot task created for device %s: %s", device_id, result)
        return result

    async def refresh_object(self, device_id: str, object_name: str = "") -> dict:
        """Force GenieACS to refresh device parameters from the CPE."""
        task = {"name": "refreshObject", "objectName": object_name}
        return await self.create_task(device_id, task)

    async def set_parameter_values(
        self,
        device_id: str,
        params: list[list],
    ) -> dict:
        """
        Set TR-069 parameter values on a device.
        params: list of [paramName, value, valueType] triples.
        """
        task = {"name": "setParameterValues", "parameterValues": params}
        return await self.create_task(device_id, task)

    async def list_files(self) -> list[str]:
        """Return all file IDs currently in the GenieACS file store."""
        client = await self._get_client()
        resp = await client.get("/files/", params={"query": "{}"})
        resp.raise_for_status()
        return [f["_id"] for f in resp.json()]

    async def ensure_firmware_in_store(
        self,
        file_id: str,
        file_path: "Path",
        oui: str,
        product_class: str,
        version: str,
    ) -> None:
        """Upload firmware to GenieACS file store if not already present."""
        existing = await self.list_files()
        if file_id in existing:
            logger.info("Firmware %s already in GenieACS file store", file_id)
            return
        client = await self._get_client()
        data = file_path.read_bytes()
        resp = await client.put(
            f"/files/{file_id}",
            content=data,
            headers={
                "Content-Type": "application/octet-stream",
                "fileType": "1 Firmware Upgrade Image",
                "oui": oui,
                "product-class": product_class,
                "version": version,
            },
        )
        resp.raise_for_status()
        logger.info("Uploaded firmware %s (%d bytes) to GenieACS file store", file_id, len(data))

    async def download_firmware(
        self,
        device_id: str,
        file_id: str,
        file_type: str = "1 Firmware Upgrade Image",
    ) -> dict:
        """Push a firmware upgrade via TR-069 Download RPC. file_id must be a GenieACS file store ID."""
        task = {
            "name": "download",
            "file": file_id,
            "fileType": file_type,
        }
        result = await self.create_task(device_id, task)
        logger.info("Firmware download task created for device %s: file_id=%s", device_id, file_id)
        return result

    async def factory_reset(self, device_id: str) -> dict:
        """Send a factory reset task (sets FactoryReset parameter)."""
        return await self.set_parameter_values(
            device_id,
            [["InternetGatewayDevice.FactoryReset", "", "xsd:string"]],
        )

    # ------------------------------------------------------------------
    # Task status
    # ------------------------------------------------------------------

    async def get_tasks(self, device_id: str) -> list[dict]:
        """Get pending/completed tasks for a device."""
        client = await self._get_client()
        from urllib.parse import quote
        encoded_id = quote(device_id, safe="")
        resp = await client.get(f"/devices/{encoded_id}/tasks")
        resp.raise_for_status()
        return resp.json()

    async def get_task(self, task_id: str) -> Optional[dict]:
        """Get a specific task by ID."""
        client = await self._get_client()
        resp = await client.get(f"/tasks/{task_id}")
        if resp.status_code == 404:
            return None
        resp.raise_for_status()
        return resp.json()


# Module-level singleton
_client: Optional[GenieACSClient] = None


def get_genieacs_client() -> GenieACSClient:
    global _client
    if _client is None:
        _client = GenieACSClient()
    return _client
