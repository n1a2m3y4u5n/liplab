"""liplab-next 데모 진입점: API 앱 위에 앱 화면과 개발용 파일 경로를 붙인다(API 코드는 그대로).

실행: uvicorn serve:app --host 0.0.0.0 --port 8080   (start.sh)

경로
  /api/*          기존 FastAPI 앱 그대로(EdgeMiddleware 의 보안 머리글·속도 제한 포함)
  /               앱 화면(web/ 의 index.html, 같은 출처, 해시 라우팅)
  /brand/*        로고·아이콘(index.html 이 ../brand/ 로 부른다)
  /dev-model/*.glb 3D 얼굴(Range 지원)      /dev-tts/<16hex>.(m4a|ogg) 합성 음성(Range 지원)
  /dev-sound, /dev-lips 는 폴더가 있을 때만(지금 앱은 부르지 않는다)

왜 바깥에서 가르나: API 쪽 EdgeMiddleware 는 모든 응답에 API 용 CSP(style-src 'self', 인라인 스타일 금지)와
cache-control: no-store 를 붙인다. 안쪽에 정적 파일을 마운트하면 화면이 깨진다. 그래서 /api 만 안쪽 앱으로 보내고
나머지는 이 파일의 정적 처리기가 맞는 CSP·캐시 머리글을 붙여 직접 내준다.
"""
from __future__ import annotations

import base64
import hashlib
import mimetypes
import os
import re
from pathlib import Path

from starlette.middleware.gzip import GZipMiddleware
from starlette.responses import PlainTextResponse
from starlette.staticfiles import StaticFiles
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from liplab_api.main import create_app

mimetypes.add_type("model/gltf-binary", ".glb")
mimetypes.add_type("audio/mp4", ".m4a")
mimetypes.add_type("audio/ogg", ".ogg")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/wasm", ".wasm")

HERE = Path(__file__).resolve().parent
WEB = Path(os.environ.get("LIPLAB_WEB_DIR", HERE / "web"))
BRAND = Path(os.environ.get("LIPLAB_BRAND_DIR", HERE / "brand"))
DEV = Path(os.environ.get("LIPLAB_DEV_DIR", HERE / "dev"))

NO_CACHE = "no-cache"  # 항상 서버에 물어보되(ETag) 안 바뀌었으면 304
DAY = "public, max-age=86400"
LONG = "public, max-age=31536000, immutable"
WEEK = "public, max-age=604800"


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

_TTS = re.compile(r"^[0-9a-f]{16}\.(m4a|ogg)$")
_GLB = re.compile(r"^[a-z0-9_-]+\.glb$")
_LIPS = re.compile(r"^[a-z0-9_-]+\.webp$")
_SOUND = re.compile(r"^([0-9a-f]{16}\.(ogg|m4a)|noise/(ssn|babble)\.(ogg|m4a))$")


class Static:
    """한 폴더를 내주는 정적 처리기: 파일 이름 검사, 캐시 정책, CSP 와 보안 머리글."""

    def __init__(self, directory: Path, *, name_ok=None, cache=NO_CACHE, cache_for=None, html=False, csp: str) -> None:
        self.dir = directory
        self.name_ok = name_ok
        self.cache = cache
        self.cache_for = cache_for  # (path)->cache 문자열, 파일마다 다르게
        self.csp = csp.encode()
        self.files: ASGIApp | None = StaticFiles(directory=str(directory), html=html) if directory.is_dir() else None

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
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
                have = {k.lower() for k, _ in headers}
                headers.extend(h for h in STATIC_HEADERS if h[0] not in have)
                message = {**message, "headers": headers}
            await send(message)

        await self.files(scope, receive, send_h)


def build_app() -> ASGIApp:
    api = create_app()
    csp = static_csp()

    def web_cache(rel: str) -> str:
        if rel.startswith("assets/"):  # 글꼴·아이콘: 바뀌는 일이 거의 없다
            return DAY
        return NO_CACHE

    web = GZipMiddleware(Static(WEB, html=True, cache_for=web_cache, csp=csp), minimum_size=1024)
    routes: list[tuple[str, ASGIApp]] = [
        ("/brand/", Static(BRAND, cache=DAY, csp=csp)),
        ("/dev-model/", Static(DEV / "model", name_ok=_GLB, cache=WEEK, csp=csp)),
        ("/dev-tts/", Static(DEV / "tts", name_ok=_TTS, cache=LONG, csp=csp)),
        ("/dev-sound/", Static(DEV / "sound", name_ok=_SOUND, cache=DAY, csp=csp)),
        ("/dev-lips/", Static(DEV / "lips", name_ok=_LIPS, cache=DAY, csp=csp)),
    ]

    async def app(scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "lifespan":  # 시작·종료는 API 앱(DB·콘텐츠 동기화)이 한다
            await api(scope, receive, send)
            return
        if scope["type"] != "http":
            await PlainTextResponse("not found", status_code=404)(scope, receive, send)
            return
        path = scope["path"]
        if path == "/api" or path.startswith("/api/"):
            await api(scope, receive, send)
            return
        if scope["method"] not in ("GET", "HEAD"):
            await PlainTextResponse("method not allowed", status_code=405, headers={"allow": "GET, HEAD"})(scope, receive, send)
            return
        for prefix, handler in routes:
            if path.startswith(prefix):
                await handler({**scope, "path": path[len(prefix) - 1:], "root_path": ""}, receive, send)
                return
        await web(scope, receive, send)

    return app


app = build_app()
