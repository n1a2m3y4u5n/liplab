"""Outer ASGI middleware: request id, security headers (§6.6), per-IP anonymous rate limit, body-size cap."""
from __future__ import annotations

import json
import math

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from ..errors import problem_body
from ..ids import uuid7

API_CSP = (
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; "
    "media-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'"
)
# Swagger UI (dev only) loads its bundle from jsdelivr.
DOCS_CSP = (
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data: https://fastapi.tiangolo.com; "
    "object-src 'none'; frame-ancestors 'none'"
)
SECURITY_HEADERS = [
    (b"strict-transport-security", b"max-age=63072000; includeSubDomains"),
    (b"x-content-type-options", b"nosniff"),
    (b"referrer-policy", b"no-referrer"),
    (b"permissions-policy", b"microphone=(self), camera=()"),
    (b"cache-control", b"no-store"),
    (b"x-frame-options", b"DENY"),
    (b"cross-origin-opener-policy", b"same-origin"),
    (b"cross-origin-resource-policy", b"same-site"),
]


class EdgeMiddleware:
    def __init__(self, app: ASGIApp, docs_prefix: str = "/api/v1/docs") -> None:
        self.app = app
        self.docs_prefix = docs_prefix

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request_id = str(uuid7())
        scope.setdefault("state", {})["request_id"] = request_id
        fastapi_app = scope["app"]
        settings = fastapi_app.state.settings
        csp = DOCS_CSP if scope["path"].startswith(self.docs_prefix) else API_CSP

        def add_headers(message: Message) -> None:
            headers = list(message.get("headers", []))
            present = {k.lower() for k, _ in headers}
            for k, v in SECURITY_HEADERS:
                if k not in present:
                    headers.append((k, v))
            headers.append((b"content-security-policy", csp.encode()))
            headers.append((b"x-request-id", request_id.encode()))
            message["headers"] = headers

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                add_headers(message)
            await send(message)

        # Body cap (declared length). Routes that take uploads enforce their own tighter limits.
        headers = dict(scope.get("headers", []))
        declared = headers.get(b"content-length")
        if declared is not None and declared.isdigit() and int(declared) > settings.max_body_bytes:
            await _problem(send_with_headers, 413, "PAYLOAD_TOO_LARGE", request_id)
            return

        ip = _client_ip(scope, headers, settings.trusted_ip_header)
        allowed, retry = fastapi_app.state.limiter.hit("anon.default", ip)
        if not allowed:
            await _problem(send_with_headers, 429, "RATE_LIMITED", request_id, retry_after=retry)
            return
        await self.app(scope, receive, send_with_headers)


def _client_ip(scope: Scope, headers: dict[bytes, bytes], trusted: str | None) -> str:
    if trusted:
        value = headers.get(trusted.lower().encode())
        if value:
            return value.decode("latin-1").strip()
    client = scope.get("client")
    return client[0] if client else "unknown"


async def _problem(send: Send, status: int, code: str, request_id: str, retry_after: float | None = None) -> None:
    body = json.dumps(problem_body(status, code, None, request_id), ensure_ascii=False).encode()
    headers = [(b"content-type", b"application/problem+json"), (b"content-length", str(len(body)).encode())]
    if retry_after is not None:
        headers.append((b"retry-after", str(max(1, math.ceil(retry_after))).encode()))
    await send({"type": "http.response.start", "status": status, "headers": headers})
    await send({"type": "http.response.body", "body": body})
