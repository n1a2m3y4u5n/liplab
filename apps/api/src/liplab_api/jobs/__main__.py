"""Run due background jobs once: ``.venv/Scripts/python -m liplab_api.jobs`` (from apps/api with src on the path)."""
from __future__ import annotations

import asyncio

from ..config import Settings
from ..db import make_engine, make_sessionmaker
from ..security.audit import AuditWriter
from ..security.crypto import StaticKeyProvider
from .runner import run_due_jobs


async def main() -> None:
    settings = Settings()
    settings.validate_runtime()
    engine = make_engine(settings.database_url)
    sm = make_sessionmaker(engine)
    provider = StaticKeyProvider(settings.keks, settings.kek_active)
    results = await run_due_jobs(sm, provider, AuditWriter(sm, settings.ip_hmac_key_bytes))
    await engine.dispose()
    print(f"ran {len(results)} job(s)")


if __name__ == "__main__":
    asyncio.run(main())
