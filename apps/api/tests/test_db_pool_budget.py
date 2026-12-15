"""보안 점검 #22: API 연결 풀 합계가 PostgreSQL이 내줄 수 있는 연결보다 작아야 한다.

20+20=40 이 max_connections 40(쓸 수 있는 것 37)을 넘어, 몰리면 풀보다 DB가 먼저 바닥나 500이 났다(2026-12-14 측정).
풀이 먼저 마르면 503 SERVER_BUSY(앱이 다시 시도)로 끝나므로, 풀 합계 ≤ 30(이주·도구·백업 몫 7 남김)을 지킨다.
"""

import re
from pathlib import Path

from liplab_api.config import Settings
from liplab_api.db import make_engine

ROOT = Path(__file__).resolve().parents[3]
HOME = ROOT / "deploy" / "home"
POOL_BUDGET = 30
PG_RESERVED = 3  # superuser_reserved_connections 기본값


def _pg_max_connections() -> int:
    m = re.search(r"^max_connections\s*=\s*(\d+)", (HOME / "setup-postgres.ps1").read_text(encoding="utf-8"), re.M)
    assert m, "setup-postgres.ps1 에 max_connections 가 없음"
    return int(m.group(1))


def _home_env() -> dict[str, str]:
    out = {}
    for line in (HOME / "home.env").read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    return out


def test_default_pool_fits_postgres() -> None:
    s = Settings(_env_file=None)
    total = s.db_pool_size + s.db_max_overflow
    assert total <= POOL_BUDGET
    assert total < _pg_max_connections() - PG_RESERVED


def test_home_env_pool_fits_postgres() -> None:
    env = _home_env()
    total = int(env["LIPLAB_DB_POOL_SIZE"]) + int(env["LIPLAB_DB_MAX_OVERFLOW"])
    assert total <= POOL_BUDGET
    assert total < _pg_max_connections() - PG_RESERVED


def test_make_engine_default_matches_budget() -> None:
    eng = make_engine("postgresql+asyncpg://u:p@127.0.0.1:1/x")
    try:
        pool = eng.sync_engine.pool
        assert pool.size() + pool._max_overflow <= POOL_BUDGET  # noqa: SLF001
    finally:
        eng.sync_engine.dispose()
