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


class NoticeImageOut(ApiModel):
    src: str  # same-origin path /notice-img/<32hex>.(jpg|png|webp)
    alt: str
    w: int | None = None
    h: int | None = None


class NoticeOut(ApiModel):
    id: str
    number: int  # public number (공지 #3), 1, 2, 3 … in creation order
    title: str
    body: str
    important: bool
    published_at: datetime
    images: list[NoticeImageOut] = []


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
        NoticeOut(id=str(n.id), number=n.seq, title=n.title, body=n.body, important=n.important, published_at=n.starts_at or n.created_at,
                  images=[NoticeImageOut(src=i["src"], alt=i["alt"], w=i.get("w"), h=i.get("h")) for i in (n.images or []) if isinstance(i, dict) and i.get("src") and i.get("alt")])
        for n in rows
    ])
