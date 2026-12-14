"""Test harness: a fresh app + database per test, explicit throwaway keys (never the dev .env).

Default backend is a SQLite file. Set ``LIPLAB_TEST_PG_URL`` (an admin URL such as
``postgresql+asyncpg://user:pw@127.0.0.1:55432/postgres``) to run the same tests on PostgreSQL: one throwaway database
per test, cloned from a template that holds the schema."""
from __future__ import annotations

import json
import os
import sqlite3
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, make_url

from liplab_api.config import DEFAULT_RATE_RULES, RateRule, Settings, encode_key
from liplab_api.main import create_app
from liplab_api.models import Base

PG_ADMIN_URL = os.environ.get("LIPLAB_TEST_PG_URL") or None
IS_PG = PG_ADMIN_URL is not None
_pg_state: dict[str, Any] = {"template": None, "databases": [], "current": None}


def _pg_url(database: str, driver: str) -> str:
    return make_url(PG_ADMIN_URL).set(drivername=f"postgresql+{driver}", database=database).render_as_string(hide_password=False)


def _pg_admin(sql: str) -> None:
    engine = create_engine(_pg_url(make_url(PG_ADMIN_URL).database or "postgres", "psycopg2"), isolation_level="AUTOCOMMIT")
    with engine.connect() as c:
        c.exec_driver_sql(sql)
    engine.dispose()


def pg_template() -> str:
    """Name of the database that holds the empty schema (made once per test run)."""
    if _pg_state["template"] is None:
        name = f"lp_tpl_{os.getpid()}"
        _pg_admin(f'DROP DATABASE IF EXISTS "{name}"')
        _pg_admin(f'CREATE DATABASE "{name}"')
        engine = create_engine(_pg_url(name, "psycopg2"))
        Base.metadata.create_all(engine)
        engine.dispose()
        _pg_state["template"] = name
    return _pg_state["template"]


def pg_new_database() -> str:
    """A fresh database cloned from the template; returns its asyncpg URL."""
    name = f"lp_t_{uuid.uuid4().hex[:12]}"
    _pg_admin(f'CREATE DATABASE "{name}" TEMPLATE "{pg_template()}"')
    _pg_state["databases"].append(name)
    return _pg_url(name, "asyncpg")


@pytest.fixture(scope="session", autouse=True)
def _pg_cleanup() -> Iterator[None]:
    yield
    if IS_PG:
        for name in [*_pg_state["databases"], *([_pg_state["template"]] if _pg_state["template"] else [])]:
            try:
                _pg_admin(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
            except Exception:  # noqa: BLE001 - best effort
                pass


def _pg_param(v: Any) -> Any:
    """SQLite tests pass UUIDs as 32-hex strings; PostgreSQL wants the dashed form."""
    if isinstance(v, str) and len(v) == 32:
        try:
            return str(uuid.UUID(v))
        except ValueError:
            return v
    return v


def _pg_query(query: str) -> str:
    """SQLite-style ``?`` placeholders and literal ``%`` (LIKE) to psycopg2 style."""
    return query.replace("%", "%%").replace("?", "%s")


def _pg_cell(v: Any) -> Any:
    """Make a PostgreSQL value look like what the SQLite driver returns (UUID as 32 hex, timestamps as text)."""
    if isinstance(v, uuid.UUID):
        return v.hex
    if isinstance(v, memoryview):
        return bytes(v)
    if isinstance(v, (dict, list)):  # JSONB comes back parsed; SQLite hands out the text
        return json.dumps(v, ensure_ascii=False)
    if isinstance(v, datetime):
        return v.astimezone(UTC).strftime("%Y-%m-%d %H:%M:%S.%f")
    return v


API = "/api/v1"
ORIGIN = "http://127.0.0.1:5173"
PASSWORD = "quiet-river-42-lamp"


def new_key() -> str:
    return encode_key(os.urandom(32))


def make_settings(db_path: Path, **over: Any) -> Settings:
    values: dict[str, Any] = {
        "_env_file": None,
        "env": "test",
        "database_url": _pg_state["current"] if IS_PG else f"sqlite+aiosqlite:///{db_path.as_posix()}",
        "kek_active": "v1",
        "kek_v1": new_key(),
        "bidx_key": new_key(),
        "ip_hmac_key": new_key(),
        "argon2_time_cost": 1,
        "argon2_memory_kib": 8192,
        # Many sign-ups/logins from one test IP; tests/test_ratelimit.py checks the real rules.
        "rate_limits": {**DEFAULT_RATE_RULES, "auth.signup": RateRule(burst=1000, per_sec=100), "auth.login": RateRule(burst=1000, per_sec=100)},
    }
    rules = over.pop("rules", None)
    if rules:
        values["rate_limits"] = {**values["rate_limits"], **{k: RateRule(burst=b, per_sec=r) for k, (b, r) in rules.items()}}
    values.update(over)
    return Settings(**values)


def create_schema(db_path: Path) -> None:
    if IS_PG:
        return  # the database was cloned from the template
    engine = create_engine(f"sqlite:///{db_path.as_posix()}")
    Base.metadata.create_all(engine)
    with engine.connect() as c:  # WAL from the start, as a migrated dev/prod file is: engines opening it at once
        c.exec_driver_sql("PRAGMA journal_mode=WAL")  # then never race to switch the journal mode
    engine.dispose()


class Harness:
    """Owns the running TestClient(s); ``start`` can restart on the same DB with different settings."""

    def __init__(self, tmp_path: Path) -> None:
        self.tmp_path = tmp_path
        self.db_path = tmp_path / "test.db"
        self.clients: list[TestClient] = []
        self.settings: Settings | None = None
        self._pg_sync: Any = None
        self.database_url = ""
        if IS_PG:
            self.database_url = pg_new_database()
            _pg_state["current"] = self.database_url

    def start(self, settings: Settings | None = None, **over: Any) -> TestClient:
        self.stop()
        self.settings = settings or make_settings(self.db_path, **over)
        create_schema(self.db_path)
        client = TestClient(create_app(self.settings), base_url="https://testserver")
        client.__enter__()
        self.clients.append(client)
        return client

    def stop(self) -> None:
        while self.clients:
            self.clients.pop().__exit__(None, None, None)
        if self._pg_sync is not None:
            self._pg_sync.dispose()
            self._pg_sync = None

    @property
    def client(self) -> TestClient:
        return self.clients[-1]

    def call(self, fn: Any, *args: Any) -> Any:
        """Run an async function on the app's event loop."""
        return self.client.portal.call(fn, *args)

    def _pg(self) -> Any:
        if self._pg_sync is None:
            self._pg_sync = create_engine(self.database_url.replace("+asyncpg", "+psycopg2"))
        return self._pg_sync

    def sql(self, query: str, params: tuple = ()) -> list[tuple]:
        if IS_PG:
            with self._pg().connect() as c:
                rows = c.exec_driver_sql(_pg_query(query), tuple(_pg_param(p) for p in params)).fetchall()
            return [tuple(_pg_cell(v) for v in row) for row in rows]
        con = sqlite3.connect(self.db_path)
        try:
            return con.execute(query, params).fetchall()
        finally:
            con.close()

    def exec(self, query: str, params: tuple = ()) -> int:
        if IS_PG:
            with self._pg().begin() as c:
                return c.exec_driver_sql(_pg_query(query), tuple(_pg_param(p) for p in params)).rowcount
        con = sqlite3.connect(self.db_path)
        try:
            n = con.execute(query, params).rowcount
            con.commit()
            return n
        finally:
            con.close()

    def settle(self) -> None:
        """Wait for work the app finishes after answering (deletion requests are processed in the background)."""
        from liplab_api.modules.privacy.web_delete import drain_background

        self.client.portal.call(drain_background, self.client.app.state)

    def raw_bytes(self) -> bytes:
        """Everything stored (for "this secret is nowhere in the database" checks)."""
        data = b""
        if IS_PG:
            with self._pg().connect() as c:
                tables = [r[0] for r in c.exec_driver_sql("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")]
                for t in tables:
                    for row in c.exec_driver_sql(f'SELECT * FROM "{t}"').fetchall():
                        for v in row:
                            v = _pg_cell(v)
                            if isinstance(v, bytes):
                                data += v
                            elif isinstance(v, (dict, list)):
                                data += json.dumps(v, ensure_ascii=False).encode()
                            elif v is not None:
                                data += str(v).encode()
            return data
        for suffix in ("", "-wal", "-shm"):
            p = Path(str(self.db_path) + suffix)
            if p.exists():
                data += p.read_bytes()
        return data


class User:
    """One account with its own cookie jar on a shared TestClient (web) or a Bearer token (native)."""

    def __init__(self, h: Harness, email: str | None = None, client_kind: str = "web") -> None:
        self.h = h
        self.email = email or f"user-{uuid.uuid4().hex[:10]}@example.com"
        self.kind = client_kind
        self.jar = httpx.Cookies()
        self.csrf: str | None = None
        self.token: str | None = None
        self.user_id: str | None = None

    # -- transport ---------------------------------------------------------------------------------------------------
    def request(self, method: str, path: str, *, csrf: bool = True, origin: str | None = ORIGIN, **kw: Any) -> httpx.Response:
        c = self.h.client
        headers = dict(kw.pop("headers", {}) or {})
        if self.token:
            headers.setdefault("Authorization", f"Bearer {self.token}")
        else:
            if origin is not None:
                headers.setdefault("Origin", origin)
            if csrf and self.csrf and method not in ("GET", "HEAD"):
                headers.setdefault("X-CSRF-Token", self.csrf)
        c.cookies = self.jar
        r = c.request(method, API + path, headers=headers, **kw)
        self.jar = httpx.Cookies(c.cookies)
        c.cookies = httpx.Cookies()
        return r

    def get(self, path: str, **kw: Any) -> httpx.Response:
        return self.request("GET", path, **kw)

    def post(self, path: str, json: Any = None, **kw: Any) -> httpx.Response:
        return self.request("POST", path, json=json, **kw)

    def put(self, path: str, json: Any = None, **kw: Any) -> httpx.Response:
        return self.request("PUT", path, json=json, **kw)

    def patch(self, path: str, json: Any = None, **kw: Any) -> httpx.Response:
        return self.request("PATCH", path, json=json, **kw)

    def delete(self, path: str, json: Any = None, **kw: Any) -> httpx.Response:
        return self.request("DELETE", path, json=json, **kw)

    # -- auth --------------------------------------------------------------------------------------------------------
    def _take(self, r: httpx.Response) -> httpx.Response:
        if r.status_code in (200, 201):
            body = r.json()
            self.user_id = body["user"]["id"]
            if body.get("token"):
                self.token = body["token"]
            self.csrf = body.get("csrfToken")
        return r

    def signup(self, password: str = PASSWORD, **extra: Any) -> httpx.Response:
        body = {"email": self.email, "password": password, "acceptTerms": True, "client": self.kind, **extra}
        self.token = None
        return self._take(self.request("POST", "/auth/signup", json=body))

    def login(self, password: str = PASSWORD) -> httpx.Response:
        self.token = None
        return self._take(self.request("POST", "/auth/login", json={"email": self.email, "password": password, "client": self.kind}))

    def learner_id(self) -> str:
        r = self.get("/learners")
        assert r.status_code == 200, r.text
        return r.json()[0]["id"]

    def grant(self, kind: str, learner_id: str | None = None, granted: bool = True) -> httpx.Response:
        body: dict[str, Any] = {"kind": kind, "version": "2026-12", "granted": granted}
        if learner_id:
            body["learnerId"] = learner_id
        r = self.post("/consents", body)
        assert r.status_code == 201, r.text
        return r


@pytest.fixture
def h(tmp_path: Path) -> Iterator[Harness]:
    harness = Harness(tmp_path)
    harness.start()
    yield harness
    harness.stop()


@pytest.fixture
def harness_factory(tmp_path: Path) -> Iterator[Harness]:
    """Harness that the test starts itself (custom settings)."""
    harness = Harness(tmp_path)
    yield harness
    harness.stop()


@pytest.fixture
def user(h: Harness) -> User:
    u = User(h)
    r = u.signup()
    assert r.status_code == 201, r.text
    return u
