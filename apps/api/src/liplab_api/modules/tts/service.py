"""실시간 음성 생성(작업 TTSFIX): 사전 음원에 없는 문장만 집 서버의 Ming-3.0 TTS 서버(127.0.0.1)에 맡겨 mp3로 받는다.

- 문장 해시(SHA-256, 문장+목소리)로 디스크 캐시: 같은 문장은 두 번째부터 서버를 거치지 않는다. 캐시 용량 상한을 넘으면 오래된 것부터 지운다.
- 문장 원문은 로그·감사 기록에 남기지 않는다(길이만).
- TTS 서버는 한 번에 한 문장씩(일꾼 1) 만들므로 API 쪽에서도 동시에 1건만 보내고, 기다리는 시간이 넘으면 503 + Retry-After.
"""
from __future__ import annotations

import asyncio
import hashlib
import os
import time
from pathlib import Path

import httpx

from ...errors import AppError

MAX_CHARS = 200
VOICES = ("F", "M")


def clean(text: str) -> str:
    return " ".join(str(text or "").split()).strip().strip("\"'“”‘’").strip()


def cache_name(text: str, voice: str) -> str:
    return hashlib.sha256(f"{voice}\n{text}".encode("utf-8")).hexdigest()[:40] + ".mp3"


class TtsCache:
    def __init__(self, root: Path, max_bytes: int):
        self.root, self.max_bytes = root, max_bytes
        self.root.mkdir(parents=True, exist_ok=True)

    def get(self, name: str) -> bytes | None:
        p = self.root / name
        try:
            data = p.read_bytes()
            os.utime(p)  # 최근에 쓴 것을 늦게 지우도록
            return data
        except OSError:
            return None

    def put(self, name: str, data: bytes) -> None:
        tmp = self.root / (name + ".tmp")
        tmp.write_bytes(data)
        os.replace(tmp, self.root / name)
        self._trim()

    def _trim(self) -> None:
        files = [(f.stat().st_mtime, f.stat().st_size, f) for f in self.root.glob("*.mp3")]
        total = sum(s for _, s, _ in files)
        for _, size, f in sorted(files, key=lambda x: x[0]):
            if total <= self.max_bytes:
                break
            try:
                f.unlink()
                total -= size
            except OSError:
                pass


_http: httpx.AsyncClient | None = None


def _client() -> httpx.AsyncClient:
    """호출마다 클라이언트를 만들면 CPU 0.22초가 이벤트 루프에 얹혀 API 전체가 느려져서 하나를 재사용한다."""
    global _http
    if _http is None or _http.is_closed:
        _http = httpx.AsyncClient(trust_env=False, limits=httpx.Limits(max_connections=4, max_keepalive_connections=2))
    return _http


async def synthesize(base_url: str, text: str, voice: str, timeout_s: float) -> bytes:
    try:
        r = await _client().post(
            f"{base_url.rstrip('/')}/synthesize",
            json={"text": text, "voice": voice},
            timeout=httpx.Timeout(timeout_s, connect=1.0),
        )
    except httpx.TimeoutException as exc:
        raise AppError(504, "TTS_TIMEOUT") from exc
    except httpx.HTTPError as exc:
        raise AppError(503, "TTS_UNAVAILABLE") from exc
    if r.status_code != 200 or not r.content:
        raise AppError(503, "TTS_UNAVAILABLE")
    return r.content


_lock: asyncio.Semaphore | None = None


def gate() -> asyncio.Semaphore:
    global _lock
    if _lock is None:
        _lock = asyncio.Semaphore(1)
    return _lock


async def wait_slot(wait_s: float) -> None:
    try:
        await asyncio.wait_for(gate().acquire(), timeout=wait_s)
    except asyncio.TimeoutError as exc:
        raise AppError(503, "TTS_BUSY", headers={"Retry-After": "3"}) from exc


def release_slot() -> None:
    gate().release()


__all__ = ["MAX_CHARS", "VOICES", "TtsCache", "cache_name", "clean", "synthesize", "wait_slot", "release_slot", "time"]
