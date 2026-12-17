"""Retention: delete what the privacy policy says we keep only for a while (docs/ops/retention.md).

One pass, run with the due jobs (``python -m liplab_api.jobs``, desk task LIPLAB-maintenance, hourly). Every step is
idempotent and bounded, so a missed day only means the next run deletes a little more.

| what | kept | how |
|---|---|---|
| support tickets (messages, attachments) | 3 years (``support_retention_days``, stamped per ticket) | ``purge_ticket`` (keys destroyed) |
| feedback (FB) | 1 year (stamped per row) | ``purge_expired_feedback`` when the module is present |
| usage events (LOG) | 13 months, then day totals without ids | ``tools.usage.prune`` when the module is present |
| security audit log | 1 year (``audit_retention_days``) | oldest rows deleted, chain re-anchored (``audit.prune``) |
| web deletion requests | 1 year (``deletion_request_retention_days``) | rows deleted |
| security counters (SECLOG) | 90 days (``seclog_retention_days``) | rows deleted |
| finished background jobs | 90 days | rows deleted |
"""
from __future__ import annotations

import importlib
import logging
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from ..config import Settings
from ..ids import utcnow
from ..modules.privacy.models import DeletionRequest
from ..modules.support.models import SupportTicket
from ..security.audit import AuditLog, AuditWriter
from ..security.crypto import KeyProvider
from ..security.keyring import KeyRing
from ..security.seclog import SecurityCounter
from .models import Job

log = logging.getLogger("liplab.retention")
BATCH = 500  # tickets per run (each destroys its keys one by one)


def _optional(module: str, name: str) -> Any:
    """A function from a module another branch adds (feedback, usage); None until that branch is merged."""
    try:
        return getattr(importlib.import_module(module), name)
    except (ImportError, AttributeError):
        return None


async def _tickets(db: AsyncSession, keys: KeyRing, now: datetime) -> int:
    from ..modules.support.service import purge_ticket

    ids = (await db.execute(select(SupportTicket.id).where(SupportTicket.retention_until <= now).limit(BATCH))).scalars().all()
    for tid in ids:
        await purge_ticket(db, keys, tid)
    await db.commit()
    return len(ids)


async def _audit(db: AsyncSession, cutoff: datetime) -> tuple[int, str | None]:
    """Delete audit rows older than ``cutoff``; return (count, hash of the newest deleted row = the new anchor)."""
    last = (
        await db.execute(select(AuditLog.hash).where(AuditLog.ts < cutoff).order_by(AuditLog.ts.desc(), AuditLog.id.desc()).limit(1))
    ).scalar_one_or_none()
    if last is None:
        return 0, None
    n = (await db.execute(delete(AuditLog).where(AuditLog.ts < cutoff))).rowcount or 0
    await db.commit()
    return n, last


async def prune_expired(
    sessionmaker: async_sessionmaker[AsyncSession], provider: KeyProvider, audit: AuditWriter, settings: Settings,
    now: datetime | None = None,
) -> dict[str, int]:
    """Run every retention step once. Returns counts per step (names only, no ids)."""
    now = now or utcnow()
    out: dict[str, int] = {}
    async with sessionmaker() as db:
        keys = KeyRing(db, provider)
        out["support_tickets"] = await _tickets(db, keys, now)

        purge_feedback = _optional("liplab_api.modules.feedback.service", "purge_expired_feedback")
        if purge_feedback is not None:
            out["feedback"] = int(await purge_feedback(db, keys, now) or 0)
            await db.commit()

        usage_prune = _optional("liplab_api.tools.usage", "prune")
        if usage_prune is not None:
            res = await usage_prune(db, settings.usage_keep_days, now)
            out["usage_events"] = int(res[1] if isinstance(res, tuple) else res or 0)  # (days rolled up, events deleted)
            await db.commit()

        cutoff = now - timedelta(days=settings.deletion_request_retention_days)
        out["deletion_requests"] = (await db.execute(delete(DeletionRequest).where(DeletionRequest.created_at < cutoff))).rowcount or 0
        out["security_counters"] = (
            await db.execute(delete(SecurityCounter).where(SecurityCounter.hour_start < now - timedelta(days=settings.seclog_retention_days)))
        ).rowcount or 0
        jobs_cutoff = now - timedelta(days=settings.job_retention_days)
        out["jobs"] = (
            await db.execute(delete(Job).where(Job.status.in_(("done", "failed")), Job.updated_at < jobs_cutoff))
        ).rowcount or 0
        await db.commit()

        n, anchor = await _audit(db, now - timedelta(days=settings.audit_retention_days))
        out["audit_log"] = n
    if anchor is not None:
        # The chain now starts after a gap; this row (itself chained) records where, so verify_chain still proves the rest.
        await audit.write("audit.prune", actor_id=None, target=None, detail={"anchor": anchor, "deleted": n})
    log.info("retention: %s", out)
    return out
