"""Practice-log sync (decision 0006): append-only, idempotent per (learner, session id), sealed with the learner DEK."""
from __future__ import annotations

import asyncio
import hmac
import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi.exceptions import RequestValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ...deps import Ctx
from ...errors import AppError
from ...ids import utcnow, uuid7
from ...security.crypto import decrypt_field, field_aad
from ...security.keyring import OWNER_LEARNER, KeyRing
from ..learners.models import LearnerProfile
from . import digest
from .derive import pack, payload_mac, unpack
from .models import PracticeLogDigest, PracticeLogSession
from .schemas import PracticeLogIn, PracticeLogOut, PracticeLogPage, SessionLogOut, SessionResult

TABLE = "practice_log_sessions"
DIGEST_TABLE = "practice_log_digests"
EPOCH = datetime(1970, 1, 1, tzinfo=UTC)
_MS = timedelta(milliseconds=1)

MAX_DURATION_MS = 3 * 3600 * 1000  # a session longer than 3 h is not one sitting
FUTURE_SKEW_MS = 5 * 60 * 1000  # device clocks run a little fast
MAX_AGE_MS = 400 * 86400 * 1000  # older logs are not imported
AT_SLACK_MS = 60 * 1000  # a trial's ``at`` may sit 1 min outside [startedAt, endedAt]
MAX_ERRORS = 50


def to_dt(ms: int) -> datetime:
    return EPOCH + timedelta(milliseconds=ms)  # integer arithmetic: exact to the millisecond


def to_ms(dt: datetime) -> int:
    return (dt - EPOCH) // _MS


def now_ms() -> int:
    return to_ms(utcnow())


# ---- validation (cross-field; shapes and ranges are in schemas.py) -----------------------------------------------
def check_batch(body: PracticeLogIn, now: int) -> None:
    """422 with exact field paths and a stable ``type`` per rule. Values are never echoed."""
    errors: list[dict[str, Any]] = []

    def err(loc: tuple[Any, ...], kind: str) -> None:
        if len(errors) < MAX_ERRORS:
            errors.append({"loc": ("body", "sessions", *loc), "type": kind, "msg": kind})

    for i, s in enumerate(body.sessions):
        if s.started_at > now + FUTURE_SKEW_MS:
            err((i, "startedAt"), "in_future")
        if s.started_at < now - MAX_AGE_MS:
            err((i, "startedAt"), "too_old")
        if s.ended_at < s.started_at:
            err((i, "endedAt"), "ended_before_started")
        elif s.ended_at - s.started_at > MAX_DURATION_MS:
            err((i, "endedAt"), "too_long")
        if s.ended_at > now + FUTURE_SKEW_MS:
            err((i, "endedAt"), "in_future")
        lo, hi = s.started_at - AT_SLACK_MS, s.ended_at + AT_SLACK_MS
        for j, t in enumerate(s.trials):
            if len(set(t.options)) != len(t.options):
                err((i, "trials", j, "options"), "options_not_distinct")
            if t.answer not in t.options:
                err((i, "trials", j, "answer"), "not_in_options")
            if t.picked not in t.options:
                err((i, "trials", j, "picked"), "not_in_options")
            if t.correct != (t.picked == t.answer):
                err((i, "trials", j, "correct"), "correct_mismatch")
            if not lo <= t.at <= hi:
                err((i, "trials", j, "at"), "outside_session")
    if errors:
        raise RequestValidationError(errors)


# ---- storage --------------------------------------------------------------------------------------------------------
async def open_session(keys: KeyRing, row: PracticeLogSession) -> dict[str, Any]:
    blob = await keys.open_json(OWNER_LEARNER, row.learner_id, TABLE, "payload_enc", row.id, row.payload_enc)
    return unpack(row.client_id, to_ms(row.started_at), to_ms(row.ended_at), blob)


async def upload(ctx: Ctx, learner: LearnerProfile, body: PracticeLogIn) -> PracticeLogOut:
    """Insert new sessions; same id + same payload → duplicate, same id + other payload → conflict (stored one kept)."""
    dek = await ctx.keys.get(OWNER_LEARNER, learner.id)
    sessions = [s.model_dump(mode="json", by_alias=True) for s in body.sessions]
    macs = [payload_mac(dek, s) for s in sessions]
    results: list[SessionResult] = []
    async with ctx.state.practice_locks.get(learner.id):  # one batch at a time per learner (the unique index is the backstop)
        ids = list({s["id"] for s in sessions})
        known: dict[str, str] = dict(
            (
                await ctx.db.execute(
                    select(PracticeLogSession.client_id, PracticeLogSession.payload_mac).where(
                        PracticeLogSession.learner_id == learner.id, PracticeLogSession.client_id.in_(ids)
                    )
                )
            ).all()
        )
        created: list[dict[str, Any]] = []
        for session, mac in zip(sessions, macs, strict=True):
            cid = session["id"]
            if cid in known:
                status = "duplicate" if hmac.compare_digest(known[cid], mac) else "conflict"
            else:
                row_id = uuid7()
                ctx.db.add(PracticeLogSession(
                    id=row_id, learner_id=learner.id, client_id=cid, started_at=to_dt(session["startedAt"]),
                    ended_at=to_dt(session["endedAt"]), trial_count=len(session["trials"]), payload_mac=mac,
                    payload_enc=await ctx.keys.seal_json(OWNER_LEARNER, learner.id, TABLE, "payload_enc", row_id, pack(session)),
                ))
                known[cid] = mac
                created.append(session)
                status = "created"
            results.append(SessionResult(id=cid, status=status))
        if created:  # the digest moves in the same transaction as the rows it describes
            await ctx.db.flush()
            await _digest_after_insert(ctx, learner.id, created)
        try:
            await ctx.db.commit()
        except IntegrityError as exc:  # another instance inserted the same id first; the retry sees it
            await ctx.db.rollback()
            raise AppError(409, "CONFLICT") from exc
    count = {k: sum(1 for r in results if r.status == k) for k in ("created", "duplicate", "conflict")}
    return PracticeLogOut(results=results, **count)


async def page(ctx: Ctx, learner_id: uuid.UUID, after: uuid.UUID | None, limit: int) -> PracticeLogPage:
    """Oldest-received first (newest last). Row ids are UUIDv7 assigned on receipt and rows never change, so a cursor
    stays valid forever and a later call with the last ``nextCursor`` returns only what arrived since."""
    q = select(PracticeLogSession).where(PracticeLogSession.learner_id == learner_id)
    if after is not None:
        q = q.where(PracticeLogSession.id > after)
    rows = (await ctx.db.execute(q.order_by(PracticeLogSession.id).limit(limit + 1))).scalars().all()
    more = len(rows) > limit
    rows = rows[:limit]
    items = [SessionLogOut.model_validate(await open_session(ctx.keys, r)) for r in rows]
    cursor = str(rows[-1].id) if rows else (str(after) if after is not None else None)
    return PracticeLogPage(items=items, next_cursor=cursor, has_more=more)


async def learner_rows(db: AsyncSession, learner_id: uuid.UUID) -> list[PracticeLogSession]:
    return list(
        (
            await db.execute(
                select(PracticeLogSession)
                .where(PracticeLogSession.learner_id == learner_id)
                .order_by(PracticeLogSession.started_at, PracticeLogSession.client_id)
            )
        ).scalars()
    )


async def derived_progress(ctx: Ctx, learner_id: uuid.UUID) -> dict[str, Any]:
    """Per-phoneme listening mastery recomputed on the server from the stored raw trials (same numbers as the web;
    lipreading sessions are stored and restored but never count toward it). Read from the digest: one decryption."""
    return digest.progress_out(await log_digest(ctx, learner_id))


# ---- digest (security review H3) -------------------------------------------------------------------------------------
async def _log_mark(db: AsyncSession, learner_id: uuid.UUID) -> tuple[int, uuid.UUID | None]:
    # No max(uuid) in PostgreSQL: the highest id is the first one in descending order (same order on both databases).
    n = (await db.execute(select(func.count()).where(PracticeLogSession.learner_id == learner_id))).scalar_one()
    high = (
        await db.execute(
            select(PracticeLogSession.id)
            .where(PracticeLogSession.learner_id == learner_id)
            .order_by(PracticeLogSession.id.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    return int(n), high


async def _digest_row(db: AsyncSession, learner_id: uuid.UUID) -> PracticeLogDigest | None:
    q = select(PracticeLogDigest).where(PracticeLogDigest.learner_id == learner_id).execution_options(populate_existing=True)
    return (await db.execute(q)).scalar_one_or_none()


async def _open_digest(ctx: Ctx, row: PracticeLogDigest) -> dict[str, Any]:
    state = await ctx.keys.open_json(OWNER_LEARNER, row.learner_id, DIGEST_TABLE, "payload_enc", row.learner_id, row.payload_enc)
    return state if isinstance(state, dict) and state.get("v") == digest.VERSION else {}


async def _save_digest(ctx: Ctx, learner_id: uuid.UUID, row: PracticeLogDigest | None, state: dict[str, Any]) -> None:
    n, high = await _log_mark(ctx.db, learner_id)
    blob = await ctx.keys.seal_json(OWNER_LEARNER, learner_id, DIGEST_TABLE, "payload_enc", learner_id, state)
    if row is None:
        ctx.db.add(PracticeLogDigest(learner_id=learner_id, sessions=n, high_id=high, payload_enc=blob))
    else:
        row.sessions, row.high_id, row.payload_enc = n, high, blob


def _build_sync(dek: bytes, rows: list[tuple[Any, ...]]) -> dict[str, Any]:
    sessions = []
    for row_id, client_id, started_at, ended_at, payload_enc in rows:
        blob = json.loads(decrypt_field(dek, payload_enc, field_aad(TABLE, "payload_enc", str(row_id))))
        sessions.append(unpack(client_id, to_ms(started_at), to_ms(ended_at), blob))
    return digest.build(sessions)


async def rebuild_digest(ctx: Ctx, learner_id: uuid.UUID) -> dict[str, Any]:
    """The whole log, once: for a log that predates the digest, or a session that arrived out of order. Decryption and
    the fold run in a worker thread, not on the event loop."""
    rows = (
        await ctx.db.execute(
            select(PracticeLogSession.id, PracticeLogSession.client_id, PracticeLogSession.started_at,
                   PracticeLogSession.ended_at, PracticeLogSession.payload_enc)
            .where(PracticeLogSession.learner_id == learner_id)
        )
    ).all()
    dek = await ctx.keys.get(OWNER_LEARNER, learner_id)
    return await asyncio.to_thread(_build_sync, dek, [tuple(r) for r in rows])


async def _digest_after_insert(ctx: Ctx, learner_id: uuid.UUID, created: list[dict[str, Any]]) -> None:
    """Fold the sessions just inserted (from the request: nothing is decrypted) into the digest, or rebuild it when it
    doesn't describe the log as it was before them, or when one of them sorts before the mastery watermark."""
    n, _high = await _log_mark(ctx.db, learner_id)
    row = await _digest_row(ctx.db, learner_id)
    state: dict[str, Any] | None = None
    if row is not None and row.sessions == n - len(created):
        state = await _open_digest(ctx, row) or None
        if state is not None and not digest.extend(state, created):
            state = None
    if state is None:
        state = await rebuild_digest(ctx, learner_id)
    await _save_digest(ctx, learner_id, row, state)


async def log_digest(ctx: Ctx, learner_id: uuid.UUID) -> dict[str, Any]:
    """The learner's digest for a read: one decryption when it is current (always, once written by an upload);
    otherwise rebuilt and saved once, under the learner's practice lock."""
    n, high = await _log_mark(ctx.db, learner_id)
    if n == 0:
        return digest.empty()
    row = await _digest_row(ctx.db, learner_id)
    if row is not None and row.sessions == n and row.high_id == high:
        state = await _open_digest(ctx, row)
        if state:
            return state
    async with ctx.state.practice_locks.get(learner_id):
        row = await _digest_row(ctx.db, learner_id)
        n, high = await _log_mark(ctx.db, learner_id)
        if row is not None and row.sessions == n and row.high_id == high:
            state = await _open_digest(ctx, row)
            if state:
                return state
        state = await rebuild_digest(ctx, learner_id)
        await _save_digest(ctx, learner_id, row, state)
        await ctx.db.commit()
    return state
