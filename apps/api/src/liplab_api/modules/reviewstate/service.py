from __future__ import annotations

import json
import uuid

from ...deps import Ctx
from ...ids import utcnow
from ...security.keyring import OWNER_LEARNER
from .models import ReviewState
from .schemas import MAX_ITEMS, ReviewItem

TABLE = "review_states"
DAY_MS = 86_400_000
SOLVED_KEEP_DAYS = 30  # solved items are listed under "맞힌 것" for 30 days, then dropped
DELETED_KEEP_DAYS = 60  # a deleted item's tombstone stays so another device learns it was deleted


def merge_item(a: ReviewItem, b: ReviewItem) -> ReviewItem:
    """Same item seen by two devices: counts only grow (max), times widen, the newest status change wins."""
    newer = a if a.last >= b.last else b
    status_src = a if a.status_at >= b.status_at else b
    return ReviewItem(
        key=a.key, type=a.type, item=a.item, where=newer.where or a.where or b.where, options=newer.options or a.options or b.options,
        first=min(a.first, b.first), last=max(a.last, b.last), wrong=max(a.wrong, b.wrong), right=max(a.right, b.right),
        status=status_src.status, status_at=status_src.status_at,
    )


def merge(old: list[ReviewItem], new: list[ReviewItem], now_ms: int) -> list[ReviewItem]:
    by: dict[str, ReviewItem] = {}
    for it in [*old, *new]:
        by[it.key] = merge_item(by[it.key], it) if it.key in by else it
    out = []
    for it in by.values():
        age = now_ms - it.status_at
        if it.status == "solved" and age > SOLVED_KEEP_DAYS * DAY_MS:
            continue
        if it.status == "deleted" and age > DELETED_KEEP_DAYS * DAY_MS:
            continue
        out.append(it)
    out.sort(key=lambda x: x.last, reverse=True)
    return out[:MAX_ITEMS]


async def read(ctx: Ctx, learner_id: uuid.UUID) -> tuple[int, list[ReviewItem]]:
    row = await ctx.db.get(ReviewState, learner_id)
    if row is None:
        return 0, []
    plain = await ctx.keys.open(OWNER_LEARNER, learner_id, TABLE, "payload_enc", learner_id, row.payload_enc)
    return row.rev, [ReviewItem.model_validate(x) for x in json.loads(plain)]


async def save(ctx: Ctx, learner_id: uuid.UUID, incoming: list[ReviewItem]) -> tuple[int, list[ReviewItem]]:
    rev, old = await read(ctx, learner_id)
    items = merge(old, incoming, int(utcnow().timestamp() * 1000))
    blob = json.dumps([x.model_dump() for x in items], ensure_ascii=False, separators=(",", ":"))
    sealed = await ctx.keys.seal(OWNER_LEARNER, learner_id, TABLE, "payload_enc", learner_id, blob)
    row = await ctx.db.get(ReviewState, learner_id)
    if row is None:
        ctx.db.add(ReviewState(learner_id=learner_id, rev=1, payload_enc=sealed))
        rev = 1
    else:
        row.rev = rev + 1
        row.payload_enc = sealed
        rev = row.rev
    await ctx.db.commit()
    return rev, items
