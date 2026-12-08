"""Log redaction (05-architecture §6.5): no client IPs, URLs, tokens, emails or exception payloads in logs.

Ported from the old backend's security_logging.py and extended with a generic redactor.
"""
from __future__ import annotations

import logging
import re

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_BEARER = re.compile(r"(?i)bearer\s+[\w\-.~+/=]+")
_COOKIE = re.compile(r"(?i)(lp_sid=)[^;\s]+")
_LONG_TOKEN = re.compile(r"\b[A-Za-z0-9_\-]{40,}\b")


def redact(text: str) -> str:
    text = _EMAIL.sub("[email]", text)
    text = _BEARER.sub("Bearer [token]", text)
    text = _COOKIE.sub(r"\1[token]", text)
    return _LONG_TOKEN.sub("[token]", text)


class AccessPrivacyFilter(logging.Filter):
    """uvicorn.access: drop client address and request target (query strings can hold free text)."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple) and len(record.args) == 5:
            _, method, _, version, status = record.args
            record.args = ("[client]", method, "[request]", version, status)
        else:
            record.msg, record.args = "access request", ()
        return True


class ExceptionPrivacyFilter(logging.Filter):
    """uvicorn.error: keep the exception type only (DB parameters and bodies can carry personal data)."""

    def filter(self, record: logging.LogRecord) -> bool:
        if record.exc_info:
            record.msg = "ASGI error: %s"
            record.args = (record.exc_info[0].__name__ if record.exc_info[0] else "Exception",)
            record.exc_info = record.exc_text = None
        return True


class RedactFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        try:
            message = record.getMessage()
        except Exception:  # noqa: BLE001 - a broken format string must not break logging
            return True
        record.msg, record.args = redact(message), ()
        return True


def install() -> None:
    access = logging.getLogger("uvicorn.access")
    if not any(isinstance(f, AccessPrivacyFilter) for f in access.filters):
        access.addFilter(AccessPrivacyFilter())
    errors = logging.getLogger("uvicorn.error")
    if not any(isinstance(f, ExceptionPrivacyFilter) for f in errors.filters):
        errors.addFilter(ExceptionPrivacyFilter())
    app_log = logging.getLogger("liplab")
    if not any(isinstance(f, RedactFilter) for f in app_log.filters):
        app_log.addFilter(RedactFilter())
