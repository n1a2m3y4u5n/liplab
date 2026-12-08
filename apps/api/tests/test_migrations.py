"""Alembic: upgrade from empty to head matches the models exactly; downgrade back to empty works."""
from __future__ import annotations

import asyncio
import sqlite3
from pathlib import Path

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy.ext.asyncio import create_async_engine

from liplab_api.config import API_ROOT
from liplab_api.db import include_object
from liplab_api.models import Base


def _cfg(url: str) -> Config:
    cfg = Config(str(API_ROOT / "alembic.ini"))
    cfg.set_main_option("sqlalchemy.url", url)
    cfg.attributes["configure_logger"] = False
    return cfg


def test_upgrade_matches_models_and_downgrades(tmp_path: Path) -> None:
    db = tmp_path / "mig.db"
    url = f"sqlite+aiosqlite:///{db.as_posix()}"
    command.upgrade(_cfg(url), "head")

    async def diff() -> list:
        engine = create_async_engine(url)
        async with engine.connect() as conn:
            result = await conn.run_sync(
                lambda c: compare_metadata(MigrationContext.configure(c, opts={"compare_type": True, "include_object": include_object}), Base.metadata)
            )
        await engine.dispose()
        return result

    assert asyncio.run(diff()) == []
    con = sqlite3.connect(db)
    indexes = {r[0]: r[1] for r in con.execute("SELECT name, sql FROM sqlite_master WHERE type = 'index'")}
    con.close()
    assert "WHERE status = 'active'" in (indexes["uq_training_sessions_active_learner"] or "")
    assert "DESC" in (indexes["ix_training_sessions_learner_started"] or "")

    command.downgrade(_cfg(url), "base")
    con = sqlite3.connect(db)
    tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    con.close()
    assert tables == {"alembic_version"}
