"""Local dev server: creates dev keys if missing (never printed), migrates the SQLite DB, starts uvicorn on 127.0.0.1:8000.

Usage (from apps/api):  .venv/Scripts/python dev.py [--no-reload]
"""
from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "src"))


def main() -> None:
    import uvicorn
    from alembic import command
    from alembic.config import Config

    from liplab_api.config import DEFAULT_ENV_FILE, Settings
    from liplab_api.devkeys import ensure_dev_env

    # Only ever for an explicit local dev run (security review M2): refuse when the environment says otherwise or the
    # database is not the local SQLite file, before any key is made.
    before = Settings()
    if before.env not in (None, "dev"):
        sys.exit(f"dev.py is for development only (LIPLAB_ENV={before.env})")
    if not before.database_url.startswith("sqlite"):
        sys.exit("dev.py makes development keys and only runs against a local SQLite database")
    created = ensure_dev_env(DEFAULT_ENV_FILE)
    if created:
        print(f"개발용 키를 apps/api/.env에 만들었어요: {', '.join(created)} (값은 출력하지 않아요)")
    settings = Settings()
    if settings.env != "dev":
        sys.exit("dev.py needs LIPLAB_ENV=dev (in the environment or apps/api/.env)")
    (HERE / "var").mkdir(exist_ok=True)

    cfg = Config(str(HERE / "alembic.ini"))
    cfg.set_main_option("sqlalchemy.url", settings.database_url)
    command.upgrade(cfg, "head")

    reload = "--no-reload" not in sys.argv
    uvicorn.run(
        "liplab_api.main:create_app",
        factory=True,
        host="127.0.0.1",
        port=8000,
        reload=reload,
        reload_dirs=[str(HERE / "src")] if reload else None,
        limit_concurrency=200,  # 05 §6.3
        proxy_headers=False,
        server_header=False,
        app_dir=str(HERE / "src"),
    )


if __name__ == "__main__":
    main()
