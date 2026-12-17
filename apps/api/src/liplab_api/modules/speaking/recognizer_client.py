"""Client for the local GPU recognizer (apps/recognizer, 127.0.0.1 only): what was said, and does it match the expected sentences.

Settings (env or apps/api/.env):
    LIPLAB_RECOGNIZER_URL        unset = no recognizer (``/speaking/heard`` falls back to the scorer's CTC reading, engine "ctc")
    LIPLAB_RECOGNIZER_TOKEN      shared secret (required in prod)
    LIPLAB_RECOGNIZER_TOKEN_FILE dev fallback, default apps/recognizer/var/recognizer.token (the recognizer writes it on first start)
    LIPLAB_RECOGNIZER_TIMEOUT_S  default 5, the whole call; a slower recognizer means "unavailable", not an error

``recognize`` never raises: every failure becomes an abstention. Logs carry the outcome and latency only: no audio,
sentence, text or user. The expected sentences travel in the query string, which the access-log filter drops.
"""
from __future__ import annotations

import asyncio
import logging
import time
from pathlib import Path

import httpx
from pydantic import SecretStr, ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict

from ...config import DEFAULT_ENV_FILE, REPO_ROOT
from .schemas import RecognizeOut

log = logging.getLogger("liplab.speaking")
UNAVAILABLE_ASR = RecognizeOut(status="abstain", abstain="unavailable", engine="whisper")
BUSY_ASR = RecognizeOut(status="abstain", abstain="busy", engine="whisper")


class RecognizerSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="LIPLAB_RECOGNIZER_", env_file=DEFAULT_ENV_FILE, env_file_encoding="utf-8", extra="ignore"
    )

    url: str | None = None
    token: SecretStr | None = None
    token_file: Path = REPO_ROOT / "apps" / "recognizer" / "var" / "recognizer.token"
    timeout_s: float = 5.0
    connect_timeout_s: float = 0.5


class RecognizerClient:
    def __init__(self, settings: RecognizerSettings | None = None) -> None:
        self.settings = settings or RecognizerSettings()
        self._http: httpx.AsyncClient | None = None
        self._loop: asyncio.AbstractEventLoop | None = None

    @property
    def configured(self) -> bool:
        return bool(self.settings.url)

    def _token(self) -> str | None:
        if self.settings.token is not None and self.settings.token.get_secret_value().strip():
            return self.settings.token.get_secret_value().strip()
        try:
            return self.settings.token_file.read_text(encoding="ascii").strip() or None
        except OSError:
            return None

    def _client(self) -> httpx.AsyncClient:
        """One client per event loop, reused (a new one per call read the TLS bundle on the loop: 0.22 s CPU each, SCALE).
        Timeouts are passed per request."""
        loop = asyncio.get_running_loop()
        if self._http is None or self._loop is not loop or self._http.is_closed:
            self._http = httpx.AsyncClient(trust_env=False, limits=httpx.Limits(max_connections=16, max_keepalive_connections=4))
            self._loop = loop
        return self._http

    async def recognize(self, data: bytes, expected: list[str] | None = None) -> RecognizeOut:
        t0 = time.perf_counter()
        out, outcome = await self._call(data, expected or [])
        log.info("recognizer outcome=%s ms=%d", outcome, int((time.perf_counter() - t0) * 1000))
        return out

    async def health(self) -> str:
        """``ready`` | ``loading`` | ``down`` | ``off`` (not configured)."""
        s = self.settings
        if not s.url:
            return "off"
        try:
            r = await self._client().get(f"{s.url.rstrip('/')}/health", timeout=httpx.Timeout(1.0, connect=0.3))
        except httpx.HTTPError:
            return "down"
        if r.status_code != 200:
            return "down"
        return "ready" if _json(r).get("ready") else "loading"

    async def _call(self, data: bytes, expected: list[str]) -> tuple[RecognizeOut, str]:
        s = self.settings
        if not s.url:
            return UNAVAILABLE_ASR, "not_configured"
        token = self._token()
        if not token:
            return UNAVAILABLE_ASR, "no_token"
        try:
            r = await self._client().post(
                f"{s.url.rstrip('/')}/v1/recognize",
                params=[("expected", t) for t in expected],
                content=data,
                headers={"X-Recognizer-Token": token, "Content-Type": "audio/wav"},
                timeout=httpx.Timeout(s.timeout_s, connect=s.connect_timeout_s),
            )
        except httpx.TimeoutException:
            return UNAVAILABLE_ASR, "timeout"
        except httpx.HTTPError as exc:
            return UNAVAILABLE_ASR, f"down:{type(exc).__name__}"
        if r.status_code == 503:
            busy = _json(r).get("abstain") == "busy"
            return (BUSY_ASR, "busy") if busy else (UNAVAILABLE_ASR, "loading")
        if r.status_code != 200:
            return UNAVAILABLE_ASR, f"http_{r.status_code}"
        try:
            body = _json(r)
            body["engine"] = "whisper"  # what this client talks to; the field is not taken from the wire
            out = RecognizeOut.model_validate(body)
        except ValidationError:
            return UNAVAILABLE_ASR, "bad_response"
        if (out.status == "heard" and out.heard is None) or (out.status == "abstain" and out.abstain is None):
            return UNAVAILABLE_ASR, "bad_response"
        outcome = "heard" if out.status == "heard" else f"abstain:{out.abstain}"
        if out.expected:
            outcome += f":{out.expected.verdict}"
        return out, outcome


def _json(r: httpx.Response) -> dict:
    try:
        body = r.json()
    except ValueError:
        return {}
    return body if isinstance(body, dict) else {}


def recognizer_for(state) -> RecognizerClient:
    """``app.state.speaking_recognizer`` if set (tests inject a fake), else a client built from the environment."""
    rec = getattr(state, "speaking_recognizer", None)
    if rec is None:
        rec = RecognizerClient()
        state.speaking_recognizer = rec
    return rec
