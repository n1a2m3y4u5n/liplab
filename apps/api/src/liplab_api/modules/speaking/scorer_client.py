"""Client for the local D-GOP scorer process (apps/scorer, 127.0.0.1 only).

Settings (env or apps/api/.env):
    LIPLAB_SCORER_URL         default http://127.0.0.1:8100
    LIPLAB_SCORER_TOKEN       shared secret (required in prod)
    LIPLAB_SCORER_TOKEN_FILE  dev fallback, default apps/scorer/var/scorer.token (the scorer writes it on first start)
    LIPLAB_SCORER_TIMEOUT_S   default 5 — the whole call; a slower scorer means "unavailable", not an error

``score`` never raises: every failure becomes ``{"status": "abstain", "abstain": "busy" | "unavailable"}``.
Logs carry the outcome and latency only — never audio, sentence, score or user.
"""
from __future__ import annotations

import asyncio
import logging
import time
from pathlib import Path
from typing import Protocol

import httpx
from pydantic import SecretStr, ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict

from ...config import DEFAULT_ENV_FILE, REPO_ROOT
from .schemas import RecognizeOut, ScorerOut

log = logging.getLogger("liplab.speaking")
UNAVAILABLE = ScorerOut(status="abstain", abstain="unavailable")
BUSY = ScorerOut(status="abstain", abstain="busy")
UNAVAILABLE_HEARD = RecognizeOut(status="abstain", abstain="unavailable")
BUSY_HEARD = RecognizeOut(status="abstain", abstain="busy")


class ScorerSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="LIPLAB_SCORER_", env_file=DEFAULT_ENV_FILE, env_file_encoding="utf-8", extra="ignore"
    )

    url: str = "http://127.0.0.1:8100"
    token: SecretStr | None = None
    token_file: Path = REPO_ROOT / "apps" / "scorer" / "var" / "scorer.token"
    timeout_s: float = 5.0
    connect_timeout_s: float = 0.5


class Scorer(Protocol):
    async def score(self, data: bytes, text: str) -> ScorerOut: ...
    async def recognize(self, data: bytes) -> RecognizeOut: ...


class ScorerClient:
    def __init__(self, settings: ScorerSettings | None = None) -> None:
        self.settings = settings or ScorerSettings()
        self._http: httpx.AsyncClient | None = None
        self._loop: asyncio.AbstractEventLoop | None = None

    def _client(self) -> httpx.AsyncClient:
        """One long-lived HTTP client per event loop. Building an httpx client loads the TLS trust store: about
        0.2 s of CPU on the home server, on the event loop itself, so one per call stalled every other request
        (작업 SCALE: 25 people speaking kept the API process at one full core). Per-call timeouts are passed on
        each request."""
        loop = asyncio.get_running_loop()
        if self._http is None or self._loop is not loop or self._http.is_closed:
            self._http = httpx.AsyncClient(trust_env=False, limits=httpx.Limits(max_connections=32, max_keepalive_connections=8))
            self._loop = loop
        return self._http

    def _token(self) -> str | None:
        if self.settings.token is not None and self.settings.token.get_secret_value().strip():
            return self.settings.token.get_secret_value().strip()
        try:
            return self.settings.token_file.read_text(encoding="ascii").strip() or None
        except OSError:
            return None

    async def score(self, data: bytes, text: str) -> ScorerOut:
        t0 = time.perf_counter()
        out, outcome = await self._call(data, text)
        log.info("scorer outcome=%s ms=%d", outcome, int((time.perf_counter() - t0) * 1000))
        return out

    async def recognize(self, data: bytes) -> RecognizeOut:
        """What did the model hear? (no target sentence). Never raises: failures become an abstention, like ``score``."""
        t0 = time.perf_counter()
        out, outcome = await self._call_recognize(data)
        log.info("scorer recognize outcome=%s ms=%d", outcome, int((time.perf_counter() - t0) * 1000))  # outcome only: no text
        return out

    async def health(self) -> str:
        """``ready`` | ``loading`` | ``down`` from the scorer's own /health (no token, no content)."""
        s = self.settings
        try:
            r = await self._client().get(f"{s.url.rstrip('/')}/health", timeout=httpx.Timeout(1.0, connect=0.3))
        except httpx.HTTPError:
            return "down"
        if r.status_code != 200:
            return "down"
        return "ready" if _json(r).get("ready") else "loading"  # includes "warming": models read, first pass running

    async def _call_recognize(self, data: bytes) -> tuple[RecognizeOut, str]:
        token = self._token()
        if not token:
            return UNAVAILABLE_HEARD, "no_token"
        s = self.settings
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(s.timeout_s, connect=s.connect_timeout_s), trust_env=False) as client:
                r = await client.post(
                    f"{s.url.rstrip('/')}/v1/recognize", content=data,
                    headers={"X-Scorer-Token": token, "Content-Type": "audio/wav"},
                )
        except httpx.TimeoutException:
            return UNAVAILABLE_HEARD, "timeout"
        except httpx.HTTPError as exc:
            return UNAVAILABLE_HEARD, f"down:{type(exc).__name__}"
        if r.status_code == 503:
            busy = _json(r).get("abstain") == "busy"
            return (BUSY_HEARD, "busy") if busy else (UNAVAILABLE_HEARD, "loading")
        if r.status_code == 404:
            return UNAVAILABLE_HEARD, "scorer_too_old"  # a scorer from before /v1/recognize
        if r.status_code != 200:
            return UNAVAILABLE_HEARD, f"http_{r.status_code}"
        try:
            out = RecognizeOut.model_validate(_json(r))
        except ValidationError:
            return UNAVAILABLE_HEARD, "bad_response"
        if (out.status == "heard" and out.heard is None) or (out.status == "abstain" and out.abstain is None):
            return UNAVAILABLE_HEARD, "bad_response"
        return out, out.status if out.status == "heard" else f"abstain:{out.abstain}"

    async def _call(self, data: bytes, text: str) -> tuple[ScorerOut, str]:
        token = self._token()
        if not token:
            return UNAVAILABLE, "no_token"
        s = self.settings
        timeout = httpx.Timeout(s.timeout_s, connect=s.connect_timeout_s)
        try:
            r = await self._client().post(
                f"{s.url.rstrip('/')}/v1/score",
                params={"text": text},
                content=data,
                headers={"X-Scorer-Token": token, "Content-Type": "audio/wav"},
                timeout=timeout,
            )
        except httpx.TimeoutException:
            return UNAVAILABLE, "timeout"
        except httpx.HTTPError as exc:
            return UNAVAILABLE, f"down:{type(exc).__name__}"
        if r.status_code == 503:
            busy = _json(r).get("abstain") == "busy"
            return (BUSY, "busy") if busy else (UNAVAILABLE, "loading")
        if r.status_code != 200:
            return UNAVAILABLE, f"http_{r.status_code}"
        try:
            out = ScorerOut.model_validate(_json(r))
        except ValidationError:
            return UNAVAILABLE, "bad_response"
        if out.status == "scored" and (out.band is None or out.therapist is None):
            return UNAVAILABLE, "bad_response"
        if out.status == "abstain" and out.abstain is None:
            return UNAVAILABLE, "bad_response"
        return out, out.status if out.status == "scored" else f"abstain:{out.abstain}"


def _json(r: httpx.Response) -> dict:
    try:
        body = r.json()
    except ValueError:
        return {}
    return body if isinstance(body, dict) else {}


def scorer_for(state) -> Scorer:
    """``app.state.speaking_scorer`` if set (tests inject a fake), else a client built from the environment."""
    scorer = getattr(state, "speaking_scorer", None)
    if scorer is None:
        scorer = ScorerClient()
        state.speaking_scorer = scorer
    return scorer
