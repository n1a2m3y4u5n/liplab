"""Database backup / restore / verify for SQLite and PostgreSQL (one tool, same commands).

    python scripts/dbtool.py backup  --dest D:/backups/liplab --keep 14
    python scripts/dbtool.py verify  D:/backups/liplab/liplab-20261214-030000.sqlite3
    python scripts/dbtool.py restore D:/backups/liplab/liplab-20261214-030000.dump --url postgresql://... --create

The database comes from ``--url`` or ``LIPLAB_DATABASE_URL`` (never printed: only the host and database name are shown).
SQLite uses the online backup API (safe while the API runs). PostgreSQL uses ``pg_dump -Fc`` / ``pg_restore`` found on
PATH or in ``--pg-bin``; the password goes through the environment, not the command line.

Files: ``<prefix>-YYYYmmdd-HHMMSS-micro.sqlite3`` or ``.dump`` plus ``.sha256``. ``--keep N`` deletes older ones of the same kind.
Exit code 0 only if the backup was written AND passed its check.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import sqlite3
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy.engine import make_url

SRC = Path(__file__).resolve().parents[1] / "src"
sys.path.insert(0, str(SRC))


def default_url() -> str:
    url = os.environ.get("LIPLAB_DATABASE_URL")
    if url:
        return url
    from liplab_api.config import Settings

    return Settings().database_url


def kind_of(url: str) -> str:
    backend = make_url(url).get_backend_name()
    if backend == "sqlite":
        return "sqlite"
    if backend == "postgresql":
        return "postgres"
    raise SystemExit(f"unsupported database: {backend}")


def describe(url: str) -> str:
    u = make_url(url)
    return f"{u.get_backend_name()}://{u.host or ''}{':' + str(u.port) if u.port else ''}/{u.database}"


def sqlite_path(url: str) -> Path:
    db = make_url(url).database
    if not db:
        raise SystemExit("the SQLite URL has no file")
    return Path(db)


def pg_tool(name: str, pg_bin: str | None) -> str:
    exe = name + (".exe" if os.name == "nt" else "")
    if pg_bin:
        cand = Path(pg_bin) / exe
        if cand.exists():
            return str(cand)
    found = shutil.which(name)
    if not found:
        raise SystemExit(f"{name} not found: put PostgreSQL's bin folder on PATH or pass --pg-bin")
    return found


def pg_env_and_args(url: str) -> tuple[dict[str, str], list[str]]:
    u = make_url(url)
    env = dict(os.environ)
    if u.password:
        env["PGPASSWORD"] = u.password
    args = ["-h", u.host or "127.0.0.1", "-p", str(u.port or 5432)]
    if u.username:
        args += ["-U", u.username]
    return env, args


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def write_checksum(path: Path) -> None:
    Path(str(path) + ".sha256").write_text(f"{sha256_of(path)}  {path.name}\n", encoding="ascii")


def check_checksum(path: Path) -> bool:
    sidecar = Path(str(path) + ".sha256")
    if not sidecar.exists():
        print(f"note: no checksum file next to {path.name}")
        return True
    return sidecar.read_text(encoding="ascii").split()[0] == sha256_of(path)


def verify_sqlite(path: Path) -> list[str]:
    con = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
    try:
        result = [r[0] for r in con.execute("PRAGMA integrity_check")]
        tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    finally:
        con.close()
    problems = [] if result == ["ok"] else result[:5]
    for needed in ("users", "alembic_version"):
        if needed not in tables:
            problems.append(f"table {needed} is missing")
    return problems


def verify_dump(path: Path, pg_bin: str | None) -> list[str]:
    r = subprocess.run([pg_tool("pg_restore", pg_bin), "--list", str(path)], capture_output=True, text=True)
    if r.returncode != 0:
        return [r.stderr.strip()[:300] or "pg_restore --list failed"]
    return [] if "TABLE DATA" in r.stdout and " users " in r.stdout else ["the dump has no users table data entry"]


def prune(dest: Path, prefix: str, suffix: str, keep: int) -> list[str]:
    files = sorted(dest.glob(f"{prefix}-*{suffix}"), reverse=True)
    removed = []
    for old in files[keep:]:
        old.unlink()
        Path(str(old) + ".sha256").unlink(missing_ok=True)
        removed.append(old.name)
    return removed


def cmd_backup(a: argparse.Namespace) -> int:
    url = a.url or default_url()
    dest = Path(a.dest)
    dest.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S-%f")  # microseconds: unique and sorts oldest-first
    kind = kind_of(url)
    suffix = ".sqlite3" if kind == "sqlite" else ".dump"
    out = dest / f"{a.prefix}-{stamp}{suffix}"
    print(f"backup of {describe(url)} -> {out}")
    if kind == "sqlite":
        src = sqlite3.connect(f"file:{sqlite_path(url).as_posix()}?mode=ro", uri=True)
        dst = sqlite3.connect(out)
        try:
            src.backup(dst)  # consistent copy even while the API writes (WAL)
        finally:
            dst.close()
            src.close()
        problems = verify_sqlite(out)
    else:
        env, args = pg_env_and_args(url)
        cmd = [pg_tool("pg_dump", a.pg_bin), *args, "-Fc", "--no-owner", "--no-acl", "-f", str(out), make_url(url).database]
        r = subprocess.run(cmd, env=env, capture_output=True, text=True)
        if r.returncode != 0:
            out.unlink(missing_ok=True)
            print("pg_dump failed:", r.stderr.strip()[:500], file=sys.stderr)
            return 2
        problems = verify_dump(out, a.pg_bin)
    if problems:
        print("BACKUP CHECK FAILED:", "; ".join(problems), file=sys.stderr)
        return 3
    write_checksum(out)
    removed = prune(dest, a.prefix, suffix, a.keep)
    print(f"ok: {out.stat().st_size} bytes, kept {min(a.keep, len(list(dest.glob(f'{a.prefix}-*{suffix}'))))} file(s)"
          + (f", removed {len(removed)} old" if removed else ""))
    return 0


def cmd_verify(a: argparse.Namespace) -> int:
    path = Path(a.file)
    if not path.exists():
        print("no such file", file=sys.stderr)
        return 2
    if not check_checksum(path):
        print("CHECKSUM MISMATCH: the file changed after it was written", file=sys.stderr)
        return 3
    problems = verify_sqlite(path) if path.suffix == ".sqlite3" else verify_dump(path, a.pg_bin)
    if problems:
        print("FAILED:", "; ".join(problems), file=sys.stderr)
        return 3
    print("ok")
    return 0


def cmd_restore(a: argparse.Namespace) -> int:
    path = Path(a.file)
    url = a.url or default_url()
    kind = kind_of(url)
    if not path.exists():
        print("no such file", file=sys.stderr)
        return 2
    if (kind == "sqlite") != (path.suffix == ".sqlite3"):
        print(f"a {path.suffix} backup cannot be restored into {kind}: use scripts/migrate_db.py to change engines", file=sys.stderr)
        return 2
    if not check_checksum(path):
        print("CHECKSUM MISMATCH: refusing to restore", file=sys.stderr)
        return 3
    print(f"restore {path.name} -> {describe(url)}")
    if kind == "sqlite":
        target = sqlite_path(url)
        problems = verify_sqlite(path)
        if problems:
            print("the backup is damaged:", "; ".join(problems), file=sys.stderr)
            return 3
        if target.exists():
            if not a.force:
                print(f"{target} exists: pass --force (the current file is kept as .before-restore)", file=sys.stderr)
                return 2
            keep = target.with_name(target.name + ".before-restore")
            shutil.copy2(target, keep)
            print(f"current database saved as {keep.name}")
        for ext in ("-wal", "-shm"):
            Path(str(target) + ext).unlink(missing_ok=True)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, target)
        print("ok (start the API again)")
        return 0
    env, args = pg_env_and_args(url)
    dbname = make_url(url).database
    if a.create:
        r = subprocess.run([pg_tool("createdb", a.pg_bin), *args, dbname], env=env, capture_output=True, text=True)
        if r.returncode != 0 and "already exists" not in r.stderr:
            print(r.stderr.strip()[:500], file=sys.stderr)
            return 2
    cmd = [pg_tool("pg_restore", a.pg_bin), *args, "-d", dbname, "--no-owner", "--no-acl", "--exit-on-error"]
    if a.clean:
        cmd += ["--clean", "--if-exists"]
    r = subprocess.run([*cmd, str(path)], env=env, capture_output=True, text=True)
    if r.returncode != 0:
        print("pg_restore failed:", r.stderr.strip()[:800], file=sys.stderr)
        return 2
    print("ok (start the API again)")
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("backup")
    b.add_argument("--dest", required=True)
    b.add_argument("--keep", type=int, default=14, help="how many backups to keep (default 14)")
    b.add_argument("--prefix", default="liplab")
    b.add_argument("--url")
    b.add_argument("--pg-bin")
    b.set_defaults(fn=cmd_backup)
    v = sub.add_parser("verify")
    v.add_argument("file")
    v.add_argument("--pg-bin")
    v.set_defaults(fn=cmd_verify)
    r = sub.add_parser("restore")
    r.add_argument("file")
    r.add_argument("--url")
    r.add_argument("--pg-bin")
    r.add_argument("--force", action="store_true", help="SQLite: overwrite an existing file (a copy is kept)")
    r.add_argument("--create", action="store_true", help="PostgreSQL: create the database first")
    r.add_argument("--clean", action="store_true", help="PostgreSQL: drop existing objects first")
    r.set_defaults(fn=cmd_restore)
    a = p.parse_args(argv)
    return a.fn(a)


if __name__ == "__main__":
    raise SystemExit(main())
