"""
Jinja2-based XML generator for Polycom VVX provisioning configs.
"""
from __future__ import annotations
import logging
import os
from datetime import datetime, timezone
from typing import TYPE_CHECKING

from jinja2 import Environment, FileSystemLoader, select_autoescape

if TYPE_CHECKING:
    from app.models.phone import Phone
    from app.models.tenant import Tenant
    from app.models.blf_entry import BLFEntry
    from app.models.speed_dial import SpeedDial

logger = logging.getLogger(__name__)

# Templates directory — relative to app package when running in container
TEMPLATE_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "templates", "polycom")


class XMLGenerator:
    """Thread-safe Jinja2 XML generator. Instantiate once, reuse."""

    def __init__(self, template_dir: str = TEMPLATE_DIR) -> None:
        self.env = Environment(
            loader=FileSystemLoader(template_dir),
            autoescape=False,          # XML is not HTML — do not escape
            trim_blocks=True,
            lstrip_blocks=True,
            keep_trailing_newline=True,
        )
        self.env.globals["now"] = lambda: datetime.now(tz=timezone.utc).isoformat()

    def render_device_config(
        self,
        phone: "Phone",
        tenant: "Tenant",
        merged_config: dict,
        blf_entries: list["BLFEntry"],
        speed_dials: list["SpeedDial"],
        sip_password_plaintext: str,
        revision_number: int = 0,
        boot_server: str = "",
        acs_url: str = "",
        acs_username: str = "",
        acs_password: str = "",
        firmware_url: str = "",
        soft_keys: list = None,
    ) -> str:
        """Render the per-device .cfg XML file."""
        model_key = phone.model.lower().replace("vvx", "vvx")  # e.g. "vvx250"
        template_name = f"models/{model_key}.cfg.j2"
        try:
            template = self.env.get_template(template_name)
        except Exception:
            logger.error("Template not found: %s — falling back to mac.cfg.j2", template_name)
            template = self.env.get_template("mac.cfg.j2")

        return template.render(
            phone=phone,
            tenant=tenant,
            config=merged_config,
            blf=blf_entries,
            speed_dials=speed_dials,
            soft_keys=soft_keys or [],
            sip_password=sip_password_plaintext,
            revision=revision_number,
            timestamp=datetime.now(tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            boot_server=boot_server,
            acs_url=acs_url,
            acs_username=acs_username,
            acs_password=acs_password,
            firmware_url=firmware_url,
        )

    def render_master_config(self, tenant: "Tenant", boot_server: str) -> str:
        """Fallback bootstrap when no vendor 000000000000.cfg is available in the package."""
        template = self.env.get_template("000000000000.cfg.j2")
        return template.render(
            tenant=tenant,
            boot_server=boot_server,
            timestamp=datetime.now(tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        )

    def render_site_config(
        self,
        tenant: "Tenant",
        merged_config: dict,
        boot_server: str = "",
        acs_url: str = "",
        acs_username: str = "",
        acs_password: str = "",
    ) -> str:
        """Render site.cfg — global provisioning, NTP, features for all phones in tenant."""
        template = self.env.get_template("site.cfg.j2")
        return template.render(
            tenant=tenant,
            config=merged_config,
            boot_server=boot_server,
            acs_url=acs_url,
            acs_username=acs_username,
            acs_password=acs_password,
            timestamp=datetime.now(tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        )

    def render_sip_config(self, tenant: "Tenant", merged_config: dict) -> str:
        """Render sip.cfg — global SIP transport and codec settings for all phones in tenant."""
        template = self.env.get_template("sip.cfg.j2")
        return template.render(
            tenant=tenant,
            config=merged_config,
            timestamp=datetime.now(tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        )


# Module-level singleton — instantiated at import time
_generator: XMLGenerator | None = None


def get_xml_generator() -> XMLGenerator:
    global _generator
    if _generator is None:
        _generator = XMLGenerator()
    return _generator
