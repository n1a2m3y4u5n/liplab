from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Request

router = APIRouter(tags=["content"])


@router.get("/content/pack")
async def content_get_pack(request: Request) -> dict[str, Any]:
    """Summary of the loaded content pack (public; items are not secret, answers are re-scored on the server)."""
    return request.app.state.content.summary()
