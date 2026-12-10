"""Background job runner (05 §3.3). Today: account purge after the deletion grace period."""
from __future__ import annotations

import logging
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from ..ids import utcnow
from ..modules.auth.models import User
from ..security.audit import AuditWriter
from ..security.crypto import KeyProvider
from ..security.keyring import KeyRing
from .models import Job

log = logging.getLogger("liplab.jobs")


async def _purge_account(db: AsyncSession, provider: KeyProvider, audit: AuditWriter, job: Job, now: datetime) -> str:
    from ..modules.privacy.service import purge_account

    user_id = uuid.UUID(job.payload["user_id"])
    user = await db.get(User, user_id)
    if user is None:
        return "gone"
    if user.status != "deleting" or user.delete_after is None or user.delete_after > now:
        return "skipped"  # restored, or not due yet
    await purge_account(db, KeyRing(db, provider), user_id)
    await db.commit()
    await audit.write("privacy.purge", actor_id=None, target=f"user:{user_id}", detail={"job": str(job.id)})
    return "purged"


async def _mail_send(db: AsyncSession, provider: KeyProvider, audit: AuditWriter, job: Job, now: datetime) -> str:
    from ..modules.support.service import write_mail_outbox_file

    return await write_mail_outbox_file(db, KeyRing(db, provider), job)


HANDLERS: dict[str, Any] = {
    "account.purge": _purge_account,
    "mail.send": _mail_send,
}


async def run_due_jobs(
    sessionmaker: async_sessionmaker[AsyncSession], provider: KeyProvider, audit: AuditWriter, now: datetime | None = None
) -> list[tuple[str, str]]:
    """Run every queued job whose run_after has passed. Returns (job id, outcome) pairs."""
    now = now or utcnow()
    done: list[tuple[str, str]] = []
    async with sessionmaker() as db:
        jobs = (
            await db.execute(
                select(Job)
                .where(Job.status == "queued", Job.run_after <= now)
                .order_by(Job.run_after)
                .with_for_update(skip_locked=True)
            )
        ).scalars().all()
        for job in jobs:
            job.status = "running"
            job.attempts += 1
            await db.commit()
            try:
                outcome = await HANDLERS[job.kind](db, provider, audit, job, now)
                job.status = "done"
            except Exception as exc:  # noqa: BLE001 - recorded, never raised to the caller
                await db.rollback()
                job = await db.get(Job, job.id)
                job.status, job.last_error, outcome = "failed", type(exc).__name__, "failed"
                log.error("job %s failed: %s", job.kind, type(exc).__name__)
            await db.commit()
            done.append((str(job.id), outcome))
    return done
