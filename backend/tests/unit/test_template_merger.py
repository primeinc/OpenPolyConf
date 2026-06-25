"""Unit tests for template inheritance resolution."""
import uuid
import pytest
import pytest_asyncio
from unittest.mock import AsyncMock, MagicMock, patch
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.template_merger import _deep_merge, resolve_template


class TestDeepMerge:
    def test_flat_merge_child_wins(self):
        parent = {"a": 1, "b": 2}
        child = {"b": 99, "c": 3}
        result = _deep_merge(parent, child)
        assert result == {"a": 1, "b": 99, "c": 3}

    def test_nested_merge(self):
        parent = {"a": {"x": 1, "y": 2}, "b": 10}
        child = {"a": {"y": 99, "z": 3}}
        result = _deep_merge(parent, child)
        assert result == {"a": {"x": 1, "y": 99, "z": 3}, "b": 10}

    def test_empty_override(self):
        parent = {"a": 1}
        result = _deep_merge(parent, {})
        assert result == {"a": 1}

    def test_empty_base(self):
        result = _deep_merge({}, {"a": 1})
        assert result == {"a": 1}

    def test_both_empty(self):
        assert _deep_merge({}, {}) == {}


class TestResolveTemplate:
    @pytest.mark.asyncio
    async def test_none_template_id_returns_empty(self, db):
        result = await resolve_template(db, None)
        assert result == {}

    @pytest.mark.asyncio
    async def test_single_template_returns_config(self, db, test_tenant):
        from app.models.template import Template
        template = Template(
            tenant_id=test_tenant.id,
            name="base",
            config_data={"sip_transport": "TLS", "reg_expires": 1800},
        )
        db.add(template)
        await db.flush()

        result = await resolve_template(db, template.id)
        assert result["sip_transport"] == "TLS"
        assert result["reg_expires"] == 1800

    @pytest.mark.asyncio
    async def test_child_overrides_parent(self, db, test_tenant):
        from app.models.template import Template
        parent = Template(
            tenant_id=test_tenant.id,
            name="parent",
            config_data={"sip_transport": "UDP", "reg_expires": 3600, "codec": "G711"},
        )
        db.add(parent)
        await db.flush()

        child = Template(
            tenant_id=test_tenant.id,
            name="child",
            parent_id=parent.id,
            config_data={"sip_transport": "TLS", "reg_expires": 1800},
        )
        db.add(child)
        await db.flush()

        result = await resolve_template(db, child.id)
        assert result["sip_transport"] == "TLS"   # child wins
        assert result["reg_expires"] == 1800       # child wins
        assert result["codec"] == "G711"           # parent kept

    @pytest.mark.asyncio
    async def test_nonexistent_template_returns_empty(self, db):
        result = await resolve_template(db, uuid.uuid4())
        assert result == {}
