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


def test_0018_keeps_old_tickets_as_wants_email_and_allows_no_address(tmp_path: Path) -> None:
    """Tickets from before 0018 all carry an address, so they count as 'wants mail'; new ones may have none."""
    db = tmp_path / "m18.db"
    url = f"sqlite+aiosqlite:///{db.as_posix()}"
    command.upgrade(_cfg(url), "0017")
    con = sqlite3.connect(db)
    cols = "id, ticket_no, email_bidx, email_enc, category, title_enc, body_enc, status, retention_until, created_at, updated_at"
    con.execute(
        f"INSERT INTO support_tickets ({cols}) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        ("a" * 32, "LP-OLD-1", "b" * 64, "enc", "usage", "t", "b", "answered", "2030-01-01 00:00:00.000000", "2026-01-01 00:00:00.000000", "2026-01-01 00:00:00.000000"),
    )
    con.commit()
    con.close()

    command.upgrade(_cfg(url), "head")
    con = sqlite3.connect(db)
    assert con.execute("SELECT wants_email, mailed_at, email_enc FROM support_tickets").fetchall() == [(1, None, "enc")]
    con.execute(
        f"INSERT INTO support_tickets ({cols}) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        ("c" * 32, "LP-NEW-1", None, None, "usage", "t", "b", "closed", "2030-01-01 00:00:00.000000", "2026-01-01 00:00:00.000000", "2026-01-01 00:00:00.000000"),
    )
    con.commit()
    assert con.execute("SELECT wants_email FROM support_tickets WHERE ticket_no = 'LP-NEW-1'").fetchall() == [(0,)]  # server default
    con.close()
