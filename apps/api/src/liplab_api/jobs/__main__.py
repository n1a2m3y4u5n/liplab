"""Run due background jobs once, then the retention pass: ``.venv/Scripts/python -m liplab_api.jobs [--no-prune]``
(from apps/api with src on the path). desk runs it hourly (task LIPLAB-maintenance, deploy/home/run-maintenance.ps1)."""
from __future__ import annotations

import asyncio
import sys

from ..config import Settings
from ..db import make_engine, make_sessionmaker
from ..security.audit import AuditWriter
from ..security.crypto import StaticKeyProvider
from .retention import prune_expired
from .runner import run_due_jobs


async def main() -> None:
    settings = Settings()
    settings.validate_runtime()
    engine = make_engine(settings.database_url)
    sm = make_sessionmaker(engine)
    provider = StaticKeyProvider(settings.keks, settings.kek_active)
    audit = AuditWriter(sm, settings.ip_hmac_key_bytes)
    results = await run_due_jobs(sm, provider, audit)
    print(f"ran {len(results)} job(s): " + ", ".join(sorted({o for _, o in results})))
    if "--no-prune" not in sys.argv[1:]:
        counts = await prune_expired(sm, provider, audit, settings)
        print("retention: " + ", ".join(f"{k} {v}" for k, v in counts.items()))
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
