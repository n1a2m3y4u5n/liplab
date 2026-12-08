"""Envelope field encryption (05-architecture §6.4).

KEK (env, versioned)  --AES-256-GCM-->  per-owner DEK (key_ring.dek_wrapped)
DEK                   --AES-256-GCM-->  field = "v1." + b64url(nonce12 | ct | tag16), AAD = table|column|row_id
email_bidx = HMAC-SHA256(LIPLAB_BIDX_KEY, normalize(email))
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import os
import unicodedata
from typing import Protocol

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

FIELD_PREFIX = "v1."
NONCE_LEN = 12


class CryptoError(Exception):
    """Decryption failed (wrong key, tampered data or wrong AAD)."""


class KeyDestroyed(CryptoError):
    """The owner's DEK was destroyed (deletion = key destruction)."""


class KeyProvider(Protocol):
    active_version: str

    def kek(self, version: str) -> bytes: ...


class StaticKeyProvider:
    """KEKs from settings/env. Swap for a KMS-backed provider later without touching callers."""

    def __init__(self, keks: dict[str, bytes], active_version: str) -> None:
        if active_version not in keks:
            raise ValueError("active KEK version is not loaded")
        for key in keks.values():
            if len(key) != 32:
                raise ValueError("KEK must be 32 bytes")
        self._keks = dict(keks)
        self.active_version = active_version

    def kek(self, version: str) -> bytes:
        try:
            return self._keks[version]
        except KeyError as exc:
            raise CryptoError(f"KEK {version} is not loaded") from exc

    @property
    def versions(self) -> list[str]:
        return sorted(self._keks)


def b64e(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def b64d(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def new_dek() -> bytes:
    return AESGCM.generate_key(bit_length=256)


def _wrap_aad(owner_type: str, owner_id: str) -> bytes:
    return f"liplab:dek|{owner_type}|{owner_id}".encode()


def wrap_dek(provider: KeyProvider, dek: bytes, owner_type: str, owner_id: str) -> tuple[bytes, str]:
    version = provider.active_version
    nonce = os.urandom(NONCE_LEN)
    wrapped = nonce + AESGCM(provider.kek(version)).encrypt(nonce, dek, _wrap_aad(owner_type, owner_id))
    return wrapped, version


def unwrap_dek(provider: KeyProvider, wrapped: bytes, version: str, owner_type: str, owner_id: str) -> bytes:
    try:
        return AESGCM(provider.kek(version)).decrypt(wrapped[:NONCE_LEN], wrapped[NONCE_LEN:], _wrap_aad(owner_type, owner_id))
    except InvalidTag as exc:
        raise CryptoError("DEK unwrap failed") from exc


def field_aad(table: str, column: str, row_id: str) -> str:
    return f"{table}|{column}|{row_id}"


def encrypt_field(dek: bytes, plaintext: bytes, aad: str) -> str:
    nonce = os.urandom(NONCE_LEN)
    return FIELD_PREFIX + b64e(nonce + AESGCM(dek).encrypt(nonce, plaintext, aad.encode()))


def decrypt_field(dek: bytes, token: str, aad: str) -> bytes:
    if not token.startswith(FIELD_PREFIX):
        raise CryptoError("unknown field format")
    raw = b64d(token[len(FIELD_PREFIX):])
    try:
        return AESGCM(dek).decrypt(raw[:NONCE_LEN], raw[NONCE_LEN:], aad.encode())
    except InvalidTag as exc:
        raise CryptoError("field decrypt failed") from exc


def normalize_email(email: str) -> str:
    return unicodedata.normalize("NFKC", email).strip().lower()


def blind_index(key: bytes, email: str) -> str:
    return hmac.new(key, normalize_email(email).encode(), hashlib.sha256).hexdigest()


def keyed_hash(key: bytes, value: str) -> str:
    return hmac.new(key, value.encode(), hashlib.sha256).hexdigest()
