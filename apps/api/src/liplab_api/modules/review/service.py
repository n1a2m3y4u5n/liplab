"""FSRS review (05-architecture §5.7) with py-fsrs: retention 0.9, max interval 60 days, 20 cards a day.

Fuzzing is off so the TypeScript side can reproduce schedules from the same vectors.
"""
from __future__ import annotations

import uuid
from datetime import datetime
from statistics import median

from fsrs import Card, Rating, Scheduler, State
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...ids import kst_day_start
from ..training.models import Attempt
from .models import SrsCard

SCHEDULER = Scheduler(desired_retention=0.9, maximum_interval=60, enable_fuzzing=False)
REVIEW_STEP = "REVIEW"


def card_key_for_item(item_id: str) -> str:
    return f"item:{item_id}"


def to_fsrs(row: SrsCard) -> Card:
    return Card(
        card_id=0, state=State(row.state), step=row.step, stability=row.stability, difficulty=row.difficulty,
        due=row.due_at, last_review=row.last_review_at,
    )


def apply(row: SrsCard, card: Card, rating: Rating, previous_state: State | None) -> None:
    row.state = int(card.state)
    row.step = card.step
    row.stability = card.stability
    row.difficulty = card.difficulty
    row.due_at = card.due
    row.last_review_at = card.last_review
    row.reps += 1
    if rating == Rating.Again and previous_state == State.Review:
        row.lapses += 1


def schedule(row: SrsCard | None, rating: int, now: datetime) -> tuple[Card, State | None]:
    card = Card(card_id=0) if row is None else to_fsrs(row)
    previous = None if row is None else State(row.state)
    new_card, _ = SCHEDULER.review_card(card, Rating(rating), review_datetime=now)
    return new_card, previous


async def ensure_card_again(db: AsyncSession, learner_id: uuid.UUID, item_id: str, now: datetime) -> SrsCard:
    """A missed or hinted item becomes (or lapses) a card, reviewed 'Again' now."""
    key = card_key_for_item(item_id)
    row = (
        await db.execute(select(SrsCard).where(SrsCard.learner_id == learner_id, SrsCard.card_key == key))
    ).scalar_one_or_none()
    card, previous = schedule(row, int(Rating.Again), now)
    if row is None:
        row = SrsCard(learner_id=learner_id, card_key=key, item_id=item_id, state=1, due_at=card.due, reps=0, lapses=0)
        db.add(row)
    apply(row, card, Rating.Again, previous)
    await db.flush()
    return row


async def reviewed_today(db: AsyncSession, learner_id: uuid.UUID, now: datetime) -> int:
    return (
        await db.execute(
            select(func.count())
            .select_from(Attempt)
            .where(Attempt.learner_id == learner_id, Attempt.ladder_step == REVIEW_STEP, Attempt.created_at >= kst_day_start(now))
        )
    ).scalar_one()


async def due_cards(db: AsyncSession, learner_id: uuid.UUID, now: datetime, daily_cap: int) -> tuple[list[SrsCard], int]:
    """Due cards up to what is left of today's cap; the rest roll over quietly (02 §4.5)."""
    left = max(0, daily_cap - await reviewed_today(db, learner_id, now))
    rows = (
        await db.execute(
            select(SrsCard)
            .where(SrsCard.learner_id == learner_id, SrsCard.due_at <= now)
            .order_by(SrsCard.due_at, SrsCard.id)
            .limit(left)
        )
    ).scalars().all()
    return list(rows), left


async def median_rt(db: AsyncSession, learner_id: uuid.UUID) -> float | None:
    rts = (
        await db.execute(
            select(Attempt.rt_ms)
            .where(Attempt.learner_id == learner_id, Attempt.correct.is_(True), Attempt.rt_ms.is_not(None),
                   Attempt.ladder_step == "SOUND")
            .order_by(Attempt.created_at.desc())
            .limit(50)
        )
    ).scalars().all()
    return float(median(rts)) if rts else None
