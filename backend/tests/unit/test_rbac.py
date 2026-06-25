"""Unit tests for role-based access control."""
import pytest
from unittest.mock import MagicMock, AsyncMock, patch
from fastapi import HTTPException

from app.core.rbac import Role, PERMISSIONS, require_permission


class TestRoleEnum:
    def test_all_four_roles_exist(self):
        assert Role.GLOBAL_ADMIN.value == "GlobalAdmin"
        assert Role.TENANT_ADMIN.value == "TenantAdmin"
        assert Role.TECHNICIAN.value == "Technician"
        assert Role.READ_ONLY.value == "ReadOnly"


class TestPermissions:
    def test_global_admin_can_create_tenant(self):
        assert Role.GLOBAL_ADMIN in PERMISSIONS["tenant:create"]

    def test_tenant_admin_cannot_create_tenant(self):
        assert Role.TENANT_ADMIN not in PERMISSIONS["tenant:create"]

    def test_technician_can_provision(self):
        assert Role.TECHNICIAN in PERMISSIONS["phone:provision"]

    def test_technician_can_reboot(self):
        assert Role.TECHNICIAN in PERMISSIONS["phone:reboot"]

    def test_readonly_cannot_provision(self):
        assert Role.READ_ONLY not in PERMISSIONS["phone:provision"]

    def test_readonly_cannot_upload_firmware(self):
        assert Role.READ_ONLY not in PERMISSIONS["firmware:upload"]

    def test_global_admin_has_all_permissions(self):
        for perm, roles in PERMISSIONS.items():
            assert Role.GLOBAL_ADMIN in roles, f"GlobalAdmin missing permission: {perm}"

    def test_backup_restore_requires_at_least_tenant_admin(self):
        allowed = PERMISSIONS["backup:restore"]
        assert Role.GLOBAL_ADMIN in allowed
        assert Role.TENANT_ADMIN in allowed
        assert Role.TECHNICIAN not in allowed
        assert Role.READ_ONLY not in allowed


class TestRequirePermission:
    @pytest.mark.asyncio
    async def test_allowed_role_passes(self):
        user = MagicMock()
        user.role = "GlobalAdmin"
        dep = require_permission("tenant:create")
        # Should not raise
        with patch("app.api.v1.deps.get_current_user", return_value=user):
            result = await dep(current_user=user)
            assert result == user

    @pytest.mark.asyncio
    async def test_denied_role_raises_403(self):
        user = MagicMock()
        user.role = "ReadOnly"
        dep = require_permission("tenant:create")
        with pytest.raises(HTTPException) as exc:
            await dep(current_user=user)
        assert exc.value.status_code == 403
