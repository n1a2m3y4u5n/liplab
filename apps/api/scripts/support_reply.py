"""DEPRECATED: use the support ops command instead (docs/app/support.md).

  python -m liplab_api.tools.support reply <ticket_no_or_id> "<reply text>" [--file reply.txt] [--status answered|in_progress]

This file only forwards to it, so older notes and ``tests/test_support.py`` keep working. The server sends no mail anymore:
the reply is stored for the app ('내 문의'), and for tickets that asked for mail the command prints a block to copy into
the support mailbox (then ``... support mailed <ticket_no>``).

Usage (from apps/api):
  .venv/Scripts/python.exe scripts/support_reply.py <ticket_no_or_id> "<reply text>" [--status answered|in_progress]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

API_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_ROOT / "src"))

from liplab_api.config import Settings  # noqa: E402
from liplab_api.tools.support import main as support_main  # noqa: E402
from liplab_api.tools.support import reply_ticket as _reply_ticket  # noqa: E402


async def reply_ticket(ticket_ref: str, body: str, status: str = "answered", settings: Settings | None = None) -> str:
    """Store a staff reply (no mail job is created). Returns the ticket number."""
    return await _reply_ticket(ticket_ref, body, status, settings)


def main() -> None:
    parser = argparse.ArgumentParser(description="DEPRECATED: python -m liplab_api.tools.support reply ...")
    parser.add_argument("ticket", help="Ticket number (e.g. LP-20261210-ABC123) or UUID")
    parser.add_argument("message", help="Reply text")
    parser.add_argument("--status", choices=("answered", "in_progress"), default="answered")
    args = parser.parse_args()
    print("(deprecated) use: python -m liplab_api.tools.support reply", file=sys.stderr)
    raise SystemExit(support_main(["reply", args.ticket, args.message, "--status", args.status]))


if __name__ == "__main__":
    main()
