from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Request
from sqlalchemy import text

from . import ENGINE_VERSION, __version__

router = APIRouter(tags=["system"])


@router.get("/health")
async def system_health(request: Request) -> dict[str, Any]:
    db_ok = True
    try:
        async with request.app.state.sessionmaker() as db:
            await db.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001 - reported, not raised
        db_ok = False
    pack = request.app.state.content
    return {
        "status": "ok" if db_ok else "degraded",
        "version": __version__,
        "engine": ENGINE_VERSION,
        "db": "ok" if db_ok else "error",
        "content": f"{pack.pack}@{pack.version}",
    }
