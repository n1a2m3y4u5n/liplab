"""스토어 스크린샷용 로컬 API 실행기: apps/api/dev.py 와 같지만 포트를 고를 수 있다(기본 8801, 자동 재시작 없음).
개발 키(.env, gitignore)·SQLite(var/dev.db)만 쓴다. 운영 값은 건드리지 않는다.
  apps/api/.venv/Scripts/python apps/app/store/demo-api.py        (venv 가 없으면 아무 3.12 venv 의 python)
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

API = Path(__file__).resolve().parents[2] / "api"
sys.path.insert(0, str(API / "src"))
os.chdir(API)


def main() -> None:
    import uvicorn
    from alembic import command
    from alembic.config import Config

    from liplab_api.config import DEFAULT_ENV_FILE, Settings
    from liplab_api.devkeys import ensure_dev_env

    before = Settings()
    if before.env not in (None, "dev") or not before.database_url.startswith("sqlite"):
        sys.exit("개발용 SQLite 에서만 실행해요")
    ensure_dev_env(DEFAULT_ENV_FILE)
    settings = Settings()
    if settings.env != "dev":
        sys.exit("LIPLAB_ENV=dev 가 필요해요")
    (API / "var").mkdir(exist_ok=True)
    cfg = Config(str(API / "alembic.ini"))
    cfg.set_main_option("sqlalchemy.url", settings.database_url)
    command.upgrade(cfg, "head")
    uvicorn.run(
        "liplab_api.main:create_app", factory=True, host="127.0.0.1", port=int(os.environ.get("DEMO_API_PORT", "8801")),
        reload=False, limit_concurrency=200, proxy_headers=False, server_header=False, app_dir=str(API / "src"),
    )


if __name__ == "__main__":
    main()
