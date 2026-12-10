"""Dev/ops CLI for replying to a support ticket (no web admin panel).

Usage (from apps/api):
  .venv\\Scripts\\python.exe scripts\\support_reply.py <ticket_no_or_id> "<reply text>" [--status answered|in_progress]
"""
from __future__ import annotations

import argparse
import asyncio
import sys
import uuid
from pathlib import Path

API_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_ROOT / "src"))

from sqlalchemy import select  # noqa: E402

from liplab_api.config import Settings  # noqa: E402
from liplab_api.db import make_engine, make_sessionmaker  # noqa: E402
from liplab_api.jobs.runner import run_due_jobs  # noqa: E402
from liplab_api.modules.support.models import SupportTicket  # noqa: E402
from liplab_api.modules.support.service import add_message  # noqa: E402
from liplab_api.security.audit import AuditWriter  # noqa: E402
from liplab_api.security.crypto import StaticKeyProvider  # noqa: E402
from liplab_api.security.keyring import KeyRing  # noqa: E402


async def reply_ticket(ticket_ref: str, body: str, status: str = "answered", settings: Settings | None = None) -> str:
    settings = settings or Settings()
    settings.validate_runtime()
    engine = make_engine(settings.database_url)
    sessionmaker = make_sessionmaker(engine)
    provider = StaticKeyProvider(settings.keks, settings.kek_active)
    audit = AuditWriter(sessionmaker, settings.ip_hmac_key_bytes)
    try:
        async with sessionmaker() as db:
            ticket: SupportTicket | None = None
            try:
                tid = uuid.UUID(ticket_ref)
                ticket = await db.get(SupportTicket, tid)
            except ValueError:
                ticket = (
                    await db.execute(select(SupportTicket).where(SupportTicket.ticket_no == ticket_ref.strip().upper()))
                ).scalar_one_or_none()
            if ticket is None:
                raise SystemExit(f"Ticket not found: {ticket_ref}")
            keys = KeyRing(db, provider)
            await add_message(db, keys, ticket, role="staff", body=body, new_status=status)
            await db.commit()
            await audit.write("support.staff_reply", actor_id=None, target=f"ticket:{ticket.id}", detail={"status": status})
            ticket_no = ticket.ticket_no
        if settings.env in ("dev", "test"):
            await run_due_jobs(sessionmaker, provider, audit)
        return ticket_no
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Reply to a LIPLAB support ticket.")
    parser.add_argument("ticket", help="Ticket number (e.g. LP-20261210-ABC123) or UUID")
    parser.add_argument("message", help="Reply text (max 2000 chars)")
    parser.add_argument("--status", choices=("answered", "in_progress"), default="answered")
    args = parser.parse_args()
    ticket_no = asyncio.run(reply_ticket(args.ticket, args.message, args.status))
    print(f"Replied to {ticket_no} (status={args.status})")


if __name__ == "__main__":
    main()
