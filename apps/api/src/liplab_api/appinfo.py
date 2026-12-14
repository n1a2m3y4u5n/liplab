"""GET /app/version: tells an installed app whether it must (or may) update. Settings come from the environment."""
from __future__ import annotations

import re
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request

from .schemas import ApiModel
from .security.ratelimit import ip_limit

router = APIRouter(prefix="/app", tags=["app"])


def parse_version(raw: str) -> tuple[int, int, int]:
    """'1.4.2', 'v1.4', '1.4.2-beta.1' -> (1, 4, 2). Anything unreadable is (0, 0, 0)."""
    m = re.match(r"^\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?", raw or "")
    if not m:
        return (0, 0, 0)
    return (int(m.group(1)), int(m.group(2) or 0), int(m.group(3) or 0))


class AppVersionOut(ApiModel):
    platform: str
    min_version: str  # below this: block with an "update" screen
    latest: str
    update_required: bool  # the installed version is below min_version
    update_available: bool  # a newer version exists: a gentle notice
    update_url: str | None = None  # store page for the platform


@router.get("/version", response_model=AppVersionOut, dependencies=[Depends(ip_limit("app.version"))])
async def app_version(
    request: Request,
    platform: Literal["ios", "android", "web"] = "ios",
    version: str | None = Query(default=None, max_length=32, description="installed app version, e.g. 1.2.0"),
) -> AppVersionOut:
    s = request.app.state.settings
    have = parse_version(version) if version else None
    store = {"ios": s.app_store_url_ios, "android": s.app_store_url_android}.get(platform) or None
    return AppVersionOut(
        platform=platform,
        min_version=s.app_min_version,
        latest=s.app_latest_version,
        update_required=have is not None and have < parse_version(s.app_min_version),
        update_available=have is not None and have < parse_version(s.app_latest_version),
        update_url=store,
    )
