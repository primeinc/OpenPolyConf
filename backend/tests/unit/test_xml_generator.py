"""Unit tests for Polycom XML generation."""
import uuid
import pytest
from types import SimpleNamespace
from lxml import etree

from app.services.xml_generator import XMLGenerator


def make_phone(**kwargs):
    defaults = dict(
        id=uuid.uuid4(),
        mac_address="0004F2123456",
        model="VVX450",
        display_name="Test Phone",
        extension="100",
        sip_user="100",
        sip_domain="pbx.example.com",
        sip_proxy=None,
        sip_registrar=None,
        sip_port=5060,
        sip_transport="UDP",
        timezone="America/New_York",
        vlan_id=None,
        qos_dscp=46,
        template_id=None,
        firmware_id=None,
    )
    defaults.update(kwargs)
    return SimpleNamespace(**defaults)


def make_tenant(**kwargs):
    defaults = dict(
        id=uuid.uuid4(),
        slug="test",
        name="Test Tenant",
        default_sip_server="pbx.example.com",
        default_sip_port=5060,
        default_transport="UDP",
        settings={},
    )
    defaults.update(kwargs)
    return SimpleNamespace(**defaults)


def make_blf(slot_index, target_uri, label=None, type="BLF"):
    return SimpleNamespace(slot_index=slot_index, target_uri=target_uri, label=label, type=type)


def make_speed_dial(position, number, label=None):
    return SimpleNamespace(position=position, number=number, label=label)


@pytest.fixture
def generator():
    return XMLGenerator()


class TestXMLGeneratorRenders:
    """XML renders successfully for all VVX models."""

    @pytest.mark.parametrize("model", ["VVX250", "VVX350", "VVX450", "VVX501", "VVX601"])
    def test_each_model_renders_valid_xml(self, generator, model):
        phone = make_phone(model=model)
        tenant = make_tenant()
        config = {
            "default_proxy": "pbx.example.com",
            "default_registrar": "pbx.example.com",
            "sip_transport": "UDP",
        }
        xml = generator.render_device_config(
            phone=phone,
            tenant=tenant,
            merged_config=config,
            blf_entries=[],
            speed_dials=[],
            sip_password_plaintext="testpassword",
            revision_number=1,
            boot_server="https://provision.example.com/polycom/test",
        )
        assert xml.strip().startswith("<?xml")
        # Must parse as valid XML
        root = etree.fromstring(xml.encode())
        assert root.tag == "APPLICATION"

    def test_sip_password_present_in_xml(self, generator):
        phone = make_phone()
        tenant = make_tenant()
        xml = generator.render_device_config(
            phone=phone, tenant=tenant,
            merged_config={},
            blf_entries=[],
            speed_dials=[],
            sip_password_plaintext="S3cr3tP@ss!",
            revision_number=1,
            boot_server="https://test.example.com",
        )
        assert "S3cr3tP@ss!" in xml

    def test_sip_user_in_xml(self, generator):
        phone = make_phone(sip_user="ext200")
        tenant = make_tenant()
        xml = generator.render_device_config(
            phone=phone, tenant=tenant,
            merged_config={},
            blf_entries=[],
            speed_dials=[],
            sip_password_plaintext="pass",
            revision_number=1,
            boot_server="",
        )
        assert "ext200" in xml

    def test_blf_entries_rendered(self, generator):
        phone = make_phone()
        tenant = make_tenant()
        blf = [
            make_blf(0, "1001", label="Alice"),
            make_blf(1, "1002", label="Bob"),
        ]
        xml = generator.render_device_config(
            phone=phone, tenant=tenant,
            merged_config={},
            blf_entries=blf,
            speed_dials=[],
            sip_password_plaintext="pass",
            revision_number=1,
            boot_server="",
        )
        assert "1001" in xml
        assert "Alice" in xml
        assert "1002" in xml
        assert "Bob" in xml

    def test_speed_dials_rendered(self, generator):
        phone = make_phone()
        tenant = make_tenant()
        speed_dials = [
            make_speed_dial(1, "9001", label="Support"),
        ]
        xml = generator.render_device_config(
            phone=phone, tenant=tenant,
            merged_config={},
            blf_entries=[],
            speed_dials=speed_dials,
            sip_password_plaintext="pass",
            revision_number=1,
            boot_server="",
        )
        assert "9001" in xml
        assert "Support" in xml

    def test_empty_blf_no_error(self, generator):
        phone = make_phone()
        tenant = make_tenant()
        xml = generator.render_device_config(
            phone=phone, tenant=tenant,
            merged_config={},
            blf_entries=[],
            speed_dials=[],
            sip_password_plaintext="pass",
            revision_number=1,
            boot_server="",
        )
        assert xml  # non-empty

    def test_vlan_in_xml_when_set(self, generator):
        phone = make_phone(vlan_id=100)
        tenant = make_tenant()
        xml = generator.render_device_config(
            phone=phone, tenant=tenant,
            merged_config={},
            blf_entries=[],
            speed_dials=[],
            sip_password_plaintext="pass",
            revision_number=1,
            boot_server="",
        )
        assert "100" in xml

    def test_master_config_renders(self, generator):
        tenant = make_tenant()
        xml = generator.render_master_config(
            tenant=tenant,
            boot_server="https://provision.example.com/polycom/test",
        )
        assert "<?xml" in xml
        root = etree.fromstring(xml.encode())
        assert root.tag == "APPLICATION"
        # Must contain $PN macro (literal, not expanded)
        assert "$PN" in xml
