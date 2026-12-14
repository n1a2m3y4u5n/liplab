"""공지사항: public read, cached 5 minutes. Only published notices inside their start/end dates."""
from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import or_, select

from ...deps import Ctx, get_anon_ctx
from ...ids import utcnow
from ...schemas import ApiModel
from ...security.ratelimit import ip_limit
from .models import Notice

router = APIRouter(tags=["notices"])


class NoticeOut(ApiModel):
    id: str
    title: str
    body: str
    important: bool
    published_at: datetime


class NoticesOut(ApiModel):
    items: list[NoticeOut]


@router.get("/notices", response_model=NoticesOut, dependencies=[Depends(ip_limit("notices.read"))])
async def notices(response: Response, ctx: Ctx = Depends(get_anon_ctx), limit: int = Query(default=20, ge=1, le=50)) -> NoticesOut:
    now = utcnow()
    rows = (
        await ctx.db.execute(
            select(Notice)
            .where(Notice.published.is_(True), or_(Notice.starts_at.is_(None), Notice.starts_at <= now), or_(Notice.ends_at.is_(None), Notice.ends_at > now))
            .order_by(Notice.starts_at.desc().nullslast(), Notice.created_at.desc())
            .limit(limit)
        )
    ).scalars().all()
    response.headers["cache-control"] = "public, max-age=300"  # same for everyone, no cookies involved
    return NoticesOut(items=[
        NoticeOut(id=str(n.id), title=n.title, body=n.body, important=n.important, published_at=n.starts_at or n.created_at) for n in rows
    ])
