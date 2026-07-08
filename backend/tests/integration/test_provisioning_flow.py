"""Integration tests for the full provisioning flow."""
import uuid
import pytest
import pytest_asyncio

from app.core.encryption import encrypt_sip_password


class TestProvisioningFlow:
    @pytest.mark.asyncio
    async def test_full_provision_creates_revision(self, db, test_tenant, global_admin):
        from app.models.phone import Phone
        from app.models.config_revision import ConfigRevision
        from app.services.provisioning import provision_phone
        from sqlalchemy import select

        # Create a phone
        phone = Phone(
            tenant_id=test_tenant.id,
            mac_address="0004F2AAAAAA",
            model="VVX450",
            display_name="Test Phone",
            extension="200",
            sip_user="200",
            sip_password_enc=encrypt_sip_password("testpass"),
            sip_domain="pbx.example.com",
        )
        # Attach tenant relationship manually for the provisioning service
        phone.tenant = test_tenant
        db.add(phone)
        await db.flush()

        xml = await provision_phone(
            db=db,
            phone=phone,
            requesting_user_id=global_admin.id,
        )

        assert xml
        assert "<?xml" in xml
        assert "200" in xml

        # A config revision should have been created
        revisions = await db.execute(
            select(ConfigRevision).where(ConfigRevision.phone_id == phone.id)
        )
        rev_list = revisions.scalars().all()
        assert len(rev_list) == 1
        assert rev_list[0].revision_number == 1

    @pytest.mark.asyncio
    async def test_identical_xml_does_not_create_duplicate_revision(self, db, test_tenant, global_admin):
        from app.models.phone import Phone
        from app.models.config_revision import ConfigRevision
        from app.services.provisioning import provision_phone
        from sqlalchemy import select

        phone = Phone(
            tenant_id=test_tenant.id,
            mac_address="0004F2BBBBBB",
            model="VVX350",
            display_name="Dedupe Phone",
            extension="201",
            sip_user="201",
            sip_password_enc=encrypt_sip_password("testpass"),
            sip_domain="pbx.example.com",
        )
        phone.tenant = test_tenant
        db.add(phone)
        await db.flush()

        # Provision twice with same config
        await provision_phone(db=db, phone=phone, requesting_user_id=global_admin.id)
        await provision_phone(db=db, phone=phone, requesting_user_id=global_admin.id)

        revisions = await db.execute(
            select(ConfigRevision).where(ConfigRevision.phone_id == phone.id)
        )
        rev_list = revisions.scalars().all()
        # Same XML → only 1 revision (SHA256 deduplication)
        assert len(rev_list) == 1

    @pytest.mark.asyncio
    async def test_diff_between_two_revisions(self, db, test_tenant, global_admin):
        from app.models.phone import Phone
        from app.services.provisioning import provision_phone, get_revision_diff
        from app.core.encryption import encrypt_sip_password

        phone = Phone(
            tenant_id=test_tenant.id,
            mac_address="0004F2CCCCCC",
            model="VVX501",
            display_name="Diff Phone",
            extension="202",
            sip_user="202",
            sip_password_enc=encrypt_sip_password("pass1"),
            sip_domain="pbx.example.com",
        )
        phone.tenant = test_tenant
        db.add(phone)
        await db.flush()

        # Provision with first password
        await provision_phone(db=db, phone=phone, requesting_user_id=global_admin.id)

        # Change password and force new revision
        phone.sip_password_enc = encrypt_sip_password("pass2")
        await provision_phone(db=db, phone=phone, requesting_user_id=global_admin.id, force_revision=True)

        diff = await get_revision_diff(db=db, phone_id=phone.id, revision_a=1, revision_b=2)
        assert diff["revision_a"] == 1
        assert diff["revision_b"] == 2
        assert diff["diff_text"]  # non-empty
        assert diff["added_lines"] + diff["removed_lines"] > 0


class TestAuthEndpoints:
    @pytest.mark.asyncio
    async def test_login_returns_tokens(self, client, global_admin):
        resp = await client.post("/api/v1/auth/login", json={
            "email": "admin@test.com",
            "password": "testpassword",
        })
        assert resp.status_code == 200
        data = resp.json()
        assert "access_token" in data
        assert "refresh_token" in data

    @pytest.mark.asyncio
    async def test_login_wrong_password_returns_401(self, client):
        resp = await client.post("/api/v1/auth/login", json={
            "email": "admin@test.com",
            "password": "wrongpassword",
        })
        assert resp.status_code == 401

    @pytest.mark.asyncio
    async def test_me_endpoint_requires_auth(self, client):
        resp = await client.get("/api/v1/auth/me")
        assert resp.status_code == 401

    @pytest.mark.asyncio
    async def test_me_returns_user_data(self, client, admin_headers):
        resp = await client.get("/api/v1/auth/me", headers=admin_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert data["email"] == "admin@test.com"
        assert data["role"] == "GLOBAL_ADMIN"


class TestTenantEndpoints:
    @pytest.mark.asyncio
    async def test_list_tenants_requires_auth(self, client):
        resp = await client.get("/api/v1/tenants")
        assert resp.status_code == 401

    @pytest.mark.asyncio
    async def test_create_tenant_global_admin_only(self, client, admin_headers, tenant_admin_headers):
        # TenantAdmin cannot create tenants
        resp = await client.post("/api/v1/tenants", json={
            "slug": "new-tenant",
            "name": "New Tenant",
        }, headers=tenant_admin_headers)
        assert resp.status_code == 403

        # GlobalAdmin can
        resp = await client.post("/api/v1/tenants", json={
            "slug": "new-tenant",
            "name": "New Tenant",
        }, headers=admin_headers)
        assert resp.status_code == 201
        assert resp.json()["slug"] == "new-tenant"

    @pytest.mark.asyncio
    async def test_tenant_admin_cannot_see_other_tenants(self, client, tenant_admin_headers):
        resp = await client.get("/api/v1/tenants", headers=tenant_admin_headers)
        assert resp.status_code == 200
        data = resp.json()
        # TenantAdmin only sees their own tenant
        assert data["total"] == 1
