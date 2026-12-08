"""Persistence around the pure engine: skills, item ratings, staircases, confusions."""
from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ...ids import utcnow
from .engine import elo, mastery
from .engine.staircase import SnrState, SpeedState, UpDownState, snr_threshold
from .models import Confusion, ItemRating, SkillEstimate, Staircase


def skill_key(task: str, set_id: str, condition: str) -> str:
    return f"{task}.{set_id}.{condition}"


def condition_key(task: str, condition: str) -> str:
    return f"{task}.{condition}"


async def insert_ignore(db: AsyncSession, model: Any, values: dict[str, Any], index_elements: list[str]) -> None:
    dialect = db.get_bind().dialect.name
    if dialect == "sqlite":
        from sqlalchemy.dialects.sqlite import insert
    else:
        from sqlalchemy.dialects.postgresql import insert
    await db.execute(insert(model).values(**values).on_conflict_do_nothing(index_elements=index_elements))


# ---- skills --------------------------------------------------------------------------------------------------------
async def skills_for(db: AsyncSession, learner_id: uuid.UUID) -> dict[str, SkillEstimate]:
    rows = (await db.execute(select(SkillEstimate).where(SkillEstimate.learner_id == learner_id))).scalars().all()
    return {r.skill_key: r for r in rows}


async def ensure_skill(db: AsyncSession, learner_id: uuid.UUID, key: str, band_theta: float) -> SkillEstimate:
    row = await db.get(SkillEstimate, (learner_id, key))
    if row is not None:
        return row
    task = key.split(".", 1)[0]
    others = [
        r.theta
        for r in (await db.execute(select(SkillEstimate).where(SkillEstimate.learner_id == learner_id))).scalars()
        if r.skill_key.split(".", 1)[0] == task
    ]
    row = SkillEstimate(
        learner_id=learner_id, skill_key=key, theta=elo.theta0(band_theta, others), n=0, ewma_raw=0.0, ewma_n=0,
        talkers=[], retests=[], hinted=False,
    )
    db.add(row)
    await db.flush()
    return row


def skill_estimate(row: SkillEstimate | None) -> float | None:
    return None if row is None else mastery.ewma_estimate(row.ewma_raw, row.ewma_n)


def skill_mastered(row: SkillEstimate | None) -> bool:
    if row is None:
        return False
    return mastery.is_mastered(row.ewma_raw, row.ewma_n, list(row.talkers or []), list(row.retests or []), bool(row.hinted))


def skill_out(row: SkillEstimate) -> dict[str, Any]:
    task, rest = row.skill_key.split(".", 1)
    set_id, condition = rest.rsplit(".", 1)
    return {
        "skillKey": row.skill_key, "task": task, "setId": set_id, "condition": condition, "theta": round(row.theta, 4),
        "n": row.n, "estimate": None if (e := skill_estimate(row)) is None else round(e, 2), "items": row.ewma_n,
        "mastered": skill_mastered(row), "masteredAt": row.mastered_at.isoformat() if row.mastered_at else None,
        "talkers": sorted(set(row.talkers or [])), "hinted": bool(row.hinted), "retests": list(row.retests or []),
    }


def record_item_outcome(row: SkillEstimate, credit: float) -> None:
    row.ewma_raw, row.ewma_n = mastery.ewma_update(row.ewma_raw, row.ewma_n, credit)
    if row.mastered_at is None and skill_mastered(row):
        row.mastered_at = utcnow()


# ---- item ratings --------------------------------------------------------------------------------------------------
async def get_rating(db: AsyncSession, item_id: str, cond_key: str, difficulty: int) -> ItemRating:
    row = await db.get(ItemRating, (item_id, cond_key))
    if row is None:
        await insert_ignore(
            db, ItemRating, {"item_id": item_id, "condition_key": cond_key, "b": elo.b0(difficulty), "n": 0},
            ["item_id", "condition_key"],
        )
        row = await db.get(ItemRating, (item_id, cond_key))
        assert row is not None
    return row


async def ratings_for(db: AsyncSession, cond_key: str) -> dict[str, ItemRating]:
    rows = (await db.execute(select(ItemRating).where(ItemRating.condition_key == cond_key))).scalars().all()
    return {r.item_id: r for r in rows}


# ---- staircases ----------------------------------------------------------------------------------------------------
async def get_track(db: AsyncSession, learner_id: uuid.UUID, track_key: str) -> Staircase | None:
    return await db.get(Staircase, (learner_id, track_key))


def updown_state(row: Staircase) -> UpDownState:
    st = row.state or {}
    return UpDownState(level=int(row.level), streak=int(st.get("streak", 0)), last_dir=row.last_dir,
                       reversals=row.reversals, trials=int(st.get("trials", 0)))


def store_updown(row: Staircase, s: UpDownState) -> None:
    row.level, row.last_dir, row.reversals = float(s.level), s.last_dir, s.reversals
    row.state = {"streak": s.streak, "trials": s.trials}


def snr_state(row: Staircase) -> SnrState:
    st = row.state or {}
    return SnrState(level=row.level, session_reversals=int(st.get("sessionReversals", 0)), last_dir=row.last_dir,
                    trials=int(st.get("trials", 0)), reversal_levels=tuple(st.get("reversalLevels", ())),
                    recent_levels=tuple(st.get("recentLevels", ())))


def store_snr(row: Staircase, s: SnrState) -> None:
    row.level, row.last_dir, row.reversals = s.level, s.last_dir, len(s.reversal_levels)
    row.threshold_est = snr_threshold(s)
    row.state = {"sessionReversals": s.session_reversals, "trials": s.trials,
                 "reversalLevels": list(s.reversal_levels), "recentLevels": list(s.recent_levels)}


def speed_state(row: Staircase) -> SpeedState:
    return SpeedState(index=int(row.level), window=tuple(bool(x) for x in (row.state or {}).get("window", ())))


def store_speed(row: Staircase, s: SpeedState) -> None:
    row.level = float(s.index)
    row.state = {"window": list(s.window)}


async def ensure_track(db: AsyncSession, learner_id: uuid.UUID, track_key: str, level: float) -> Staircase:
    row = await get_track(db, learner_id, track_key)
    if row is None:
        row = Staircase(learner_id=learner_id, track_key=track_key, level=level, reversals=0, last_dir=0, state={})
        db.add(row)
        await db.flush()
    return row


def track_out(row: Staircase) -> dict[str, Any]:
    return {"trackKey": row.track_key, "level": row.level, "reversals": row.reversals, "thresholdEst": row.threshold_est}


# ---- confusions ----------------------------------------------------------------------------------------------------
async def bump_confusion(db: AsyncSession, learner_id: uuid.UUID, target: str, chosen: str) -> None:
    result = await db.execute(
        update(Confusion)
        .where(Confusion.learner_id == learner_id, Confusion.target_unit == target, Confusion.chosen_unit == chosen)
        .values(n=Confusion.n + 1)
    )
    if not result.rowcount:
        db.add(Confusion(learner_id=learner_id, target_unit=target, chosen_unit=chosen, n=1))
        await db.flush()


async def confusion_map(db: AsyncSession, learner_id: uuid.UUID) -> dict[tuple[str, str], int]:
    rows = (await db.execute(select(Confusion).where(Confusion.learner_id == learner_id))).scalars().all()
    return {(r.target_unit, r.chosen_unit): r.n for r in rows}
