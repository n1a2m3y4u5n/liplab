from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from ...deps import Ctx, get_ctx, user_rate_limit
from ...errors import AppError
from ..adaptive import service as store
from ..adaptive.engine.mastery import STAGE_UNLOCK
from ..adaptive.models import Staircase
from ..learners.models import LearnerProfile
from ..learners.service import require_learner
from ..practice.service import derived_progress
from .models import TrainingSession
from .schemas import AttemptIn, FinishIn, SessionOut, SessionPage, SessionStartIn
from .service import ensure_current, finish_session, load_session, present, record_attempt, start_session

router = APIRouter(tags=["training"], dependencies=[Depends(user_rate_limit)])
STAGE_OF_TASK = {"ax": "discriminate", "identify": "identify"}
NEXT_STAGE = {"detect": "discriminate", "discriminate": "identify", "identify": "comprehend"}


def _out(s: TrainingSession) -> SessionOut:
    return SessionOut(
        id=str(s.id), kind=s.kind, status=s.status, plan=s.plan, started_at=s.started_at.isoformat(),
        ended_at=s.ended_at.isoformat() if s.ended_at else None, effort=s.effort, fatigue_flag=s.fatigue_flag,
        summary=(s.state or {}).get("summary"),
    )


@router.post("/learners/{learner_id}/sessions", response_model=SessionOut, status_code=201)
async def sessions_start(
    body: SessionStartIn, learner: LearnerProfile = Depends(require_learner("training")), ctx: Ctx = Depends(get_ctx)
) -> SessionOut:
    async with ctx.state.session_locks.get(learner.id):  # one start at a time per learner (the DB index is the backstop)
        return _out(await start_session(ctx, learner, body))


@router.get("/learners/{learner_id}/sessions", response_model=SessionPage)
async def sessions_list(
    learner: LearnerProfile = Depends(require_learner("training")),
    ctx: Ctx = Depends(get_ctx),
    cursor: uuid.UUID | None = None,
    limit: int = Query(default=20, ge=1, le=100),
) -> SessionPage:
    """Newest first; pass ``nextCursor`` back as ``cursor`` (UUIDv7 ids are time-ordered)."""
    q = select(TrainingSession).where(TrainingSession.learner_id == learner.id)
    if cursor is not None:
        q = q.where(TrainingSession.id < cursor)
    rows = (await ctx.db.execute(q.order_by(TrainingSession.id.desc()).limit(limit + 1))).scalars().all()
    more = len(rows) > limit
    rows = rows[:limit]
    return SessionPage(items=[_out(r) for r in rows], next_cursor=str(rows[-1].id) if more and rows else None)


@router.get("/learners/{learner_id}/sessions/active", response_model=SessionOut)
async def sessions_active(
    learner: LearnerProfile = Depends(require_learner("training")), ctx: Ctx = Depends(get_ctx)
) -> SessionOut:
    """The session to resume after a reload (404 when there is none)."""
    row = (
        await ctx.db.execute(
            select(TrainingSession).where(TrainingSession.learner_id == learner.id, TrainingSession.status == "active")
        )
    ).scalar_one_or_none()
    if row is None:
        raise AppError(404, "NOT_FOUND")
    return _out(row)


@router.get("/learners/{learner_id}/sessions/{session_id}", response_model=SessionOut)
async def sessions_get(
    session_id: uuid.UUID, learner: LearnerProfile = Depends(require_learner("training")), ctx: Ctx = Depends(get_ctx)
) -> SessionOut:
    return _out(await load_session(ctx, learner, session_id))


@router.get("/learners/{learner_id}/sessions/{session_id}/next")
async def sessions_next(
    session_id: uuid.UUID, learner: LearnerProfile = Depends(require_learner("training")), ctx: Ctx = Depends(get_ctx)
) -> dict[str, Any]:
    """The item on screen (idempotent until it is answered)."""
    async with ctx.state.session_locks.get(session_id):
        session = await load_session(ctx, learner, session_id)
        current = await ensure_current(ctx, learner, session)
        return present(session, current, ctx.state.content)


@router.post("/learners/{learner_id}/sessions/{session_id}/attempts")
async def sessions_attempt(
    session_id: uuid.UUID,
    body: AttemptIn,
    learner: LearnerProfile = Depends(require_learner("training")),
    ctx: Ctx = Depends(get_ctx),
) -> dict[str, Any]:
    """Record one answer / hint request / REVEAL confirm. Idempotent by ``clientAttemptId``; the server re-scores."""
    async with ctx.state.session_locks.get(session_id):
        session = await load_session(ctx, learner, session_id)
        return await record_attempt(ctx, learner, session, body)


@router.post("/learners/{learner_id}/sessions/{session_id}/finish")
async def sessions_finish(
    session_id: uuid.UUID,
    body: FinishIn,
    learner: LearnerProfile = Depends(require_learner("training")),
    ctx: Ctx = Depends(get_ctx),
) -> dict[str, Any]:
    async with ctx.state.session_locks.get(session_id):
        session = await load_session(ctx, learner, session_id)
        return await finish_session(ctx, learner, session, body.effort)


@router.get("/learners/{learner_id}/progress")
async def learner_progress(
    learner: LearnerProfile = Depends(require_learner("training")), ctx: Ctx = Depends(get_ctx)
) -> dict[str, Any]:
    """Skills (Elo θ, EWMA estimate, mastery), staircases and the recommended next stage (never locked).

    ``phonemes`` is per-phoneme mastery the server recomputes from the synced on-device practice log (decision 0006),
    the same numbers the web shows; ``practiceLog`` counts what it was computed from."""
    skills = list((await store.skills_for(ctx.db, learner.id)).values())
    tracks = (await ctx.db.execute(select(Staircase).where(Staircase.learner_id == learner.id))).scalars().all()
    stages: dict[str, Any] = {}
    for task, stage in STAGE_OF_TASK.items():
        mine = [s for s in skills if s.skill_key.startswith(task + ".")]
        mastered = sum(1 for s in mine if store.skill_mastered(s))
        ratio = mastered / len(mine) if mine else 0.0
        stages[stage] = {"skills": len(mine), "mastered": mastered, "ratio": round(ratio, 3),
                         "recommendNext": NEXT_STAGE[stage] if mine and ratio >= STAGE_UNLOCK else None}
    return {
        "skills": [store.skill_out(s) for s in sorted(skills, key=lambda s: s.skill_key)],
        "staircases": [store.track_out(t) for t in sorted(tracks, key=lambda t: t.track_key)],
        "stages": stages,
        **await derived_progress(ctx, learner.id),
    }
