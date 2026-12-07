import hashlib
import hmac
import secrets
import time
from typing import Optional


def sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def generate_secure_token(num_bytes: int = 24) -> str:
    return secrets.token_urlsafe(num_bytes)


def verify_internal_signature(
    secret: str,
    timestamp: Optional[str],
    raw_body: bytes,
    signature_header: Optional[str],
    max_skew_seconds: int = 300,
) -> bool:
    if not secret or not timestamp or not signature_header:
        return False
    try:
        ts_int = int(timestamp)
    except ValueError:
        return False
    if abs(int(time.time()) - ts_int) > max_skew_seconds:
        return False

    clean_sig = signature_header.removeprefix("sha256=").strip().lower()
    message = f"{timestamp}.".encode("utf-8") + raw_body
    expected = hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest().lower()
    return hmac.compare_digest(clean_sig, expected)


def verify_whatsapp_hub_signature(
    app_secret: str,
    raw_body: bytes,
    signature_header: Optional[str],
) -> bool:
    """Validates Meta X-Hub-Signature-256 header against raw request body."""
    if not app_secret or not signature_header:
        return False
    if not signature_header.startswith("sha256="):
        return False
    provided = signature_header.removeprefix("sha256=").strip().lower()
    expected = hmac.new(app_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest().lower()
    return hmac.compare_digest(provided, expected)
