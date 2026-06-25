"""Unit tests for SIP password encryption/decryption."""
import pytest
from unittest.mock import patch


def test_encrypt_decrypt_roundtrip():
    from app.core.encryption import encrypt_sip_password, decrypt_sip_password
    plaintext = "MyS3cur3P@ssw0rd!"
    encrypted = encrypt_sip_password(plaintext)
    assert encrypted != plaintext
    decrypted = decrypt_sip_password(encrypted)
    assert decrypted == plaintext


def test_encrypted_is_different_each_time():
    from app.core.encryption import encrypt_sip_password
    plaintext = "samepassword"
    enc1 = encrypt_sip_password(plaintext)
    enc2 = encrypt_sip_password(plaintext)
    # Fernet uses random IV, so ciphertexts differ
    assert enc1 != enc2


def test_decrypt_wrong_key_raises():
    import os
    from cryptography.fernet import Fernet
    from app.core.encryption import encrypt_sip_password

    plaintext = "password"
    encrypted = encrypt_sip_password(plaintext)

    # Decrypt with a different key
    other_fernet = Fernet(Fernet.generate_key())
    with pytest.raises(Exception):
        other_fernet.decrypt(encrypted.encode())


def test_empty_password_works():
    from app.core.encryption import encrypt_sip_password, decrypt_sip_password
    encrypted = encrypt_sip_password("")
    assert decrypt_sip_password(encrypted) == ""
