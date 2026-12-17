from __future__ import annotations

import asyncio
import time
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text

from . import ENGINE_VERSION, __version__

router = APIRouter(tags=["system"])
SCORER_CACHE_S = 5.0
DB_CACHE_S = 1.0  # a liveness probe need not hit the DB on every call; cap it so a /health flood can't drain the pool


async def db_ok_state(request: Request) -> bool:
    """Is the database reachable? Cached ~1 s (like the scorer state) so an unauthenticated /health flood runs at most
    about one ``SELECT 1`` per second instead of one per request — otherwise a probe loop drains the connection pool
    (prod) or serialises on the single SQLite writer (dev). A dead DB is still noticed within the cache window, fast
    enough for a load balancer that polls every several seconds."""
    state = request.app.state
    cached = getattr(state, "db_health_cache", None)
    now = time.monotonic()
    if cached and now - cached[0] < DB_CACHE_S:
        return cached[1]
    ok = True
    try:
        async with state.sessionmaker() as db:
            await db.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001 - reported, not raised
        ok = False
    state.db_health_cache = (now, ok)
    return ok


async def scorer_state(request: Request, max_age: float = SCORER_CACHE_S) -> str:
    """``ready`` | ``loading`` | ``down``. Cached a few seconds so a probe loop cannot hammer the scorer. A test double
    without ``health`` counts as ready."""
    state = request.app.state
    cached = getattr(state, "scorer_health_cache", None)
    now = time.monotonic()
    if cached and now - cached[0] < max_age:
        return cached[1]
    from .modules.speaking.scorer_client import scorer_for

    client = scorer_for(state)
    result = await client.health() if hasattr(client, "health") else "ready"
    state.scorer_health_cache = (now, result)
    return result


async def wait_for_scorer(request: Request, wait_s: float) -> str:
    """The scorer's state, waiting up to ``wait_s`` while it is still ``loading``/``warming`` (checked every half
    second). Other states (ready, down) answer at once: a dead scorer is not worth waiting for."""
    deadline = time.monotonic() + max(0.0, wait_s)
    state = await scorer_state(request, max_age=0.5)
    while state == "loading" and time.monotonic() < deadline:
        await asyncio.sleep(0.25)
        state = await scorer_state(request, max_age=0.5)
    return state


async def recognizer_state(request: Request) -> str:
    """``ready`` | ``loading`` | ``down`` | ``off`` (no GPU recognizer configured). Cached like the scorer's."""
    state = request.app.state
    cached = getattr(state, "recognizer_health_cache", None)
    now = time.monotonic()
    if cached and now - cached[0] < SCORER_CACHE_S:
        return cached[1]
    from .modules.speaking.recognizer_client import recognizer_for

    client = recognizer_for(state)
    result = await client.health() if hasattr(client, "health") else "off"
    state.recognizer_health_cache = (now, result)
    return result


@router.get("/health")
async def system_health(request: Request) -> Any:
    db_ok = await db_ok_state(request)
    pack = request.app.state.content
    body = {
        "status": "ok" if db_ok else "degraded",
        "version": __version__,
        "engine": ENGINE_VERSION,
        "db": "ok" if db_ok else "error",
        "scorer": await scorer_state(request),
        "recognizer": await recognizer_state(request),
        "content": f"{pack.pack}@{pack.version}",
    }
    # 503 when the database is gone so a load balancer / Fly check takes the instance out of rotation.
    # A scorer that is still loading does not make the API unhealthy (speaking says "no reference score").
    return JSONResponse(body, status_code=200 if db_ok else 503)
