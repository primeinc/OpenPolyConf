from __future__ import annotations

from enum import Enum
from typing import Callable

from fastapi import Depends, HTTPException, status


class Role(str, Enum):
    GLOBAL_ADMIN = "GLOBAL_ADMIN"
    TENANT_ADMIN = "TENANT_ADMIN"
    TECHNICIAN = "TECHNICIAN"
    READ_ONLY = "READ_ONLY"


# ---------------------------------------------------------------------------
# Permission → allowed roles mapping
# ---------------------------------------------------------------------------
PERMISSIONS: dict[str, frozenset[Role]] = {
    # Tenant management
    "tenant:create": frozenset({Role.GLOBAL_ADMIN}),
    "tenant:delete": frozenset({Role.GLOBAL_ADMIN}),
    "tenant:update": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    # User management
    "user:create": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    "user:delete": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    "user:update": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    # Phone management
    "phone:create": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN, Role.TECHNICIAN}),
    "phone:update": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN, Role.TECHNICIAN}),
    "phone:delete": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    "phone:provision": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN, Role.TECHNICIAN}),
    "phone:reboot": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN, Role.TECHNICIAN}),
    "phone:factory_reset": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    # BLF / Speed Dial
    "blf:update": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN, Role.TECHNICIAN}),
    "speed_dial:update": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN, Role.TECHNICIAN}),
    # Templates
    "template:create": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    "template:update": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    "template:delete": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    # Firmware
    "firmware:upload": frozenset({Role.GLOBAL_ADMIN}),
    "firmware:assign": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    "firmware:delete": frozenset({Role.GLOBAL_ADMIN}),
    # Config revisions
    "config:rollback": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    "config:preview": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN, Role.TECHNICIAN}),
    # Audit
    "audit:read": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    # Backups
    "backup:create": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    "backup:restore": frozenset({Role.GLOBAL_ADMIN}),
    "backup:download": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN}),
    # GenieACS
    "genieacs:read": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN, Role.TECHNICIAN}),
    "genieacs:action": frozenset({Role.GLOBAL_ADMIN, Role.TENANT_ADMIN, Role.TECHNICIAN}),
}


def require_permission(permission: str) -> Callable:
    """
    FastAPI dependency factory that enforces role-based access control.

    Usage::

        @router.post("/phones", dependencies=[Depends(require_permission("phone:create"))])
        async def create_phone(...):
            ...

    :param permission: A permission string from PERMISSIONS (e.g. "phone:provision").
    :return: A FastAPI dependency callable that raises HTTP 403 if the current
             user's role is not authorised.
    """
    if permission not in PERMISSIONS:
        raise ValueError(
            f"Unknown permission '{permission}'. "
            f"Valid permissions: {sorted(PERMISSIONS.keys())}"
        )

    allowed_roles = PERMISSIONS[permission]

    async def _check_permission(current_user=Depends(_get_current_user)) -> None:  # type: ignore[valid-type]
        user_role: Role
        try:
            user_role = Role(current_user.role)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Unrecognised role '{current_user.role}'.",
            )
        if user_role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission '{permission}' required. "
                       f"Your role '{user_role.value}' is not authorised.",
            )

    return _check_permission


# ---------------------------------------------------------------------------
# Lazy import helper — avoids circular imports at module load time.
# The actual get_current_user dependency lives in app.api.deps.
# ---------------------------------------------------------------------------
def _get_current_user():  # pragma: no cover
    """
    Placeholder replaced at runtime by the real dependency.
    This function is only ever called inside FastAPI's DI system after the
    full application is initialised, so the import is safe here.
    """
    from app.api.deps import get_current_user  # noqa: PLC0415
    return get_current_user()
