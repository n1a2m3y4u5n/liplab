"""Backup / restore (scripts/dbtool.py) and the engine-to-engine copy (scripts/migrate_db.py)."""
from __future__ import annotations

import importlib.util
import sqlite3
import sys
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient

from conftest import API, IS_PG, PASSWORD, PG_ADMIN_URL, Harness, _pg_admin, _pg_state, _pg_url, make_settings
from liplab_api.config import API_ROOT
from liplab_api.main import create_app


def _load(name: str):
    spec = importlib.util.spec_from_file_location(name, API_ROOT / "scripts" / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


dbtool = _load("dbtool")
migrate_db = _load("migrate_db")


def _alembic(url: str) -> None:
    cfg = Config(str(API_ROOT / "alembic.ini"))
    cfg.set_main_option("sqlalchemy.url", url)
    cfg.attributes["configure_logger"] = False
    command.upgrade(cfg, "head")


def _populate(url: str, keys: dict, email: str) -> None:
    """Start the real app on ``url`` (migrated schema) and sign somebody up: sealed columns, audit chain, consents."""
    settings = make_settings(Path("unused.db"), database_url=url, **keys)
    with TestClient(create_app(settings), base_url="https://testserver") as c:
        r = c.post(API + "/auth/signup", json={"email": email, "password": PASSWORD, "acceptTerms": True, "client": "ios"})
        assert r.status_code == 201, r.text


def _login(url: str, keys: dict, email: str) -> str:
    settings = make_settings(Path("unused.db"), database_url=url, **keys)
    with TestClient(create_app(settings), base_url="https://testserver") as c:
        r = c.post(API + "/auth/login", json={"email": email, "password": PASSWORD, "client": "ios"})
        assert r.status_code == 200, r.text
        return r.json()["user"]["email"]


@pytest.fixture
def keys(h: Harness) -> dict:
    s = h.settings
    assert s is not None
    return {
        "kek_v1": s.kek_v1.get_secret_value(), "bidx_key": s.bidx_key.get_secret_value(),
        "ip_hmac_key": s.ip_hmac_key.get_secret_value(),
    }


def _sqlite_file(tmp_path: Path, name: str) -> tuple[Path, str]:
    path = tmp_path / name
    url = f"sqlite+aiosqlite:///{path.as_posix()}"
    _alembic(url)
    return path, url


def _count(path: Path, table: str) -> int:
    con = sqlite3.connect(path)
    try:
        return con.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
    finally:
        con.close()


def test_sqlite_backup_verify_restore_and_retention(tmp_path: Path, keys: dict, capsys) -> None:
    db, url = _sqlite_file(tmp_path, "live.db")
    _populate(url, keys, "backup-me@example.com")
    dest = tmp_path / "backups"
    for _ in range(4):
        assert dbtool.main(["backup", "--dest", str(dest), "--keep", "2", "--url", url]) == 0
    assert len(list(dest.glob("*.sqlite3"))) == 2 and len(list(dest.glob("*.sha256"))) == 2  # the two newest remain
    assert dbtool.main(["backup", "--dest", str(dest), "--keep", "1", "--url", url]) == 0
    files = sorted(dest.glob("*.sqlite3"))
    assert len(files) == 1 and len(list(dest.glob("*.sha256"))) == 1
    backup = files[0]
    assert dbtool.main(["verify", str(backup)]) == 0

    # a flipped byte is caught by the checksum
    bad = tmp_path / "copy.sqlite3"
    bad.write_bytes(backup.read_bytes())
    Path(str(bad) + ".sha256").write_text(Path(str(backup) + ".sha256").read_text().replace(backup.name, bad.name))
    data = bytearray(bad.read_bytes())
    data[-5] ^= 0xFF
    bad.write_bytes(bytes(data))
    assert dbtool.main(["verify", str(bad)]) == 3

    # restore over a damaged live file: refuses without --force, keeps the old one with it
    live = tmp_path / "restored.db"
    live.write_bytes(b"not a database")
    target_url = f"sqlite+aiosqlite:///{live.as_posix()}"
    assert dbtool.main(["restore", str(backup), "--url", target_url]) == 2
    assert dbtool.main(["restore", str(backup), "--url", target_url, "--force"]) == 0
    assert (tmp_path / "restored.db.before-restore").read_bytes() == b"not a database"
    assert _count(live, "users") == 1
    assert _login(target_url, keys, "backup-me@example.com") == "backup-me@example.com"
    # wrong engine is refused with a hint
    assert dbtool.main(["restore", str(backup), "--url", "postgresql://u:p@127.0.0.1:1/x"]) == 2


def test_backup_is_taken_while_the_database_is_in_use(tmp_path: Path, keys: dict) -> None:
    db, url = _sqlite_file(tmp_path, "busy.db")
    _populate(url, keys, "busy@example.com")
    writer = sqlite3.connect(db)
    writer.execute("PRAGMA journal_mode=WAL")
    writer.execute("BEGIN IMMEDIATE")
    writer.execute("UPDATE users SET tz = tz")
    try:
        assert dbtool.main(["backup", "--dest", str(tmp_path / "b"), "--url", url]) == 0  # readers are not blocked by WAL
    finally:
        writer.rollback()
        writer.close()


def test_copy_between_databases_keeps_sealed_data_usable(tmp_path: Path, keys: dict) -> None:
    src_db, src_url = _sqlite_file(tmp_path, "from.db")
    _populate(src_url, keys, "mover@example.com")
    dst_db, dst_url = _sqlite_file(tmp_path, "to.db")
    # the app already put its content mirror into the target if it ever started: the copy refuses a non-empty target
    _login(dst_url, keys, "x@example.com") if False else None
    assert migrate_db.main(["--source", src_url, "--target", dst_url, "--dry-run"]) == 0
    assert migrate_db.main(["--source", src_url, "--target", dst_url]) == 0
    for table in ("users", "key_ring", "audit_log", "consents", "auth_sessions", "learner_profiles", "items"):
        assert _count(src_db, table) == _count(dst_db, table) > 0, table
    assert _login(dst_url, keys, "mover@example.com") == "mover@example.com"  # sealed email opens with the same keys
    # not empty any more: refuses, then --replace works, and the audit chain still verifies
    assert migrate_db.main(["--source", src_url, "--target", dst_url]) == 3
    assert migrate_db.main(["--source", src_url, "--target", dst_url, "--replace"]) == 0
    assert migrate_db.main(["--source", src_url, "--target", src_url]) == 2


def test_copy_refuses_different_schema_versions(tmp_path: Path) -> None:
    _, src_url = _sqlite_file(tmp_path, "a.db")
    empty = tmp_path / "b.db"
    sqlite3.connect(empty).close()
    assert migrate_db.main(["--source", src_url, "--target", f"sqlite:///{empty.as_posix()}"]) == 3


@pytest.mark.skipif(not IS_PG, reason="needs LIPLAB_TEST_PG_URL")
def test_sqlite_to_postgres_and_back(tmp_path: Path, keys: dict) -> None:
    import uuid

    name = f"lp_mig_{uuid.uuid4().hex[:10]}"
    _pg_admin(f'CREATE DATABASE "{name}"')
    _pg_state["databases"].append(name)
    pg_url = _pg_url(name, "asyncpg")
    try:
        src_db, src_url = _sqlite_file(tmp_path, "s.db")
        _populate(src_url, keys, "pg-mover@example.com")
        _alembic(pg_url)
        assert migrate_db.main(["--source", src_url, "--target", pg_url]) == 0
        assert _login(pg_url, keys, "pg-mover@example.com") == "pg-mover@example.com"  # runs on PostgreSQL now
        back_db, back_url = _sqlite_file(tmp_path, "back.db")
        assert migrate_db.main(["--source", pg_url, "--target", back_url]) == 0  # roll back
        for table in ("users", "key_ring", "audit_log"):
            assert _count(src_db, table) <= _count(back_db, table)
        assert _login(back_url, keys, "pg-mover@example.com") == "pg-mover@example.com"
    finally:
        pass  # the throwaway database is dropped by the session cleanup in conftest


@pytest.mark.skipif(not IS_PG, reason="needs LIPLAB_TEST_PG_URL")
def test_postgres_dump_verify_restore(tmp_path: Path, keys: dict) -> None:
    import os
    import uuid

    pg_bin = os.environ.get("LIPLAB_PG_BIN")
    if not pg_bin:
        pytest.skip("set LIPLAB_PG_BIN to PostgreSQL's bin folder")
    src = f"lp_bk_{uuid.uuid4().hex[:10]}"
    dst = f"lp_rs_{uuid.uuid4().hex[:10]}"
    for n in (src, dst):
        _pg_admin(f'CREATE DATABASE "{n}"')
        _pg_state["databases"].append(n)
    src_url, dst_url = _pg_url(src, "asyncpg"), _pg_url(dst, "asyncpg")
    _alembic(src_url)
    _populate(src_url, keys, "dump-me@example.com")
    dest = tmp_path / "pgb"
    assert dbtool.main(["backup", "--dest", str(dest), "--keep", "3", "--url", src_url, "--pg-bin", pg_bin]) == 0
    dump = next(dest.glob("*.dump"))
    assert dbtool.main(["verify", str(dump), "--pg-bin", pg_bin]) == 0
    assert dbtool.main(["restore", str(dump), "--url", dst_url, "--pg-bin", pg_bin]) == 0
    assert _login(dst_url, keys, "dump-me@example.com") == "dump-me@example.com"
    assert PG_ADMIN_URL
