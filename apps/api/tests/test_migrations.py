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


def test_postgres_upgrade_matches_models_and_downgrades() -> None:
    """The same migrations on PostgreSQL (only with LIPLAB_TEST_PG_URL)."""
    import uuid

    import pytest
    from sqlalchemy import create_engine, inspect

    from conftest import IS_PG, _pg_admin, _pg_state, _pg_url

    if not IS_PG:
        pytest.skip("needs LIPLAB_TEST_PG_URL")
    name = f"lp_alembic_{uuid.uuid4().hex[:10]}"
    _pg_admin(f'CREATE DATABASE "{name}"')
    _pg_state["databases"].append(name)
    url = _pg_url(name, "asyncpg")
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
    sync = create_engine(_pg_url(name, "psycopg2"))
    with sync.connect() as c:
        defs = {r[0]: r[1] for r in c.exec_driver_sql("SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'")}
    assert "WHERE" in defs["uq_training_sessions_active_learner"] and "active" in defs["uq_training_sessions_active_learner"]
    assert "DESC" in defs["ix_training_sessions_learner_started"]
    command.downgrade(_cfg(url), "base")
    assert set(inspect(sync).get_table_names()) == {"alembic_version"}
    sync.dispose()
