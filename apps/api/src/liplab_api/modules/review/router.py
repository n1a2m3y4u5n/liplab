from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from fsrs import Rating
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from ...deps import Ctx, get_ctx, user_rate_limit
from ...errors import AppError
from ...ids import utcnow, uuid7
from ...schemas import ApiModel
from ..adaptive.engine.review import AGAIN, HARD, grade
from ..adaptive.service import skill_key
from ..content.loader import ContentPack
from ..learners.models import LearnerProfile
from ..learners.service import require_learner
from ..training.models import Attempt
from .models import SrsCard
from .service import REVIEW_STEP, apply, due_cards, median_rt, schedule

router = APIRouter(tags=["review"], dependencies=[Depends(user_rate_limit)])
GRADE_NAME = {AGAIN: "again", HARD: "hard", 3: "good"}


class ReviewAnswerIn(ApiModel):
    client_attempt_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_\-:.]+$")
    card_key: str = Field(min_length=1, max_length=96)
    response: str = Field(min_length=1, max_length=32)
    replays: int = Field(default=0, ge=0, le=50)
    rt_ms: int | None = Field(default=None, ge=0, le=600_000)


def _card_out(card: SrsCard, pack: ContentPack, idx: int) -> dict[str, Any]:
    item = pack.items.get(card.item_id or "")
    speakers = pack.train_speakers
    speaker = speakers[idx % len(speakers)]
    return {
        "cardKey": card.card_key,
        "itemId": card.item_id,
        "setId": item.set_id if item else None,
        "setLabel": pack.sets[item.set_id].label if item else None,
        "options": list(item.options) if item else [],
        "audio": {"target": f"{card.item_id}@{speaker}", "speaker": speaker, "synthetic": True},
        "dueAt": card.due_at.isoformat(),
        "reps": card.reps,
        "lapses": card.lapses,
    }


@router.get("/learners/{learner_id}/review/due")
async def review_due(
    learner: LearnerProfile = Depends(require_learner("review")), ctx: Ctx = Depends(get_ctx)
) -> dict[str, Any]:
    """Due cards, at most 20 a day; the rest roll over to tomorrow without any 'overdue' pressure."""
    cards, left = await due_cards(ctx.db, learner.id, utcnow(), ctx.settings.review_daily_cap)
    pack: ContentPack = ctx.state.content
    return {"cards": [_card_out(c, pack, i) for i, c in enumerate(cards)], "dailyCap": ctx.settings.review_daily_cap,
            "remainingToday": left}


@router.post("/learners/{learner_id}/review/answer")
async def review_answer(
    body: ReviewAnswerIn, learner: LearnerProfile = Depends(require_learner("review")), ctx: Ctx = Depends(get_ctx)
) -> dict[str, Any]:
    existing = (
        await ctx.db.execute(
            select(Attempt).where(Attempt.learner_id == learner.id, Attempt.client_attempt_id == body.client_attempt_id)
        )
    ).scalar_one_or_none()
    if existing is not None:
        return {**existing.result, "replayed": True}
    card = (
        await ctx.db.execute(select(SrsCard).where(SrsCard.learner_id == learner.id, SrsCard.card_key == body.card_key))
    ).scalar_one_or_none()
    pack: ContentPack = ctx.state.content
    item = pack.items.get(card.item_id or "") if card else None
    if card is None or item is None:
        raise AppError(404, "NOT_FOUND")
    if body.response not in item.options:
        raise AppError(422, "VALIDATION_FAILED", extra={"reason": "response is not one of the options"})
    now = utcnow()
    correct = body.response == item.target
    rating = grade(correct, body.replays, body.rt_ms, await median_rt(ctx.db, learner.id))
    new_card, previous = schedule(card, rating, now)
    apply(card, new_card, Rating(rating), previous)
    result = {
        "cardKey": card.card_key, "correct": correct, "answer": item.target, "grade": GRADE_NAME[rating],
        "dueAt": card.due_at.isoformat(), "intervalDays": round((card.due_at - now).total_seconds() / 86400, 3),
        "replayed": False,
    }
    ctx.db.add(Attempt(
        id=uuid7(), session_id=None, learner_id=learner.id, item_id=item.id, client_attempt_id=body.client_attempt_id,
        task="identify", skill_key=skill_key("identify", item.set_id, "quiet"), ladder_step=REVIEW_STEP,
        condition={}, response=body.response, correct=correct, score=None, p_expected=None, weight=0.0,
        rt_ms=body.rt_ms, replays=body.replays, result=result,
    ))
    try:
        await ctx.db.commit()
    except IntegrityError as exc:
        await ctx.db.rollback()
        raise AppError(409, "CONFLICT") from exc
    return result
