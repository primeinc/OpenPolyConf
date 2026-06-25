"""
Firmware package service — extracts Poly VVX firmware ZIP packages.

Poly firmware packages are treated as OPAQUE VENDOR ARTIFACTS:
  - Extract ALL files with folder structure preserved (strip one common top-level dir if present)
  - Extract 000000000000.cfg as-is; provisioning router patches only CONFIG_FILES at serve time
  - Never modify firmware images
"""
from __future__ import annotations

import logging
import zipfile
from pathlib import Path
from typing import Optional
from uuid import UUID

logger = logging.getLogger(__name__)

_BOOTSTRAP_NAME = "000000000000.cfg"

# Maps APPLICATION_VVX{model} element name → candidate firmware filenames in priority order.
# First candidate that exists in the package wins.
# Based on Poly hardware part numbers: 3111-xxxxx firmware files map to phone hardware revisions.
VVX_FIRMWARE_CANDIDATES: dict[str, list[str]] = {
    # ── Newer Business Media Phone series (2018+) ─────────────────────────────
    "VVX150":  ["3111-48810-001.sip.ld"],
    "VVX250":  ["3111-48820-001.sip.ld", "3111-48820-021.sip.ld"],
    "VVX350":  ["3111-48830-001.sip.ld", "3111-48830-021.sip.ld"],
    "VVX450":  ["3111-48840-001.sip.ld", "3111-48840-021.sip.ld"],
    "VVX501":  ["3111-48500-001.sip.ld"],
    "VVX601":  ["3111-48600-001.sip.ld"],
    # ── Original VVX series ───────────────────────────────────────────────────
    # VVX 300/310: original chipset → 3111-33215; newer hardware → 3111-48300
    "VVX300":  ["3111-33215-001.sip.ld", "3111-48300-001.sip.ld"],
    "VVX301":  ["3111-48350-001.sip.ld", "3111-48300-001.sip.ld"],
    "VVX310":  ["3111-33215-001.sip.ld", "3111-48300-001.sip.ld"],
    # VVX 400: original chipset → 3111-40250; newer → 3111-48400
    "VVX400":  ["3111-40250-001.sip.ld", "3111-48400-001.sip.ld"],
    "VVX401":  ["3111-48450-001.sip.ld", "3111-48400-001.sip.ld"],
    # VVX 410: original chipset → 3111-40450; newer → 3111-48400
    "VVX410":  ["3111-40450-001.sip.ld", "3111-48400-001.sip.ld"],
    # VVX 500/600: share silicon with 501/601
    "VVX500":  ["3111-48500-001.sip.ld"],
    "VVX600":  ["3111-48600-001.sip.ld"],
    # VVX 1500: same chipset as original VVX 410
    "VVX1500": ["3111-40450-001.sip.ld"],
}


def resolve_vvx_firmware_map(pkg_dir: "Path") -> dict[str, str]:
    """
    Scan pkg_dir for per-model 3111-xxxxx-001.sip.ld files and return a mapping of
    APPLICATION_VVX{model} name → firmware filename for every VVX model whose
    firmware file is present in the package.

    Returns {} if the package uses a unified sip*.ld image (UCS 5.9.x style).
    """
    present = {f.name.lower() for f in pkg_dir.iterdir() if f.is_file()}
    # Only activate per-model patching when 3111-xxxxx style files are present
    if not any(n.startswith("3111-") and n.endswith(".sip.ld") for n in present):
        return {}

    result: dict[str, str] = {}
    for model, candidates in VVX_FIRMWARE_CANDIDATES.items():
        for candidate in candidates:
            if candidate.lower() in present:
                result[model] = candidate
                break
    return result


def resolve_model_firmware_file(pkg_dir: "Path", model: str) -> Optional[str]:
    """Return the firmware filename for a specific VVX model in pkg_dir, or None.

    6.x packages ship per-model 3111-xxxxx.sip.ld files; 5.9.x packages ship a
    single unified sip.ld that works for all VVX models. Try per-model first,
    then fall back to the unified file.
    """
    model_key = model.upper().replace(" ", "").replace("-", "")
    vvx_map = resolve_vvx_firmware_map(pkg_dir)
    if vvx_map:
        return vvx_map.get(model_key)
    # Unified sip.ld fallback (5.9.x combined packages)
    if (pkg_dir / "sip.ld").exists():
        return "sip.ld"
    return None


def _common_prefix(zf: zipfile.ZipFile) -> str:
    """
    Return the common top-level directory prefix shared by all entries, or "".
    If the ZIP has a single top-level folder (e.g. UC_Software_6.4.6.2453/),
    strip it so files land at the package root where phones expect them.
    """
    top_dirs: set[str] = set()
    for entry in zf.infolist():
        parts = entry.filename.split("/", 1)
        if len(parts) == 2 and parts[0]:
            top_dirs.add(parts[0])
        else:
            return ""
    if len(top_dirs) == 1:
        return top_dirs.pop() + "/"
    return ""


def extract_firmware_zip(zip_path: Path, dest_dir: Path) -> dict:
    """
    Extract all firmware files from a Poly firmware ZIP, preserving folder
    structure (stripping one common top-level directory prefix if present).

    000000000000.cfg IS extracted — the provisioning router patches only
    CONFIG_FILES at serve time; all other attributes including per-model
    APP_FILE_PATH_VVXxxx entries are preserved exactly as Poly ships them.

    Returns extraction stats:
      bootstrap_cfg_exists, sip_ld_exists, sip_ver_exists, file_count, extracted_files
    """
    dest_dir.mkdir(parents=True, exist_ok=True)

    extracted_files: list[str] = []
    bootstrap_cfg_exists = False
    sip_ld_exists = False
    sip_ver_exists = False

    with zipfile.ZipFile(zip_path, "r") as zf:
        prefix = _common_prefix(zf)

        for entry in zf.infolist():
            if entry.is_dir():
                continue

            rel = entry.filename[len(prefix):] if prefix else entry.filename
            if not rel:
                continue

            dest_file = dest_dir / rel

            # Prevent path traversal
            try:
                dest_file.resolve().relative_to(dest_dir.resolve())
            except ValueError:
                logger.warning("Skipping unsafe ZIP entry: %s", entry.filename)
                continue

            dest_file.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(entry) as src, open(dest_file, "wb") as dst:
                dst.write(src.read())

            lower = Path(rel).name.lower()
            extracted_files.append(rel)

            if lower == _BOOTSTRAP_NAME:
                bootstrap_cfg_exists = True
            elif lower == "sip.ld" or (lower.startswith("sip_") and lower.endswith(".ld")):
                sip_ld_exists = True
            elif lower == "sip.ver":
                sip_ver_exists = True

    logger.info(
        "Firmware package extracted: %d files, bootstrap=%s, sip_ld=%s, sip_ver=%s, dest=%s",
        len(extracted_files), bootstrap_cfg_exists, sip_ld_exists, sip_ver_exists, dest_dir,
    )

    return {
        "bootstrap_cfg_exists": bootstrap_cfg_exists,
        "sip_ld_exists": sip_ld_exists,
        "sip_ver_exists": sip_ver_exists,
        "file_count": len(extracted_files),
        "extracted_files": extracted_files,
    }


def get_package_dir(firmware_dir: str, package_id: UUID) -> Path:
    return Path(firmware_dir) / "packages" / str(package_id)


def list_package_files(firmware_dir: str, package_id: UUID) -> list[str]:
    pkg_dir = get_package_dir(firmware_dir, package_id)
    if not pkg_dir.exists():
        return []
    files = []
    for f in sorted(pkg_dir.rglob("*")):
        if f.is_file():
            files.append(str(f.relative_to(pkg_dir)))
    return files


def delete_package_files(firmware_dir: str, package_id: UUID) -> None:
    import shutil
    pkg_dir = get_package_dir(firmware_dir, package_id)
    if pkg_dir.exists():
        shutil.rmtree(pkg_dir)
        logger.info("Deleted firmware package directory: %s", pkg_dir)
