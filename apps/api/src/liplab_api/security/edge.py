"""Outer ASGI middleware: request id, security headers (§6.6), per-IP anonymous rate limit, body-size cap."""
from __future__ import annotations

import asyncio
import hashlib
import json
import math
import time

from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from ..errors import problem_body
from ..ids import uuid7
from .ratelimit import hit_ip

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


# 서버가 그리는 HTML 폼 화면(문의·계정 삭제·개발용 시험 로그인). 이 화면은 Referrer-Policy 가 no-referrer 이면 크롬이 폼 POST 에
# `Origin: null` 을 보내 check_origin_if_present 가 403 CSRF_FAILED 로 막는다(Google Play 용 /account/delete 가 실제로 막혔음).
# 이 경로의 응답만 same-origin 으로 낮춘다: 같은 출처로 보낼 때만 Referer·Origin 이 실리고 다른 사이트로는 아무것도 새지 않는다.
# Origin 검사는 느슨하게 하지 않는다. 새 폼 화면을 만들면 여기에 경로를 더할 것.
FORM_PAGE_PREFIXES = ("/account/", "/api/v1/auth/oauth/dev/")
FORM_PAGE_PATHS = frozenset({"/contact"})


def is_form_page(path: str) -> bool:
    return path in FORM_PAGE_PATHS or path.startswith(FORM_PAGE_PREFIXES)


class BodyTimeout(HTTPException):
    """408 ``REQUEST_TIMEOUT``: the body stalled (slowloris) or took too long overall (Settings.body_idle_s/body_total_s)."""

    def __init__(self) -> None:
        super().__init__(status_code=408)


class BodyTooLarge(HTTPException):
    """413, rendered as problem+json ``PAYLOAD_TOO_LARGE`` by the HTTPException handler (errors.py).

    An ``HTTPException`` on purpose: FastAPI re-raises those from body parsing instead of turning them into a 400."""

    def __init__(self) -> None:
        super().__init__(status_code=413)


async def read_capped(request: Request, limit: int) -> bytes:
    """Read a raw body but stop at ``limit`` bytes, chunked or not (for routes with a cap below the app-wide one)."""
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit:
        raise BodyTooLarge()
    parts: list[bytes] = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > limit:
            raise BodyTooLarge()
        parts.append(chunk)
    return b"".join(parts)


class CorsCredentialsTidy:
    """Drop a lone ``Access-Control-Allow-Credentials`` when there is no ``Access-Control-Allow-Origin``. Starlette's
    CORSMiddleware sends ACAC: true even for a disallowed origin (harmless — without ACAO a browser shares nothing — but
    untidy, RED 2026-12-15). Must sit OUTSIDE CORSMiddleware so it sees the final CORS headers."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def tidy(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = message["headers"]
                if message["status"] == 400 and scope["method"] == "OPTIONS":
                    _count_bad_preflight(scope)
                has_acao = any(k.lower() == b"access-control-allow-origin" for k, _ in headers)
                if not has_acao:
                    message = {**message, "headers": [(k, v) for k, v in headers if k.lower() != b"access-control-allow-credentials"]}
            await send(message)

        await self.app(scope, receive, tidy)


class EdgeMiddleware:
    def __init__(self, app: ASGIApp, docs_prefix: str = "/api/v1/docs") -> None:
        self.app = app
        self.docs_prefix = docs_prefix
        self.inflight = 0  # API requests being handled right now (one process; see Settings.max_inflight)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request_id = str(uuid7())
        scope.setdefault("state", {})["request_id"] = request_id
        fastapi_app = scope["app"]
        settings = fastapi_app.state.settings
        headers = dict(scope.get("headers", []))
        ip = _client_ip(scope, headers, settings.trusted_ip_header)
        scope["state"]["client_ip"] = ip  # 보안 카운터(seclog)가 거절 응답을 만드는 곳에서 읽는다
        counters = getattr(fastapi_app.state, "seclog", None)
        csp = DOCS_CSP if scope["path"].startswith(self.docs_prefix) else API_CSP
        # 개발 환경의 시험용 소셜 로그인 화면만 같은 출처 틀(태블릿 보기 등) 안에서 열리게 한다. 운영은 그대로 DENY.
        frame_self = (
            settings.env == "dev"
            and getattr(settings, "oauth_dev_provider", False)
            and scope["path"].startswith("/api/v1/auth/oauth/")
        )
        if frame_self:
            csp = csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'")

        form_page = is_form_page(scope["path"])

        def add_headers(message: Message) -> None:
            headers = list(message.get("headers", []))
            present = {k.lower() for k, _ in headers}
            for k, v in SECURITY_HEADERS:
                if k not in present:
                    if frame_self and k == b"x-frame-options":
                        v = b"SAMEORIGIN"
                    if form_page and k == b"referrer-policy":
                        v = b"same-origin"
                    headers.append((k, v))
            # 공개 HTML 화면(/terms·/privacy·/contact·/account/*): Cloudflare 가 분석 비컨·봇 검사 스크립트를 끼워 넣지 않게
            # no-transform 을 붙인다(끼워 넣은 스크립트는 CSP 에 막혀 콘솔 오류만 낸다. 앱 화면은 serve.py 가 같은 일을 함).
            ctype = next((v for k, v in headers if k.lower() == b"content-type"), b"")
            if ctype.startswith(b"text/html"):
                headers = [(k, v + b", no-transform") if k.lower() == b"cache-control" and b"no-transform" not in v else (k, v)
                           for k, v in headers]
            headers.append((b"content-security-policy", csp.encode()))
            headers.append((b"x-request-id", request_id.encode()))
            message["headers"] = headers

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                add_headers(message)
            await send(message)

        # Body cap, app-wide and before routing, auth or JSON parsing. A declared length over it is refused without
        # reading; a chunked (or lying) body is counted as it arrives and refused at the first byte over it. Routes
        # with a tighter cap (speaking audio, billing webhooks) also count with read_capped().
        # Support image uploads allow up to 5 MB per single image (verified & EXIF-stripped in the route).
        limit = 5 * 1024 * 1024 if scope["path"] == "/api/v1/support/attachments" else settings.max_body_bytes
        declared = headers.get(b"content-length")
        if declared is not None and declared.isdigit() and int(declared) > limit:
            if counters is not None:
                counters.record("big", scope["path"], ip)
            await _problem(send_with_headers, 413, "PAYLOAD_TOO_LARGE", request_id)
            return

        # Rate limit before routing. A request that carries a credential is counted per credential first (one account's
        # flood stops at its own bucket and barely touches the IP's), then against a per-IP ceiling that grows with the
        # verified accounts behind that IP (a school on one Wi-Fi). Without a credential: the per-IP anon bucket.
        # A made-up credential only gets its own bucket and still meets the ceiling, which grows only with accounts
        # the API verified (deps.current_principal). Fine-grained per-account limits run in the routes.
        state = fastapi_app.state
        cred = _credential(headers, settings.cookie_name)
        if cred is not None:
            allowed, retry = state.limiter.hit("edge.cred", hashlib.sha256(cred).hexdigest()[:32])
            if allowed:
                allowed, retry = hit_ip(state, settings, "edge.ip", ip)
        else:
            allowed, retry = hit_ip(state, settings, "anon.default", ip)
        if not allowed:
            if counters is not None:
                counters.record("rate_limited", scope["path"], ip)
            await _problem(send_with_headers, 429, "RATE_LIMITED", request_id, retry_after=retry)
            return

        # In-flight cap: past it, answer at once (503 + Retry-After) instead of queueing without bound. Health stays open
        # so the watchdog does not restart a server that is only busy.
        cap = getattr(settings, "max_inflight", 0)
        if cap and self.inflight >= cap and not scope["path"].endswith("/health"):
            await _problem(send_with_headers, 503, "SERVER_BUSY", request_id, retry_after=2)
            return

        received = 0
        started = False
        body_done = False
        idle_s = getattr(settings, "body_idle_s", 0) or None
        total_s = getattr(settings, "body_total_s", 0) or None
        deadline: float | None = None

        async def capped_receive() -> Message:
            # Slow bodies (slowloris): every chunk must come within idle_s and the whole body within total_s. After the
            # body is complete, receive() only waits for a disconnect, which must never time out.
            nonlocal received, body_done, deadline
            if body_done or (idle_s is None and total_s is None):
                message = await receive()
            else:
                now = time.monotonic()
                if deadline is None and total_s is not None:
                    deadline = now + total_s
                wait = idle_s
                if deadline is not None:
                    left = deadline - now
                    wait = left if wait is None else min(wait, left)
                try:
                    message = await asyncio.wait_for(receive(), max(wait, 0.001))
                except TimeoutError:
                    raise BodyTimeout() from None
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    raise BodyTooLarge()
                if not message.get("more_body", False):
                    body_done = True
            else:
                body_done = True
            return message

        async def send_tracked(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send_with_headers(message)

        self.inflight += 1
        try:
            await self.app(scope, capped_receive, send_tracked)
        except (BodyTooLarge, BodyTimeout) as exc:
            # Normally the route's exception handler renders it; this covers a read outside a route.
            if started:
                raise
            if isinstance(exc, BodyTimeout):
                await _problem(send_with_headers, 408, "REQUEST_TIMEOUT", request_id)
            else:
                if counters is not None:
                    counters.record("big", scope["path"], ip)
                await _problem(send_with_headers, 413, "PAYLOAD_TOO_LARGE", request_id)
        finally:
            self.inflight -= 1


def _credential(headers: dict[bytes, bytes], cookie_name: str) -> bytes | None:
    """The Bearer token or the session cookie value as sent (not verified here), or None."""
    auth = headers.get(b"authorization")
    if auth and auth[:7].lower() == b"bearer " and auth[7:].strip():
        return auth[7:].strip()
    cookie = headers.get(b"cookie")
    if cookie:
        prefix = cookie_name.encode() + b"="
        for part in cookie.split(b";"):
            part = part.strip()
            if part.startswith(prefix) and len(part) > len(prefix):
                return part[len(prefix):]
    return None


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


def _count_bad_preflight(scope: Scope) -> None:
    """허용 목록 밖 Origin 의 CORS 사전 요청(OPTIONS)을 CORSMiddleware 가 400 으로 막았다: origin 으로 센다."""
    try:
        state = scope["app"].state
        counters = getattr(state, "seclog", None)
        if counters is not None:
            headers = dict(scope.get("headers", []))
            counters.record("origin", scope["path"], _client_ip(scope, headers, state.settings.trusted_ip_header))
    except Exception:  # noqa: BLE001 - 세기가 응답을 막으면 안 된다
        pass
