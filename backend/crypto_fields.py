"""AES-256-GCM encryption for sensitive data stored in MongoDB.

* Key: DATA_ENCRYPTION_KEY = 32 random bytes, base64 encoded (generate with
  `python -c "import os,base64;print(base64.b64encode(os.urandom(32)).decode())"`).
  Keep it secret and never change it without re-encrypting, or encrypted data cannot be read.
* Format: "enc:v1:" + base64(nonce[12] + ciphertext + tag[16]). A fresh random nonce is used for
  every value; GCM also authenticates the data, so tampering is detected.
* Without a key (local development) values are stored as plain text and a warning is logged.
  Reading always works for both encrypted and older plain-text values.
"""
import base64
import logging
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

PREFIX = "enc:v1:"
logger = logging.getLogger("talentverify.crypto")
_aes = None
_warned = False


def _cipher():
    global _aes, _warned
    if _aes is not None:
        return _aes
    raw = os.getenv("DATA_ENCRYPTION_KEY", "").strip()
    if not raw:
        if not _warned:
            logger.warning("DATA_ENCRYPTION_KEY is not set: sensitive fields are stored without encryption.")
            _warned = True
        return None
    key = base64.b64decode(raw)
    if len(key) != 32:
        raise ValueError("DATA_ENCRYPTION_KEY must be 32 bytes (base64) for AES-256.")
    _aes = AESGCM(key)
    return _aes


def encryption_enabled():
    return _cipher() is not None


def is_encrypted(value):
    return isinstance(value, str) and value.startswith(PREFIX)


def encrypt(value):
    """Encrypt a string. Empty values and already-encrypted values are returned unchanged."""
    if value is None or value == "" or is_encrypted(value):
        return value
    aes = _cipher()
    if aes is None:
        return value
    nonce = os.urandom(12)
    data = aes.encrypt(nonce, str(value).encode("utf-8"), None)
    return PREFIX + base64.b64encode(nonce + data).decode("ascii")


def decrypt(value):
    """Decrypt a value written by encrypt(). Plain-text values are returned unchanged."""
    if not is_encrypted(value):
        return value
    aes = _cipher()
    if aes is None:
        return ""          # encrypted data but no key configured: never return ciphertext
    try:
        raw = base64.b64decode(value[len(PREFIX):])
        return aes.decrypt(raw[:12], raw[12:], None).decode("utf-8")
    except Exception:
        logger.error("Could not decrypt a stored value (wrong DATA_ENCRYPTION_KEY or corrupted data).")
        return ""


def encrypt_bytes(data):
    """Encrypt binary data (uploaded CV files). Returns bytes: b"enc1" + nonce + ciphertext."""
    aes = _cipher()
    if aes is None or not data:
        return data
    nonce = os.urandom(12)
    return b"enc1" + nonce + aes.encrypt(nonce, bytes(data), None)


def decrypt_bytes(data):
    if not isinstance(data, (bytes, bytearray)) or not bytes(data).startswith(b"enc1"):
        return data
    aes = _cipher()
    if aes is None:
        return b""
    raw = bytes(data)[4:]
    return aes.decrypt(raw[:12], raw[12:], None)


# Fields encrypted at rest, per collection
SENSITIVE_FIELDS = {
    "users": ("phone",),
    "candidates": ("phone",),
    "cv_documents": ("text", "raw_text", "extracted_text"),
}


def encrypt_fields(collection, document):
    """Return a copy of `document` with the sensitive fields of `collection` encrypted."""
    if not isinstance(document, dict):
        return document
    fields = SENSITIVE_FIELDS.get(collection, ())
    return {k: (encrypt(v) if k in fields and isinstance(v, str) else v) for k, v in document.items()}


def decrypt_document(document):
    """Recursively decrypt every encrypted string in a document (for API responses)."""
    if isinstance(document, dict):
        return {k: decrypt_document(v) for k, v in document.items()}
    if isinstance(document, list):
        return [decrypt_document(v) for v in document]
    return decrypt(document) if is_encrypted(document) else document
