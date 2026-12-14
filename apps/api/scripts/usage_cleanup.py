"""Delete usage_events rows whose stored values no longer pass the tightened closed-list rules (RED 2026-12-15, U2/U3).

A row is "dirty" when re-validating its stored props with the current catalog would reject the event (a now-forbidden
token such as a Korean sentence in ``tap.id``) OR would change a stored string (e.g. a phone number that the stronger
scrubber now masks). Dirty rows are deleted. Prints only counts — never any stored content.

Run on the server that holds the live database (MERGE, on desk), as the schema owner:

    PYTHONPATH=src .venv/Scripts/python scripts/usage_cleanup.py --url "<LIPLAB_DATABASE_URL>" [--apply]

Without --apply it is a dry run (counts only, deletes nothing). Safe to run repeatedly.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

from sqlalchemy import create_engine, text  # noqa: E402

from liplab_api.modules.usage.catalog import fit_props  # noqa: E402


def _sync_url(url: str) -> str:
    return url.replace("+asyncpg", "+psycopg2").replace("+aiosqlite", "")


def _is_dirty(name: str, props: dict) -> bool:
    """True if this stored event would now be rejected, or any stored string value would now be scrubbed/changed."""
    try:
        refit = fit_props(name, props)
    except Exception:
        return True
    for key, value in props.items():
        if isinstance(value, str) and value != "" and refit.get(key) != value:
            return True
    return False


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True, help="database URL (LIPLAB_DATABASE_URL); never printed")
    ap.add_argument("--apply", action="store_true", help="actually delete (default: dry run, counts only)")
    ap.add_argument("--batch", type=int, default=500)
    args = ap.parse_args()

    engine = create_engine(_sync_url(args.url))
    dirty_ids: list = []
    total = 0
    with engine.connect() as c:
        for rid, name, props in c.execute(text("SELECT id, name, props FROM usage_events")):
            total += 1
            if isinstance(props, str):
                try:
                    props = json.loads(props)
                except Exception:
                    dirty_ids.append(rid)
                    continue
            if not isinstance(props, dict):
                props = {}
            if _is_dirty(str(name), props):
                dirty_ids.append(rid)

    print(f"usage_events total: {total}")
    print(f"would delete (no longer pass the new rules): {len(dirty_ids)}")
    if not args.apply:
        print("dry run - nothing deleted. Re-run with --apply to delete.")
        engine.dispose()
        return 0

    deleted = 0
    with engine.begin() as c:
        for i in range(0, len(dirty_ids), args.batch):
            chunk = dirty_ids[i : i + args.batch]
            c.execute(text("DELETE FROM usage_events WHERE id IN :ids").bindparams(__import__("sqlalchemy").bindparam("ids", expanding=True)), {"ids": chunk})
            deleted += len(chunk)
    print(f"deleted: {deleted}")
    engine.dispose()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
