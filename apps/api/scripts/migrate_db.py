"""Copy every table from one LIPLAB database to another (SQLite -> PostgreSQL, or back again to roll back).

    # 1. stop the API (or make it read-only) so nothing writes during the copy
    # 2. make the empty target at the same schema version
    LIPLAB_DATABASE_URL=postgresql+asyncpg://user:pw@127.0.0.1:5432/liplab alembic upgrade head
    # 3. copy
    python scripts/migrate_db.py --source sqlite:///var/dev.db --target postgresql://user:pw@127.0.0.1:5432/liplab
    # 4. point LIPLAB_DATABASE_URL at the target and start the API

Rolling back is the same command with source and target swapped (the old SQLite file is only ever opened read-only as a
source, so it is untouched by a forward migration).

* The target must be at the same alembic revision as the source and EMPTY (use ``--replace`` to clear it first).
* Rows are copied through the models' own column types, so UUIDs, UTC timestamps, JSON and sealed (encrypted) blobs
  arrive unchanged. Nothing is decrypted: the key ring table is copied as is, so the same KEKs keep working.
* After copying, every table's row count is compared; the exit code is 0 only if all match.
* Output shows table names and counts only, never row contents or passwords.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from sqlalchemy import MetaData, Table, create_engine, delete, func, inspect, select, text
from sqlalchemy.engine import Engine, make_url

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

BATCH = 1000


def sync_url(url: str) -> str:
    u = make_url(url)
    name = u.get_backend_name()
    if name == "sqlite":
        return u.set(drivername="sqlite").render_as_string(hide_password=False)
    if name == "postgresql":
        return u.set(drivername="postgresql+psycopg2").render_as_string(hide_password=False)
    raise SystemExit(f"unsupported database: {name}")


def shown(url: str) -> str:
    u = make_url(url)
    return f"{u.get_backend_name()}://{u.host or ''}/{u.database}"


def head_revision(engine: Engine) -> str | None:
    if "alembic_version" not in inspect(engine).get_table_names():
        return None
    with engine.connect() as c:
        return c.execute(text("SELECT version_num FROM alembic_version")).scalar()


def copy(source: Engine, target: Engine, *, replace: bool) -> tuple[dict[str, tuple[int, int]], list[str]]:
    from liplab_api.models import Base

    tables: list[Table] = list(Base.metadata.sorted_tables)
    problems: list[str] = []
    s_rev, t_rev = head_revision(source), head_revision(target)
    if s_rev is None or t_rev is None or s_rev != t_rev:
        problems.append(f"schema versions differ or are missing (source {s_rev}, target {t_rev}): run alembic upgrade head on both")
        return {}, problems
    # the source may have tables the models do not know (none today) and vice versa: stop rather than guess
    src_tables = set(inspect(source).get_table_names()) - {"alembic_version"}
    if src_tables != {t.name for t in tables}:
        problems.append("the source tables differ from the models: " + ", ".join(sorted(src_tables ^ {t.name for t in tables})))
        return {}, problems

    with target.begin() as tc:
        if replace:
            for t in reversed(tables):
                tc.execute(delete(t))
        else:
            filled = [t.name for t in tables if tc.execute(select(func.count()).select_from(t)).scalar_one()]
            if filled:
                problems.append("the target is not empty (" + ", ".join(filled[:6]) + "): use --replace to clear it first")
                return {}, problems
        with source.connect() as sc:
            for t in tables:
                result = sc.execution_options(stream_results=True).execute(select(t))
                while True:
                    rows = result.mappings().fetchmany(BATCH)
                    if not rows:
                        break
                    tc.execute(t.insert(), [dict(r) for r in rows])
    counts: dict[str, tuple[int, int]] = {}
    with source.connect() as sc, target.connect() as tc:
        for t in tables:
            counts[t.name] = (
                sc.execute(select(func.count()).select_from(t)).scalar_one(),
                tc.execute(select(func.count()).select_from(t)).scalar_one(),
            )
    problems += [f"row count differs in {name}: {a} -> {b}" for name, (a, b) in counts.items() if a != b]
    return counts, problems


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--source", required=True, help="database URL to read (opened for reading only)")
    p.add_argument("--target", required=True, help="database URL to fill (alembic head, empty)")
    p.add_argument("--replace", action="store_true", help="clear the target's tables first")
    p.add_argument("--dry-run", action="store_true", help="only check versions and count rows; write nothing")
    a = p.parse_args(argv)
    src_url, tgt_url = sync_url(a.source), sync_url(a.target)
    if src_url == tgt_url:
        print("source and target are the same database", file=sys.stderr)
        return 2
    src_kwargs: dict = {}
    if make_url(src_url).get_backend_name() == "sqlite":
        path = make_url(src_url).database
        src_url = f"sqlite:///file:{Path(path).resolve().as_posix()}?mode=ro&uri=true"
    source, target = create_engine(src_url, **src_kwargs), create_engine(tgt_url)
    print(f"copy {shown(a.source)} -> {shown(a.target)}")
    if a.dry_run:
        from liplab_api.models import Base

        s_rev, t_rev = head_revision(source), head_revision(target)
        print(f"revisions: source {s_rev}, target {t_rev}")
        with source.connect() as sc:
            for t in Base.metadata.sorted_tables:
                print(f"  {t.name}: {sc.execute(select(func.count()).select_from(t)).scalar_one()}")
        return 0 if s_rev and s_rev == t_rev else 2
    counts, problems = copy(source, target, replace=a.replace)
    for name, (n_src, n_tgt) in counts.items():
        print(f"  {name}: {n_src} -> {n_tgt}")
    if problems:
        print("FAILED:", "; ".join(problems), file=sys.stderr)
        return 3
    print(f"ok: {sum(n for n, _ in counts.values())} rows in {len(counts)} tables")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
