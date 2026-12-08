"""Homework: a linked viewer assigns, the learner sees and does it, progress is counted from the practice log."""
from __future__ import annotations

import uuid
from datetime import date, timedelta
from typing import Any

from sqlalchemy import func, select

from ...deps import Ctx
from ...errors import AppError
from ...ids import utcnow, uuid7
from ...security.keyring import OWNER_LEARNER
from ..learners.models import LearnerProfile
from ..practice import digest as log_digest_out
from ..practice.service import log_digest, to_ms
from ..sharing.derive import kst_date
from ..sharing.models import CareLink
from ..sharing.service import effective_scopes, viewer_name
from . import targets
from .models import Homework
from .schemas import (
    MAX_SPAN_DAYS, HomeworkIn, HomeworkPatch, LearnerHomeworkOut, Progress, ViewerHomeworkOut,
)

TABLE = "homework"
# Open items per link. Not a plan limit (assigning is free, 06 §2.4): a short list a learner can actually do.
MAX_OPEN_PER_LINK = 12
# Counts per target say *what* was practised, so only 'sessions' (which already lists each session's title) shows
# them. 'summary' alone (when and how long) used to as well, and retargeting one item revealed the learner's practice
# unit by unit (security review L2).
PROGRESS_SCOPES = frozenset({"sessions"})


def today_kst() -> date:
    return kst_date(to_ms(utcnow()))


def state_of(hw: Homework, today: date) -> str:
    if hw.declined_at is not None:
        return "declined"
    if today < hw.start_on:
        return "upcoming"
    if today > hw.due_on:
        return "ended"
    return "open"


def check_dates(start: date, due: date, today: date, *, creating: bool) -> None:
    if due < start:
        raise AppError(422, "VALIDATION_FAILED", "끝나는 날은 시작하는 날과 같거나 뒤여야 해요.")
    if (due - start).days > MAX_SPAN_DAYS:
        raise AppError(422, "VALIDATION_FAILED", "숙제 기간은 26주까지 정할 수 있어요.")
    if creating and due < today:
        raise AppError(422, "VALIDATION_FAILED", "끝나는 날이 이미 지났어요.")
    if abs((start - today).days) > 366:
        raise AppError(422, "VALIDATION_FAILED", "시작하는 날을 다시 확인해 주세요.")


# ---- progress --------------------------------------------------------------------------------------------------------
Units = dict[str, dict[str, list[int]]]  # unit -> Korean day (ISO) -> [sessions started that day, latest endedAt]


def unit_days(sessions: list[dict[str, Any]]) -> Units:
    """The per-unit, per-day counts homework progress needs (the log digest keeps the same map up to date)."""
    out: Units = {}
    for s in sessions:
        cell = out.setdefault(s["unit"], {}).setdefault(kst_date(s["startedAt"]).isoformat(), [0, 0])
        cell[0] += 1
        cell[1] = max(cell[1], s["endedAt"])
    return out


def progress(hw: Homework, sessions: list[dict[str, Any]] | Units, today: date) -> Progress | None:
    """Sessions on the target between start and due (Korean days); 'this week' = from Monday (or the start) to today.
    ``sessions``: decrypted sessions, or their ``unit_days`` map (what the read paths have)."""
    if not targets.countable(hw.target):
        return None
    units = sessions if isinstance(sessions, dict) else unit_days(sessions)
    week_from = max(today - timedelta(days=today.weekday()), hw.start_on)
    week_to = min(today, hw.due_on)
    total = week = 0
    last: int | None = None
    for unit, days in units.items():
        if not targets.matches(hw.target, unit):
            continue
        for iso, (n, ended) in days.items():
            day = date.fromisoformat(iso)
            if day < hw.start_on or day > hw.due_on:
                continue
            total += n
            last = max(last or 0, ended)
            if week_from <= day <= week_to:
                week += n
    return Progress(this_week=week, total=total, last_at=last)


async def learner_sessions(ctx: Ctx, learner_id: uuid.UUID, items: list[Homework]) -> Units:
    """Per-unit day counts from the learner's log digest (one decryption, security review H3), only when some item can
    be counted."""
    if not any(targets.countable(h.target) for h in items):
        return {}
    return log_digest_out.units_out(await log_digest(ctx, learner_id))


# ---- sealing ---------------------------------------------------------------------------------------------------------
async def _seal(ctx: Ctx, hw: Homework, column: str, value: str | None) -> str | None:
    return None if value is None else await ctx.keys.seal(OWNER_LEARNER, hw.learner_id, TABLE, column, hw.id, value)


async def _open(ctx: Ctx, hw: Homework, column: str) -> str | None:
    blob = getattr(hw, column)
    return None if blob is None else await ctx.keys.open(OWNER_LEARNER, hw.learner_id, TABLE, column, hw.id, blob)


async def _base(ctx: Ctx, hw: Homework, today: date) -> dict[str, Any]:
    return {
        "id": hw.id, "target": hw.target, "focus": await _open(ctx, hw, "focus_enc"), "per_week": hw.per_week,
        "start_on": hw.start_on, "due_on": hw.due_on, "note": await _open(ctx, hw, "note_enc"), "state": state_of(hw, today),
        "countable": targets.countable(hw.target), "created_at": hw.created_at, "updated_at": hw.updated_at,
    }


# ---- viewer side -----------------------------------------------------------------------------------------------------
async def link_items(ctx: Ctx, link: CareLink) -> list[Homework]:
    return list(
        (await ctx.db.execute(select(Homework).where(Homework.link_id == link.id).order_by(Homework.created_at, Homework.id))).scalars()
    )


async def viewer_item(ctx: Ctx, link: CareLink, homework_id: uuid.UUID) -> Homework:
    """Only the caller's own assignments, through their own active link; anything else is 404."""
    hw = await ctx.db.get(Homework, homework_id)
    if hw is None or hw.link_id != link.id:
        raise AppError(404, "NOT_FOUND")
    return hw


async def progress_visible(ctx: Ctx, link: CareLink) -> bool:
    scopes, _locked = await effective_scopes(ctx, link)
    return bool(PROGRESS_SCOPES & set(scopes))


async def viewer_out(ctx: Ctx, link: CareLink, items: list[Homework]) -> list[ViewerHomeworkOut]:
    today = today_kst()
    shared = await progress_visible(ctx, link)
    sessions = await learner_sessions(ctx, link.learner_id, items) if shared else {}
    return [
        ViewerHomeworkOut(**await _base(ctx, hw, today), progress=progress(hw, sessions, today) if shared else None, progress_shared=shared)
        for hw in items
    ]


async def create(ctx: Ctx, link: CareLink, body: HomeworkIn) -> Homework:
    today = today_kst()
    start = body.start_on or today
    check_dates(start, body.due_on, today, creating=True)
    open_now = (
        await ctx.db.execute(
            select(func.count()).select_from(Homework).where(
                Homework.link_id == link.id, Homework.declined_at.is_(None), Homework.due_on >= today
            )
        )
    ).scalar_one()
    if open_now >= MAX_OPEN_PER_LINK:
        raise AppError(409, "HOMEWORK_LIMIT")
    hw = Homework(
        id=uuid7(), link_id=link.id, learner_id=link.learner_id, target=body.target, per_week=body.per_week,
        start_on=start, due_on=body.due_on, hidden=False,
    )
    hw.focus_enc = await _seal(ctx, hw, "focus_enc", body.focus)
    hw.note_enc = await _seal(ctx, hw, "note_enc", body.note)
    ctx.db.add(hw)
    await ctx.db.commit()
    await ctx.db.refresh(hw)
    return hw


async def update(ctx: Ctx, hw: Homework, body: HomeworkPatch) -> list[str]:
    """Applies the sent fields; returns their names (for the audit log, never the values)."""
    sent = body.model_fields_set
    start = body.start_on if "start_on" in sent and body.start_on else hw.start_on
    due = body.due_on if "due_on" in sent and body.due_on else hw.due_on
    if {"start_on", "due_on"} & sent:
        check_dates(start, due, today_kst(), creating=False)
    hw.start_on, hw.due_on = start, due
    if "target" in sent and body.target:
        hw.target = body.target
    if "per_week" in sent and body.per_week:
        hw.per_week = body.per_week
    if "focus" in sent:
        hw.focus_enc = await _seal(ctx, hw, "focus_enc", body.focus)
    if "note" in sent:
        hw.note_enc = await _seal(ctx, hw, "note_enc", body.note)
    hw.updated_at = utcnow()
    await ctx.db.commit()
    await ctx.db.refresh(hw)
    return sorted(sent)


# ---- learner side ----------------------------------------------------------------------------------------------------
async def learner_items(ctx: Ctx, learner: LearnerProfile) -> list[tuple[Homework, CareLink]]:
    """Everything assigned to this learner through an approved link (a cut link took its homework with it)."""
    rows = await ctx.db.execute(
        select(Homework, CareLink)
        .join(CareLink, CareLink.id == Homework.link_id)
        .where(Homework.learner_id == learner.id, CareLink.status == "active")
        .order_by(Homework.due_on, Homework.created_at, Homework.id)
    )
    return [(hw, link) for hw, link in rows.all()]


async def learner_out(ctx: Ctx, learner: LearnerProfile, pairs: list[tuple[Homework, CareLink]]) -> list[LearnerHomeworkOut]:
    today = today_kst()
    sessions = await learner_sessions(ctx, learner.id, [hw for hw, _ in pairs])
    names: dict[uuid.UUID, str] = {}
    out = []
    for hw, link in pairs:
        if link.id not in names:
            names[link.id] = await viewer_name(ctx, link)
        out.append(LearnerHomeworkOut(
            **await _base(ctx, hw, today), link_id=link.id, from_name=names[link.id], from_role=link.role, hidden=hw.hidden,
            progress=progress(hw, sessions, today),
        ))
    return out


async def learner_item(ctx: Ctx, learner: LearnerProfile, homework_id: uuid.UUID) -> tuple[Homework, CareLink]:
    row = (
        await ctx.db.execute(
            select(Homework, CareLink)
            .join(CareLink, CareLink.id == Homework.link_id)
            .where(Homework.id == homework_id, Homework.learner_id == learner.id, CareLink.status == "active")
        )
    ).first()
    if row is None:
        raise AppError(404, "NOT_FOUND")
    return row[0], row[1]
