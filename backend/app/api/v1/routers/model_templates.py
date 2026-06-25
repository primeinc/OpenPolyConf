"""
Model template editor — read/write Jinja2 .cfg.j2 files.
Covers per-model files (VVX250…VVX601) and shared base partials (_base, _sip, etc.).
GlobalAdmin can write; Technician+ can read.
"""
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from app.api.v1.deps import CurrentUser, require_role
from app.core.rbac import Role

router = APIRouter(tags=["model-templates"])

ALLOWED_MODELS = {"VVX250", "VVX350", "VVX410", "VVX450", "VVX501", "VVX601"}
ALLOWED_BASE = {"base", "sip", "network", "audio", "security", "features", "provisioning"}

_POLY_DIR = Path(__file__).parent.parent.parent.parent / "templates" / "polycom"
_MODEL_DIR = _POLY_DIR / "models"
_BASE_DIR = _POLY_DIR / "base"


class ModelTemplateRead(BaseModel):
    name: str
    content: str


class ModelTemplateUpdate(BaseModel):
    content: str


def _require_technician(current_user) -> None:
    if current_user.role not in [Role.GLOBAL_ADMIN.value, Role.TENANT_ADMIN.value, Role.TECHNICIAN.value]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")


def _clear_jinja_cache() -> None:
    from app.services.xml_generator import get_xml_generator
    gen = get_xml_generator()
    try:
        gen.env.cache.clear()  # type: ignore[attr-defined]
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Model templates  (VVX250, VVX350 … VVX601)
# ---------------------------------------------------------------------------

@router.get("/base/{name}", response_model=ModelTemplateRead)
async def get_base_template(name: str, current_user: CurrentUser):
    """Read a shared base partial template. Technician+ only."""
    _require_technician(current_user)
    name = name.lower()
    if name not in ALLOWED_BASE:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"Base template must be one of {sorted(ALLOWED_BASE)}")
    path = _BASE_DIR / f"_{name}.cfg.j2"
    if not path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template file not found")
    return ModelTemplateRead(name=name, content=path.read_text(encoding="utf-8"))


@router.put("/base/{name}", response_model=ModelTemplateRead,
            dependencies=[Depends(require_role(Role.GLOBAL_ADMIN))])
async def update_base_template(name: str, body: ModelTemplateUpdate, current_user: CurrentUser):
    """Overwrite a shared base partial template. GlobalAdmin only."""
    name = name.lower()
    if name not in ALLOWED_BASE:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"Base template must be one of {sorted(ALLOWED_BASE)}")
    path = _BASE_DIR / f"_{name}.cfg.j2"
    try:
        path.write_text(body.content, encoding="utf-8")
    except OSError as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                            detail=f"Failed to write template: {exc}")
    _clear_jinja_cache()
    return ModelTemplateRead(name=name, content=body.content)


@router.get("/{model}", response_model=ModelTemplateRead)
async def get_model_template(model: str, current_user: CurrentUser):
    """Read the Jinja2 model template for a VVX model. Technician+ only."""
    _require_technician(current_user)
    model = model.upper()
    if model not in ALLOWED_MODELS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"Model must be one of {sorted(ALLOWED_MODELS)}")
    path = _MODEL_DIR / f"{model.lower()}.cfg.j2"
    if not path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template file not found")
    return ModelTemplateRead(name=model, content=path.read_text(encoding="utf-8"))


@router.put("/{model}", response_model=ModelTemplateRead,
            dependencies=[Depends(require_role(Role.GLOBAL_ADMIN))])
async def update_model_template(model: str, body: ModelTemplateUpdate, current_user: CurrentUser):
    """Overwrite the Jinja2 model template for a VVX model. GlobalAdmin only."""
    model = model.upper()
    if model not in ALLOWED_MODELS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"Model must be one of {sorted(ALLOWED_MODELS)}")
    path = _MODEL_DIR / f"{model.lower()}.cfg.j2"
    if not path.parent.exists():
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                            detail="Template directory not found")
    try:
        path.write_text(body.content, encoding="utf-8")
    except OSError as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                            detail=f"Failed to write template: {exc}")
    _clear_jinja_cache()
    return ModelTemplateRead(name=model, content=body.content)
