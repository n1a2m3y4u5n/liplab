"""CSRF for cookie sessions (05-architecture §6.2).

A state-changing request authenticated by the session cookie must pass all three:
1. ``Origin`` is an allowed origin (or, without Origin, ``Sec-Fetch-Site: same-origin``);
2. ``X-CSRF-Token`` equals HMAC(session.csrf_secret, session id);
3. the body is not a CORS-"simple" type (forms cannot send JSON / audio/wav without a preflight).
Bearer requests (native apps) are exempt.
"""
from __future__ import annotations

import hashlib
import hmac
import uuid

from fastapi import Request

from ..config import Settings
from ..errors import AppError
from .crypto import b64e

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
ALLOWED_BODY_TYPES = frozenset({
    "application/json", "application/problem+json",
    "audio/wav", "audio/x-wav", "audio/wave",
    "image/png", "image/jpeg", "image/webp",
})


def csrf_token(csrf_secret: bytes, session_id: uuid.UUID) -> str:
    return b64e(hmac.new(csrf_secret, b"csrf|" + session_id.bytes, hashlib.sha256).digest())


def allowed_origins(settings: Settings) -> set[str]:
    return {o.rstrip("/") for o in (*settings.cors_origins, *settings.same_origins)}


def origin_ok(request: Request, settings: Settings) -> bool:
    origin = request.headers.get("origin")
    if origin is not None:
        return origin.rstrip("/") in allowed_origins(settings)
    return request.headers.get("sec-fetch-site") == "same-origin"


def check_origin_if_present(request: Request, settings: Settings) -> None:
    """For unauthenticated POSTs (login, signup): block cross-site login CSRF when the browser says where it came from."""
    origin = request.headers.get("origin")
    # The app's own origins (capacitor://localhost …) may call the cookie-less routes too: the app signs in with tokens,
    # and a cookie a foreign origin got cannot be used by it (cookie requests still check ``allowed_origins`` only).
    app = {o.rstrip("/") for o in settings.app_origins}
    if origin is not None and origin.rstrip("/") not in allowed_origins(settings) | app:
        raise AppError(403, "CSRF_FAILED", sec_kind="origin")
    if request.headers.get("sec-fetch-site") == "cross-site":
        raise AppError(403, "CSRF_FAILED", sec_kind="origin")


def check_cookie_request(request: Request, settings: Settings, csrf_secret: bytes, session_id: uuid.UUID) -> None:
    if request.method in SAFE_METHODS:
        return
    if not origin_ok(request, settings):
        raise AppError(403, "CSRF_FAILED", extra={"reason": "origin"})
    sent = request.headers.get("x-csrf-token", "")
    if not sent or not hmac.compare_digest(sent, csrf_token(csrf_secret, session_id)):
        raise AppError(403, "CSRF_FAILED", extra={"reason": "token"})
    content_type = request.headers.get("content-type")
    if content_type is not None:
        media = content_type.split(";", 1)[0].strip().lower()
        if media not in ALLOWED_BODY_TYPES:
            raise AppError(403, "CSRF_FAILED", extra={"reason": "content-type"})
    elif request.headers.get("content-length", "0") not in ("", "0") or "transfer-encoding" in request.headers:
        raise AppError(403, "CSRF_FAILED", extra={"reason": "content-type"})
