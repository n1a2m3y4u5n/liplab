from __future__ import annotations

import time
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text

from . import ENGINE_VERSION, __version__

router = APIRouter(tags=["system"])
SCORER_CACHE_S = 5.0


async def scorer_state(request: Request) -> str:
    """``ready`` | ``loading`` | ``down``. Cached a few seconds so a probe loop cannot hammer the scorer. A test double
    without ``health`` counts as ready."""
    state = request.app.state
    cached = getattr(state, "scorer_health_cache", None)
    now = time.monotonic()
    if cached and now - cached[0] < SCORER_CACHE_S:
        return cached[1]
    from .modules.speaking.scorer_client import scorer_for

    client = scorer_for(state)
    result = await client.health() if hasattr(client, "health") else "ready"
    state.scorer_health_cache = (now, result)
    return result


@router.get("/health")
async def system_health(request: Request) -> Any:
    db_ok = True
    try:
        async with request.app.state.sessionmaker() as db:
            await db.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001 - reported, not raised
        db_ok = False
    pack = request.app.state.content
    body = {
        "status": "ok" if db_ok else "degraded",
        "version": __version__,
        "engine": ENGINE_VERSION,
        "db": "ok" if db_ok else "error",
        "scorer": await scorer_state(request),
        "content": f"{pack.pack}@{pack.version}",
    }
    # 503 when the database is gone so a load balancer / Fly check takes the instance out of rotation.
    # A scorer that is still loading does not make the API unhealthy (speaking says "no reference score").
    return JSONResponse(body, status_code=200 if db_ok else 503)
