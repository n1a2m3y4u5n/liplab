"""Re-wrap every live DEK under the active KEK (05 §6.4). Field ciphertexts are untouched.

1. Add LIPLAB_KEK_V2 (new random key) and set LIPLAB_KEK_ACTIVE=v2, keeping LIPLAB_KEK_V1.
2. Run:  .venv/Scripts/python scripts/rotate_kek.py
3. When it reports 0 left on v1, LIPLAB_KEK_V1 can be removed.
Prints counts only, never key material.
"""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "src"))


async def main() -> None:
    from sqlalchemy import func, select

    from liplab_api.config import Settings
    from liplab_api.db import make_engine, make_sessionmaker
    from liplab_api.security.audit import AuditWriter
    from liplab_api.security.crypto import StaticKeyProvider
    from liplab_api.security.keyring import KeyRingEntry, rotate_kek

    settings = Settings()
    settings.validate_runtime()
    engine = make_engine(settings.database_url)
    provider = StaticKeyProvider(settings.keks, settings.kek_active)
    sm = make_sessionmaker(engine)
    async with sm() as db:
        n = await rotate_kek(db, provider)
        await db.commit()
        left = (await db.execute(
            select(KeyRingEntry.kek_version, func.count()).where(KeyRingEntry.destroyed_at.is_(None)).group_by(KeyRingEntry.kek_version)
        )).all()
    await AuditWriter(sm, settings.ip_hmac_key_bytes).write(
        "security.kek_rotate", detail={"rewrapped": n, "active": settings.kek_active}  # §6.5: key rotation is audited
    )
    await engine.dispose()
    print(f"re-wrapped {n} key(s); live keys by KEK version: {dict(left)}")


if __name__ == "__main__":
    asyncio.run(main())
