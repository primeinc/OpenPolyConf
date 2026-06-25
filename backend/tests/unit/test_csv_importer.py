"""Unit tests for bulk CSV phone import."""
import pytest
import pytest_asyncio


VALID_CSV = """mac_address,model,display_name,extension,sip_user,sip_password,sip_domain,sip_port,sip_transport
00:04:F2:12:34:56,VVX450,Alice Smith,100,100,password1,pbx.example.com,5060,UDP
0004F2789ABC,VVX350,Bob Jones,101,101,password2,pbx.example.com,5060,UDP
"""

INVALID_MAC_CSV = """mac_address,model,sip_user,sip_password,sip_domain
NOTAMAC,VVX450,100,pass,pbx.example.com
"""

INVALID_MODEL_CSV = """mac_address,model,sip_user,sip_password,sip_domain
0004F2AABBCC,VVX999,100,pass,pbx.example.com
"""

MISSING_REQUIRED_CSV = """mac_address,model,sip_user,sip_password,sip_domain
0004F2AABBDD,VVX450,,pass,pbx.example.com
"""

DUPLICATE_MAC_CSV = """mac_address,model,sip_user,sip_password,sip_domain
0004F2112233,VVX450,100,pass,pbx.example.com
0004F2112233,VVX450,101,pass,pbx.example.com
"""


class TestCSVImporter:
    @pytest.mark.asyncio
    async def test_valid_csv_dry_run(self, db, test_tenant):
        from app.services.csv_importer import import_phones_from_csv

        result = await import_phones_from_csv(
            db=db,
            csv_content=VALID_CSV,
            tenant_id=test_tenant.id,
            dry_run=True,
        )
        assert result.dry_run is True
        assert result.total_rows == 2
        assert result.valid_rows == 2
        assert result.invalid_rows == 0
        assert result.imported_count == 0  # dry run — nothing imported

    @pytest.mark.asyncio
    async def test_valid_csv_commit(self, db, test_tenant):
        from app.services.csv_importer import import_phones_from_csv
        from app.models.phone import Phone
        from sqlalchemy import select

        result = await import_phones_from_csv(
            db=db,
            csv_content=VALID_CSV,
            tenant_id=test_tenant.id,
            dry_run=False,
        )
        assert result.imported_count == 2
        assert result.invalid_rows == 0

        # Verify phones in DB
        phones = await db.execute(select(Phone).where(Phone.tenant_id == test_tenant.id))
        created = phones.scalars().all()
        macs = {p.mac_address for p in created}
        assert "0004F2123456" in macs
        assert "0004F2789ABC" in macs

    @pytest.mark.asyncio
    async def test_invalid_mac_reported(self, db, test_tenant):
        from app.services.csv_importer import import_phones_from_csv

        result = await import_phones_from_csv(
            db=db, csv_content=INVALID_MAC_CSV, tenant_id=test_tenant.id, dry_run=True
        )
        assert result.invalid_rows == 1
        assert len(result.errors) == 1

    @pytest.mark.asyncio
    async def test_invalid_model_reported(self, db, test_tenant):
        from app.services.csv_importer import import_phones_from_csv

        result = await import_phones_from_csv(
            db=db, csv_content=INVALID_MODEL_CSV, tenant_id=test_tenant.id, dry_run=True
        )
        assert result.invalid_rows >= 1

    @pytest.mark.asyncio
    async def test_duplicate_mac_in_csv_reported(self, db, test_tenant):
        from app.services.csv_importer import import_phones_from_csv

        result = await import_phones_from_csv(
            db=db, csv_content=DUPLICATE_MAC_CSV, tenant_id=test_tenant.id, dry_run=True
        )
        assert result.invalid_rows >= 1
        assert any("Duplicate" in str(e.errors) for e in result.errors)

    @pytest.mark.asyncio
    async def test_dry_run_makes_no_db_changes(self, db, test_tenant):
        from app.services.csv_importer import import_phones_from_csv
        from app.models.phone import Phone
        from sqlalchemy import select

        # Get count before
        before = await db.execute(select(Phone).where(Phone.tenant_id == test_tenant.id))
        before_count = len(before.scalars().all())

        await import_phones_from_csv(
            db=db, csv_content=VALID_CSV, tenant_id=test_tenant.id, dry_run=True
        )

        # Rollback (conftest does this) but count should be same within the session
        after = await db.execute(select(Phone).where(Phone.tenant_id == test_tenant.id))
        after_count = len(after.scalars().all())
        assert after_count == before_count
