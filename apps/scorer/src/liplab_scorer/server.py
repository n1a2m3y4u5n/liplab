"""Localhost HTTP front for the scorer (stdlib only — no web framework in this venv).

    GET  /health                    {"status","ready","version","models","loadSeconds","threads","pool"}
    POST /v1/score?text=<sentence>  body: 16 kHz mono 16-bit WAV (≤ 1 MB), header X-Scorer-Token
                                    → 200 result (service.score_wav, incl. "heard") · 503 {"status":"abstain","abstain":"busy"}
    POST /v1/recognize              same body/header, no sentence → 200 {"status":"heard","heard":{text,…}} or an abstain

Binds 127.0.0.1 unless LIPLAB_SCORER_BIND says otherwise (a separate machine on a private network; the token
is then mandatory whatever the environment). The request line is never logged (the query holds the sentence); logs carry outcome counts and
latency only — no audio, text, score or user.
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

from . import __version__
from .service import Busy, Pool

log = logging.getLogger("liplab.scorer")
MAX_BYTES = 1024 * 1024
HOST = "127.0.0.1"
SCORER_ROOT = Path(__file__).resolve().parents[2]  # apps/scorer
DEFAULT_TOKEN_FILE = SCORER_ROOT / "var" / "scorer.token"
DEFAULT_MODEL_DIR = Path(r"D:\work\models\dgop_ours")


@dataclass
class Config:
    model_dir: Path
    port: int
    token: str
    workers: int
    queue: int
    threads: int
    lead_trim: bool
    request_timeout_s: float
    calibration: Path | None = None  # fitted table (gate/calibrate.py); None = placeholder identity
    bind: str = HOST  # 127.0.0.1 (same machine as the API) or a private address when the scorer runs elsewhere

    @classmethod
    def from_env(cls, env: dict[str, str] | None = None) -> "Config":
        e = os.environ if env is None else env
        return cls(
            model_dir=Path(e.get("LIPLAB_DGOP_DIR") or DEFAULT_MODEL_DIR),
            port=int(e.get("LIPLAB_SCORER_PORT", "8100")),
            token=resolve_token(e),
            workers=int(e.get("LIPLAB_SCORER_WORKERS", "1")),
            queue=int(e.get("LIPLAB_SCORER_QUEUE", "4")),
            threads=int(e.get("LIPLAB_SCORER_THREADS") or max(1, (os.cpu_count() or 2) // max(1, int(e.get("LIPLAB_SCORER_WORKERS", "1"))))),
            lead_trim=e.get("LIPLAB_SCORER_LEAD_TRIM", "1") != "0",
            request_timeout_s=float(e.get("LIPLAB_SCORER_REQUEST_TIMEOUT_S", "20")),
            calibration=Path(e["LIPLAB_SCORER_CALIBRATION"]) if e.get("LIPLAB_SCORER_CALIBRATION") else None,
            bind=(e.get("LIPLAB_SCORER_BIND") or HOST).strip(),
        )


def resolve_token(env) -> str:
    """LIPLAB_SCORER_TOKEN, else (dev only) a random token kept in apps/scorer/var/scorer.token (gitignored), which
    the API reads too. Production must set the variable."""
    token = env.get("LIPLAB_SCORER_TOKEN", "").strip()
    if token:
        return token
    if (env.get("LIPLAB_SCORER_BIND") or HOST).strip() not in ("127.0.0.1", "localhost", "::1"):
        raise SystemExit("LIPLAB_SCORER_TOKEN is required when the scorer listens beyond 127.0.0.1")
    if env.get("LIPLAB_ENV", "dev") == "prod":
        raise SystemExit("LIPLAB_SCORER_TOKEN is required when LIPLAB_ENV=prod")
    path = Path(env.get("LIPLAB_SCORER_TOKEN_FILE") or DEFAULT_TOKEN_FILE)
    if path.is_file() and path.read_text(encoding="ascii").strip():
        return path.read_text(encoding="ascii").strip()
    path.parent.mkdir(parents=True, exist_ok=True)
    token = secrets.token_urlsafe(32)
    path.write_text(token, encoding="ascii")
    return token


class ScorerServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False
    address_family = socket.AF_INET  # switched to IPv6 in __init__ when the bind address is one (Fly's private network)

    def __init__(self, port: int, token: str, pool: Pool | None, health: dict, request_timeout_s: float = 20.0,
                 host: str = HOST):
        if ":" in host:
            self.address_family = socket.AF_INET6
        super().__init__((host, port), Handler)
        self.token = token
        self.pool = pool
        self.health = health
        self.request_timeout_s = request_timeout_s


class Handler(BaseHTTPRequestHandler):
    server: ScorerServer
    timeout = 10  # slow clients can't hold a thread forever
    server_version = "liplab-scorer"
    sys_version = ""

    def log_message(self, format: str, *args) -> None:  # noqa: A002 - stdlib signature
        return  # never log request lines (they carry the sentence)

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
        if url.path not in ("/v1/score", "/v1/recognize"):
            return self._json(404, {"error": "not_found"})
        recognize = url.path == "/v1/recognize"
        sent = self.headers.get("X-Scorer-Token", "")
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
        text = (parse_qs(url.query).get("text") or [""])[0]
        pool = self.server.pool
        if pool is None:
            return self._json(503, {"status": "abstain", "abstain": "loading"})
        t0 = time.perf_counter()
        try:
            result = pool.submit(data, text, timeout_s=self.server.request_timeout_s, recognize=recognize)
        except Busy:
            log.info("score outcome=busy")
            return self._json(503, {"status": "abstain", "abstain": "busy"})
        except Exception as exc:  # noqa: BLE001 - engine failure: type only, never the payload
            log.warning("score outcome=error type=%s", type(exc).__name__)
            return self._json(500, {"status": "abstain", "abstain": "error"})
        finally:
            del data
        outcome = result["status"] if result["status"] in ("scored", "heard") else f"abstain:{result['abstain']}"
        log.info("score outcome=%s ms=%d infer_ms=%s", outcome, int((time.perf_counter() - t0) * 1000), result["timing"]["inferMs"])
        self._json(200, result)
