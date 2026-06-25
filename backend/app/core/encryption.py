from __future__ import annotations

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import get_settings

settings = get_settings()

# Initialise Fernet once at module load. The key must be a valid 32-byte
# URL-safe base64-encoded value (generated with Fernet.generate_key()).
_fernet = Fernet(settings.fernet_key.encode() if isinstance(settings.fernet_key, str) else settings.fernet_key)


def encrypt_sip_password(plaintext: str) -> str:
    """
    Symmetrically encrypt a SIP password using Fernet (AES-128-CBC + HMAC-SHA256).

    :param plaintext: The raw SIP password. NEVER logged.
    :return: URL-safe base64-encoded ciphertext string.
    """
    if not plaintext:
        raise ValueError("plaintext SIP password must not be empty")
    token: bytes = _fernet.encrypt(plaintext.encode("utf-8"))
    return token.decode("utf-8")


def decrypt_sip_password(ciphertext: str) -> str:
    """
    Decrypt a Fernet-encrypted SIP password.

    :param ciphertext: The encrypted token previously returned by encrypt_sip_password.
    :return: Plaintext SIP password string.
    :raises ValueError: If the token is invalid, tampered with, or expired.
    """
    if not ciphertext:
        raise ValueError("ciphertext must not be empty")
    try:
        plaintext_bytes: bytes = _fernet.decrypt(
            ciphertext.encode("utf-8") if isinstance(ciphertext, str) else ciphertext
        )
    except InvalidToken as exc:
        # Do NOT include ciphertext or any partial decryption data in the error.
        raise ValueError("SIP password decryption failed: invalid or tampered token") from exc
    return plaintext_bytes.decode("utf-8")
