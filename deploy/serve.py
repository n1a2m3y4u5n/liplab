"""liplab-next 데모 진입점: API 앱 위에 앱 화면과 개발용 파일 경로를 붙인다(API 코드는 그대로).

실행: uvicorn serve:app --host 0.0.0.0 --port 8080   (start.sh)

경로
  /api/*          기존 FastAPI 앱 그대로(EdgeMiddleware 의 보안 머리글·속도 제한 포함)
  /account/*      같은 API 앱의 공개 화면(웹 계정 삭제 요청, 메일 확인 링크)
  /terms /privacy /contact  이용약관·개인정보 처리방침(지난 판 /terms/history 등)·로그인 전 문의. 같은 API 앱의 공개 화면
  /               PC 로 처음 온 손님(로그인 쿠키 없음)·검색 로봇 → 소개 페이지(web/landing.html), 그 밖(로그인 됨·휴대폰·
                  ?theme= 같은 앱 질의) → 앱 화면(web/ 의 index.html, 같은 출처, 해시 라우팅). 해시(#/auth/done 등)는 서버에
                  안 오므로 소개 페이지 맨 앞 스크립트가 해시가 있으면 /app#… 으로 넘긴다(OAuth 돌아오는 주소는 그대로).
  /app            늘 앱 화면(소개 페이지의 '시작하기' → /app#/auth). 검색에는 안 나오게 X-Robots-Tag: noindex
  /about /landing 늘 소개 페이지      LIPLAB_LANDING=0 이면 소개 페이지를 끄고 '/' 는 예전처럼 앱
  /brand/*        로고·아이콘(index.html 이 ./brand/ 로 부른다)
  /dev-model/*.glb 3D 얼굴(Range 지원)      /dev-tts/<16hex>.(m4a|ogg) 합성 음성(Range 지원)
  /app-assets/manifest.json  앱이 처음 쓸 때 받을 파일 목록(배포 단계에서 LIPLAB_APP_ASSETS_DIR 에 넣는다, 저장소에는 없다)
  /app-update/latest.json, /app-update/bundles/<이름>.zip  설치된 앱의 화면 묶음 실시간 업데이트(OTA). 서명된 latest.json 과 묶음.
    LIPLAB_APP_UPDATE_DIR 에 deploy/home/ota_tools.py 가 넣는다(저장소에는 없다). 앱 주소(LIPLAB_APP_ORIGINS)에 CORS 를 연다.
  위 세 경로는 쿠키 없이 받는 공개 파일이라 CORS 를 `*` 로 연다(작업 SEC: Cloudflare 가 Origin 별로 캐시를 나누지 못해서,
  앱 주소만 되비추면 캐시된 응답이 다른 쪽에 잘못 나간다). 이어받기(Range→206·Content-Range)·Content-Length·ETag 를 낸다.
  /notice-img/<32hex>.(jpg|png|webp)  공지 사진(운영자 도구가 LIPLAB_NOTICE_IMAGES_DIR 에 넣는다, 저장소에는 없다). 같은 출처만.
  /dev-sound, /dev-lips 는 폴더가 있을 때만(지금 앱은 부르지 않는다)

왜 바깥에서 가르나: API 쪽 EdgeMiddleware 는 모든 응답에 API 용 CSP(style-src 'self', 인라인 스타일 금지)와
cache-control: no-store 를 붙인다. 안쪽에 정적 파일을 마운트하면 화면이 깨진다. 그래서 /api 만 안쪽 앱으로 보내고
나머지는 이 파일의 정적 처리기가 맞는 CSP·캐시 머리글을 붙여 직접 내준다.
"""
from __future__ import annotations

import base64
import hashlib
import json
import math
import mimetypes
import os
import re
from pathlib import Path

from starlette.exceptions import HTTPException
from starlette.middleware.gzip import GZipMiddleware
from starlette.responses import PlainTextResponse, RedirectResponse, Response
from starlette.staticfiles import StaticFiles
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from liplab_api.config import resolve_api_path
from liplab_api.main import create_app
from liplab_api.security.ratelimit import hit_ip
from liplab_api.security.seclog import miss_kind

mimetypes.add_type("model/gltf-binary", ".glb")
mimetypes.add_type("audio/mp4", ".m4a")
mimetypes.add_type("audio/ogg", ".ogg")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("application/zip", ".zip")

HERE = Path(__file__).resolve().parent
WEB = Path(os.environ.get("LIPLAB_WEB_DIR", HERE / "web"))
BRAND = Path(os.environ.get("LIPLAB_BRAND_DIR", HERE / "brand"))
DEV = Path(os.environ.get("LIPLAB_DEV_DIR", HERE / "dev"))
APP_ASSETS = Path(os.environ.get("LIPLAB_APP_ASSETS_DIR", HERE / "app-assets"))
APP_UPDATE = Path(os.environ.get("LIPLAB_APP_UPDATE_DIR", HERE / "app-update"))


def app_origins() -> frozenset[str]:
    """LIPLAB_APP_ORIGINS (JSON list, same variable the API reads for its CORS) — the app's own web view addresses."""
    raw = os.environ.get("LIPLAB_APP_ORIGINS")
    try:
        items = json.loads(raw) if raw else ["capacitor://localhost", "https://localhost"]
    except ValueError:
        items = []
    return frozenset(str(o).rstrip("/") for o in items if o and o != "*")


def redirect_hosts() -> frozenset[str]:
    """LIPLAB_REDIRECT_HOSTS (JSON list of host names, e.g. an old address): answered with 301 to LIPLAB_PUBLIC_BASE_URL + same path."""
    try:
        items = json.loads(os.environ.get("LIPLAB_REDIRECT_HOSTS") or "[]")
    except ValueError:
        items = []
    return frozenset(str(h).strip().lower() for h in items if h)


LEGAL_EXACT = frozenset({"/terms", "/privacy", "/contact"})
CORS_EXPOSE = b"Content-Length, Content-Range, Accept-Ranges, ETag"

NO_CACHE = "no-cache"  # 항상 서버에 물어보되(ETag) 안 바뀌었으면 304
# HTML 은 no-transform 도: Cloudflare 가 페이지에 스크립트(Web Analytics 비컨·Rocket Loader·메일 가림)를 끼워 넣지 않게.
# 끼워 넣은 스크립트는 CSP(script-src 'self')에 막혀 콘솔 오류만 낸다.
HTML_CACHE = "no-cache, no-transform"
# index.html 이 늘 부르는 전시 설정. 전시 배포가 아니면 파일이 없어 404(text/plain)가 나고, nosniff 때문에 브라우저가
# MIME 오류를 낸다 → 파일이 없으면 빈 스크립트로 답한다.
EXHIBIT_CONFIG = "exhibit-config.js"
EXHIBIT_EMPTY = b"/* not an exhibit build */"
DAY = "public, max-age=86400"
LONG = "public, max-age=31536000, immutable"
WEEK = "public, max-age=604800"
HASHED = re.compile(r"-[A-Za-z0-9_-]{8}\.(?:js|css|woff2?|ttf|svg|png|webp|jpg|wasm|json)$")


def _inline_script_hashes(index: Path) -> list[str]:
    """index.html 안의 인라인 <script>(테마를 먼저 입히는 짧은 것)를 해시로 허용한다('unsafe-inline' 없이)."""
    try:
        html = index.read_text(encoding="utf-8")
    except OSError:
        return []
    out = []
    for m in re.finditer(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", html, re.S | re.I):
        digest = hashlib.sha256(m.group(1).encode("utf-8")).digest()
        out.append(f"'sha256-{base64.b64encode(digest).decode()}'")
    return out


def static_csp() -> str:
    script = " ".join(["'self'", "'wasm-unsafe-eval'", *_inline_script_hashes(WEB / "index.html")])
    return "; ".join([
        "default-src 'self'",
        f"script-src {script}",
        "style-src 'self' 'unsafe-inline'",  # 화면이 style="" 속성과 <style> 을 쓴다
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        "media-src 'self' blob: data:",
        "connect-src 'self' blob: data:",  # GLB 안 텍스처를 fetch(blob:) 로 되읽는다
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ])


STATIC_HEADERS = [
    (b"strict-transport-security", b"max-age=63072000; includeSubDomains"),
    (b"x-content-type-options", b"nosniff"),
    (b"referrer-policy", b"no-referrer"),
    (b"permissions-policy", b"microphone=(self), camera=()"),
    (b"x-frame-options", b"DENY"),
    (b"cross-origin-opener-policy", b"same-origin"),
]

LANDING_FILE = "landing.html"
LANDING_PATHS = frozenset({"/about", "/about/", "/landing", "/landing/"})
# 이 질의만 붙은 '/' 는 손님 첫 화면으로 본다(광고·공유 꼬리표). 그 밖의 질의(?theme= 등)는 앱이 읽으므로 앱으로.
_MARKETING_Q = re.compile(r"^(utm_[a-z_]+|gclid|fbclid|ref|src|n_media|n_query|n_rank|n_ad|n_campaign_type)$")
_BOT_UA = re.compile(r"bot|crawl|spider|slurp|yeti|daum|kakaotalk-scrap|facebookexternalhit|embedly|preview|whatsapp|telegram", re.I)
_MOBILE_UA = re.compile(r"mobi|android|iphone|ipad|ipod|silk|kindle|opera mini|iemobile", re.I)


def wants_landing(scope: Scope) -> bool:
    """'/' 에 온 사람에게 소개 페이지를 보일지. 로그인 쿠키가 있거나, 휴대폰이거나, 앱이 읽는 질의가 있으면 앱."""
    raw_q = scope.get("query_string", b"").decode("latin-1")
    for part in filter(None, raw_q.split("&")):
        if not _MARKETING_Q.match(part.split("=", 1)[0].lower()):
            return False
    headers = dict(scope.get("headers", []))
    ua = headers.get(b"user-agent", b"").decode("latin-1")
    if _BOT_UA.search(ua):  # 검색·공유 미리보기는 늘 소개 페이지(휴대폰 로봇 포함)
        return True
    cookie = headers.get(b"cookie", b"").decode("latin-1")
    if re.search(r"(^|;\s*)(__Host-)?lp_sid=[^;\s]", cookie):
        return False
    if headers.get(b"sec-ch-ua-mobile", b"").strip() == b"?1" or _MOBILE_UA.search(ua):
        return False
    return True


_TTS = re.compile(r"^[0-9a-f]{16}\.(m4a|ogg)$")
_GLB = re.compile(r"^[a-z0-9_-]+\.glb$")
_MANIFEST = re.compile(r"^manifest\.json$")
_UPDATE = re.compile(r"^(latest\.json|bundles/(?!\.)[0-9A-Za-z._-]{1,64}\.zip)$")
_NOTICE_IMG = re.compile(r"^[0-9a-f]{32}\.(jpg|png|webp)$")
_LIPS = re.compile(r"^[a-z0-9_-]+\.webp$")
_SOUND = re.compile(r"^([0-9a-f]{16}\.(ogg|m4a)|noise/(ssn|babble)\.(ogg|m4a))$")


class Static:
    """한 폴더를 내주는 정적 처리기: 파일 이름 검사, 캐시 정책, CSP 와 보안 머리글."""

    def __init__(self, directory: Path, *, name_ok=None, cache=NO_CACHE, cache_for=None, html=False, csp: str,
                 cors: frozenset[str] | None = None) -> None:
        self.dir = directory
        self.cors = cors  # public files any origin may read without credentials ("*"); None = same origin only
        self.name_ok = name_ok
        self.cache = cache
        self.cache_for = cache_for  # (path)->cache 문자열, 파일마다 다르게
        self.csp = csp.encode()
        self.files: ASGIApp | None = StaticFiles(directory=str(directory), html=html) if directory.is_dir() else None

    def _allowed_origin(self, scope: Scope) -> bytes | None:
        # "*" for every request (with or without Origin), so a response cached by Cloudflare fits every reader.
        # The app fetches these with credentials: 'omit', and the files are public anyway.
        return b"*" if self.cors is not None else None

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        origin = self._allowed_origin(scope)
        if scope["method"] == "OPTIONS":  # preflight: a Range header makes the app's request non-simple
            if origin is None:
                await PlainTextResponse("forbidden", status_code=403)(scope, receive, send)
                return
            await PlainTextResponse("", status_code=204, headers={
                "access-control-allow-origin": "*",
                "access-control-allow-methods": "GET, HEAD, OPTIONS",
                "access-control-allow-headers": "Range, If-Range, If-None-Match, If-Modified-Since",
                "access-control-max-age": "86400", "cache-control": "no-store",
            })(scope, receive, send)
            return
        rel = scope["path"].lstrip("/")
        if self.files is None or (self.name_ok and not self.name_ok.match(rel)) or ".." in rel:
            await PlainTextResponse("not found", status_code=404)(scope, receive, send)
            return
        cache = (self.cache_for(rel) if self.cache_for else None) or self.cache

        async def send_h(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = [(k, v) for k, v in message.get("headers", []) if k.lower() not in (b"cache-control", b"content-security-policy")]
                headers.append((b"cache-control", (cache if message["status"] in (200, 206, 304) else "no-store").encode()))
                headers.append((b"content-security-policy", self.csp))
                if origin is not None:
                    headers += [(b"access-control-allow-origin", origin), (b"access-control-expose-headers", CORS_EXPOSE)]
                have = {k.lower() for k, _ in headers}
                headers.extend(h for h in STATIC_HEADERS if h[0] not in have)
                message = {**message, "headers": headers}
            await send(message)

        try:
            await self.files(scope, receive, send_h)
        except HTTPException as exc:  # StaticFiles raises (404 for a missing file, 405...) and expects a handler above it
            await PlainTextResponse(exc.detail or "error", status_code=exc.status_code)(scope, receive, send_h)


def build_app() -> ASGIApp:
    api = create_app()
    csp = static_csp()
    cors = app_origins()
    moved = redirect_hosts()
    canonical = (os.environ.get("LIPLAB_PUBLIC_BASE_URL") or "").rstrip("/")

    def web_cache(rel: str) -> str:
        if rel.startswith("assets/"):
            # Vite가 내용 해시를 이름에 넣은 파일(index-Gs1vAmDD.js)은 내용이 바뀌면 이름이 바뀐다 → 1년 immutable.
            # Cloudflare와 브라우저가 다시 묻지 않으니 desk 업로드·CPU를 아낀다(작업 SCALE). 해시 없는 파일은 하루.
            return LONG if HASHED.search(rel) else DAY
        if rel == "" or rel.endswith(".html"):
            return HTML_CACHE
        return NO_CACHE

    web = GZipMiddleware(Static(WEB, html=True, cache_for=web_cache, csp=csp), minimum_size=1024)
    routes: list[tuple[str, ASGIApp]] = [
        ("/brand/", Static(BRAND, cache=DAY, csp=csp)),
        ("/app-assets/", Static(APP_ASSETS, name_ok=_MANIFEST, cache=NO_CACHE, csp=csp, cors=cors)),
        ("/app-update/", Static(APP_UPDATE, name_ok=_UPDATE, cache=NO_CACHE, csp=csp, cors=cors)),  # 같은 이름으로 다시 게시할 수 있어 길게 캐시하지 않는다(ETag)
        ("/dev-model/", Static(DEV / "model", name_ok=_GLB, cache=WEEK, csp=csp, cors=cors)),
        ("/dev-tts/", Static(DEV / "tts", name_ok=_TTS, cache=LONG, csp=csp, cors=cors)),
        ("/dev-sound/", Static(DEV / "sound", name_ok=_SOUND, cache=DAY, csp=csp)),
        ("/dev-lips/", Static(DEV / "lips", name_ok=_LIPS, cache=DAY, csp=csp)),
        # 이름이 무작위라 같은 이름으로 내용이 바뀌지 않는다 → 길게 캐시. 앱(기기 안 주소)이 <img> 로 부르므로 CORS 는 필요 없다
        ("/notice-img/", Static(resolve_api_path(api.state.settings.notice_images_dir), name_ok=_NOTICE_IMG, cache=LONG, csp=csp)),
    ]

    limiter = api.state.limiter
    trusted_ip = api.state.settings.trusted_ip_header

    def client_ip(scope: Scope) -> str:
        if trusted_ip:
            value = dict(scope.get("headers", [])).get(trusted_ip.lower().encode())
            if value:
                return value.decode("latin-1").strip()
        client = scope.get("client")
        return client[0] if client else "unknown"

    seclog = api.state.seclog  # API 와 같은 프로세스·같은 카운터: 정적 쪽 404 도 같은 분류(probe·notfound)로 센다

    def count_miss(scope: Scope, path: str) -> None:
        try:
            seclog.record(miss_kind(path), path, client_ip(scope))
        except Exception:  # noqa: BLE001 - 세기가 응답을 막으면 안 된다
            pass

    def count_404(send: Send, scope: Scope, path: str) -> Send:
        """정적 처리기가 404 를 내면 센다(없는 파일 · 이름 검사 탈락 · 열 수 없는 폴더). 200·304 처럼 정상 응답은 건드리지 않는다."""
        async def counted(message: Message) -> None:
            if message["type"] == "http.response.start" and message["status"] == 404:
                count_miss(scope, path)
            await send(message)
        return counted

    async def app(scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "lifespan":  # 시작·종료는 API 앱(DB·콘텐츠 동기화)이 한다
            await api(scope, receive, send)
            return
        if scope["type"] != "http":
            count_miss(scope, scope.get("path") or "")
            await PlainTextResponse("not found", status_code=404)(scope, receive, send)
            return
        path = scope["path"]
        if moved and canonical:
            host = dict(scope.get("headers", [])).get(b"host", b"").decode("latin-1").split(":", 1)[0].lower()
            if host in moved:
                query = scope.get("query_string", b"").decode("latin-1")
                await RedirectResponse(f"{canonical}{path}" + (f"?{query}" if query else ""), status_code=301)(scope, receive, send)
                return
        # /account/*: API 의 공개 쪽 화면(웹 계정 삭제 요청 · 메일의 확인 링크 · 그 화면의 글꼴·CSS). Google Play 가 요구하는
        # 계정 삭제 주소라 정적 화면으로 떨어지면(404) 안 된다. 화면 CSP·머리글은 API 쪽 page() 가 붙인다.
        # /terms·/privacy(판 기록 /terms/history·/terms/<날짜>)·/contact·/legal/legal.css: 앱 껍데기 없는 법적 고지·로그인 전 문의 화면.
        # 앱·로그인 화면·스토어가 새 탭으로 연다. 화면·CSP 는 API 쪽(modules/legal)이 낸다.
        if path in LEGAL_EXACT or path in ("/api", "/account") or path.startswith(("/api/", "/account/", "/terms/", "/privacy/", "/legal/")):
            await api(scope, receive, send)
            return
        allowed = ("GET", "HEAD", "OPTIONS") if path.startswith(("/app-assets/", "/app-update/", "/dev-model/", "/dev-tts/")) else ("GET", "HEAD")
        if scope["method"] not in allowed:
            await PlainTextResponse("method not allowed", status_code=405, headers={"allow": ", ".join(allowed)})(scope, receive, send)
            return
        # 정적 파일도 IP당 한도(API 는 EdgeMiddleware 가 센다). 큰 파일(3D 얼굴·음성)은 더 좁게.
        rule = "static.media" if path.startswith(("/dev-model/", "/dev-tts/", "/dev-sound/")) else "static.default"
        ok, retry = hit_ip(api.state, api.state.settings, rule, client_ip(scope))  # grows with accounts on this IP
        if not ok:
            try:
                seclog.record("rate_limited", path, client_ip(scope))  # 정적 한도 초과도 API 의 429 와 같은 표에
            except Exception:  # noqa: BLE001
                pass
            await PlainTextResponse("too many requests", status_code=429, headers={
                "retry-after": str(max(1, math.ceil(retry))), "cache-control": "no-store",
                **{k.decode(): v.decode() for k, v in STATIC_HEADERS}})(scope, receive, send)
            return
        if path == "/" + EXHIBIT_CONFIG and not (WEB / EXHIBIT_CONFIG).is_file():
            await Response(EXHIBIT_EMPTY, media_type="text/javascript", headers={
                "cache-control": NO_CACHE, "content-security-policy": csp,
                **{k.decode(): v.decode() for k, v in STATIC_HEADERS}})(scope, receive, send)
            return
        landing_on = os.environ.get("LIPLAB_LANDING", "1") != "0" and (WEB / LANDING_FILE).is_file()
        if path == "/" or path in LANDING_PATHS or path in ("/app", "/app/"):
            if path == "/app/":
                await RedirectResponse("/app", status_code=301)(scope, receive, send)
                return
            page = LANDING_FILE if landing_on and (path in LANDING_PATHS or (path == "/" and wants_landing(scope))) else "index.html"
            if path in LANDING_PATHS and page != LANDING_FILE:
                await PlainTextResponse("not found", status_code=404)(scope, receive, send)
                return
            extra = [(b"vary", b"Cookie, User-Agent, Sec-CH-UA-Mobile")] if path == "/" else []
            if path == "/app":
                extra.append((b"x-robots-tag", b"noindex"))

            async def send_x(message: Message) -> None:
                if message["type"] == "http.response.start" and extra:
                    message = {**message, "headers": [*message.get("headers", []), *extra]}
                await send(message)

            await web({**scope, "path": "/" + page, "raw_path": ("/" + page).encode()}, receive, send_x)
            return
        for prefix, handler in routes:
            if path.startswith(prefix):
                await handler({**scope, "path": path[len(prefix) - 1:], "root_path": ""}, receive, count_404(send, scope, path))
                return
        await web(scope, receive, count_404(send, scope, path))

    app.api = api  # type: ignore[attr-defined]  # the inner FastAPI app (load tests swap in a mock generator)
    return app


app = build_app()
