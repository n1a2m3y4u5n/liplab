"""Localhost HTTP front for the recognizer (stdlib only, same shape as the scorer's).

    GET  /health                                   {"status","ready","version","engine","vramMb","pool"}
    POST /v1/recognize[?expected=<sentence>&…]     body: 16 kHz mono 16-bit WAV (≤ 1 MB), header X-Recognizer-Token
                                                   → 200 {"status":"heard","heard":{…},"expected":{verdict,…}|null,…} or an abstain
                                                   · 503 {"status":"abstain","abstain":"busy"|"loading"}

``expected`` is repeated up to 5 times (candidate sentences: the answer, or the likely answers). Binds 127.0.0.1 unless
LIPLAB_RECOGNIZER_BIND says otherwise (then the token is mandatory). The request line (it carries the expected sentences)
is never logged; logs carry outcome counts and latency only — no audio, text, verdict content or user.
"""
from __future__ import annotations

import hmac
import json
import logging
import os
import secrets
import socket
import time
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from .service import Busy, Pool

log = logging.getLogger("liplab.recognizer")
MAX_BYTES = 1024 * 1024
HOST = "127.0.0.1"
RECOGNIZER_ROOT = Path(__file__).resolve().parents[2]  # apps/recognizer
DEFAULT_TOKEN_FILE = RECOGNIZER_ROOT / "var" / "recognizer.token"


@dataclass
class Config:
    port: int
    token: str
    model: str
    compute: str
    models_dir: str | None
    workers: int
    queue: int
    request_timeout_s: float
    bind: str = HOST

    @classmethod
    def from_env(cls, env: dict[str, str] | None = None) -> "Config":
        e = os.environ if env is None else env
        return cls(
            port=int(e.get("LIPLAB_RECOGNIZER_PORT", "8300")),
            token=resolve_token(e),
            model=e.get("LIPLAB_RECOGNIZER_MODEL", "large-v3-turbo"),
            compute=e.get("LIPLAB_RECOGNIZER_COMPUTE", "int8_float16"),
            models_dir=e.get("LIPLAB_RECOGNIZER_MODELS_DIR") or None,
            workers=int(e.get("LIPLAB_RECOGNIZER_WORKERS", "1")),
            queue=int(e.get("LIPLAB_RECOGNIZER_QUEUE", "4")),
            request_timeout_s=float(e.get("LIPLAB_RECOGNIZER_REQUEST_TIMEOUT_S", "20")),
            bind=(e.get("LIPLAB_RECOGNIZER_BIND") or HOST).strip(),
        )


def resolve_token(env) -> str:
    """LIPLAB_RECOGNIZER_TOKEN, else (dev only) a random token kept in apps/recognizer/var/recognizer.token (gitignored),
    which the API reads too. Production must set the variable."""
    token = env.get("LIPLAB_RECOGNIZER_TOKEN", "").strip()
    if token:
        return token
    if (env.get("LIPLAB_RECOGNIZER_BIND") or HOST).strip() not in ("127.0.0.1", "localhost", "::1"):
        raise SystemExit("LIPLAB_RECOGNIZER_TOKEN is required when the recognizer listens beyond 127.0.0.1")
    if env.get("LIPLAB_ENV", "dev") == "prod":
        raise SystemExit("LIPLAB_RECOGNIZER_TOKEN is required when LIPLAB_ENV=prod")
    path = Path(env.get("LIPLAB_RECOGNIZER_TOKEN_FILE") or DEFAULT_TOKEN_FILE)
    if path.is_file() and path.read_text(encoding="ascii").strip():
        return path.read_text(encoding="ascii").strip()
    path.parent.mkdir(parents=True, exist_ok=True)
    token = secrets.token_urlsafe(32)
    path.write_text(token, encoding="ascii")
    return token


class RecognizerServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False
    address_family = socket.AF_INET

    def __init__(self, port: int, token: str, pool: Pool | None, health: dict, request_timeout_s: float = 20.0, host: str = HOST):
        if ":" in host:
            self.address_family = socket.AF_INET6
        super().__init__((host, port), Handler)
        self.token = token
        self.pool = pool
        self.health = health
        self.request_timeout_s = request_timeout_s


class Handler(BaseHTTPRequestHandler):
    server: RecognizerServer
    timeout = 10
    server_version = "liplab-recognizer"
    sys_version = ""

    def log_message(self, format: str, *args) -> None:  # noqa: A002 - stdlib signature
        return  # never log request lines (they carry the expected sentences)

    def _json(self, status: int, body: dict) -> None:
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:  # noqa: N802
        if urlsplit(self.path).path != "/health":
            return self._json(404, {"error": "not_found"})
        pool = self.server.pool
        self._json(200, {**self.server.health, "ready": pool is not None, "pool": pool.stats() if pool else None})

    def do_POST(self) -> None:  # noqa: N802
        url = urlsplit(self.path)
        if url.path != "/v1/recognize":
            return self._json(404, {"error": "not_found"})
        sent = self.headers.get("X-Recognizer-Token", "")
        if not hmac.compare_digest(sent.encode(), self.server.token.encode()):
            return self._json(401, {"error": "unauthorized"})
        if self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower() not in ("audio/wav", "audio/x-wav", "audio/wave"):
            return self._json(415, {"error": "unsupported_media"})
        length = self.headers.get("Content-Length", "")
        if not length.isdigit():
            return self._json(411, {"error": "length_required"})
        if int(length) > MAX_BYTES:
            return self._json(413, {"error": "too_large"})
        data = self.rfile.read(int(length))
        expected = parse_qs(url.query).get("expected") or []
        pool = self.server.pool
        if pool is None:
            return self._json(503, {"status": "abstain", "abstain": "loading"})
        t0 = time.perf_counter()
        try:
            result = pool.submit(data, expected, timeout_s=self.server.request_timeout_s)
        except Busy:
            log.info("recognize outcome=busy")
            return self._json(503, {"status": "abstain", "abstain": "busy"})
        except Exception as exc:  # noqa: BLE001 - engine failure: type only, never the payload
            log.warning("recognize outcome=error type=%s", type(exc).__name__)
            return self._json(500, {"status": "abstain", "abstain": "error"})
        finally:
            del data
        outcome = "heard" if result["status"] == "heard" else f"abstain:{result['abstain']}"
        if result.get("expected"):
            outcome += f":{result['expected']['verdict']}"
        log.info("recognize outcome=%s ms=%d infer_ms=%s passes=%s", outcome, int((time.perf_counter() - t0) * 1000),
                 result["timing"]["inferMs"], result["timing"]["passes"])
        self._json(200, result)
