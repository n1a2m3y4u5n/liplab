"""공지사항 운영 명령. 관리 화면은 아직 없고, 서버 컴퓨터에서 명령 한 줄로 올리고 내린다.

  python -m liplab_api.tools.notice add --title "베타 안내" --body-file beta.txt [--important] [--from 2026-12-20] [--until 2027-01-31] [--publish]
  python -m liplab_api.tools.notice list
  python -m liplab_api.tools.notice publish <id>      # 올리기(앱에 보임)
  python -m liplab_api.tools.notice unpublish <id>    # 내리기(지우지 않음)
  python -m liplab_api.tools.notice remove <id>
  python -m liplab_api.tools.notice import notices.json [--replace]   # [{title, body, important?, from?, until?, publish?}]

LIPLAB_DATABASE_URL 을 서버와 같게 둔다(desk: secrets\\api.env). add 는 --publish 가 없으면 '내려 둔' 상태로 만든다.
출력에는 제목과 날짜만(본문은 길어서 생략).
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import delete, select

from ..config import Settings
from ..db import make_engine, make_sessionmaker
from ..ids import utcnow, uuid7
from ..modules.notices.models import Notice

MAX_TITLE = 120
MAX_BODY = 4000


def parse_day(text: str | None) -> datetime | None:
    """'2026-12-20' (Seoul midnight) or a full ISO time. Empty means no limit."""
    if not text:
        return None
    t = datetime.fromisoformat(text)
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc).astimezone(timezone.utc)  # naive times are taken as UTC; give an offset for local ones
    return t.astimezone(timezone.utc)


def build(title: str, body: str, important: bool, start: str | None, end: str | None, publish: bool) -> Notice:
    title, body = title.strip(), body.strip()
    if not title or len(title) > MAX_TITLE:
        raise SystemExit(f"title must be 1-{MAX_TITLE} characters")
    if not body or len(body) > MAX_BODY:
        raise SystemExit(f"body must be 1-{MAX_BODY} characters")
    s, e = parse_day(start), parse_day(end)
    if s and e and e <= s:
        raise SystemExit("--until must be after --from")
    return Notice(id=uuid7(), title=title, body=body, important=important, published=publish, starts_at=s, ends_at=e)


def _line(n: Notice) -> str:
    live = "게시" if n.published else "내림"
    span = f"{n.starts_at:%Y-%m-%d}" if n.starts_at else "-"
    span += f" ~ {n.ends_at:%Y-%m-%d}" if n.ends_at else " ~"
    return f"{n.id}  [{live}{' · 중요' if n.important else ''}]  {span}  {n.title}"


async def run(args: argparse.Namespace) -> int:
    settings = Settings()
    engine = make_engine(settings.database_url, pool_size=2, max_overflow=0)
    maker = make_sessionmaker(engine)
    try:
        async with maker() as db:
            if args.cmd == "add":
                body = Path(args.body_file).read_text(encoding="utf-8") if args.body_file else args.body
                if not body:
                    raise SystemExit("give --body-file or --body")
                n = build(args.title, body, args.important, args.start, args.end, args.publish)
                db.add(n)
                await db.commit()
                print("added", _line(n))
            elif args.cmd == "list":
                for n in (await db.execute(select(Notice).order_by(Notice.created_at.desc()))).scalars():
                    print(_line(n))
            elif args.cmd in ("publish", "unpublish", "remove"):
                nid = uuid.UUID(args.id)
                n = await db.get(Notice, nid)
                if n is None:
                    print("no such notice", file=sys.stderr)
                    return 1
                if args.cmd == "remove":
                    await db.execute(delete(Notice).where(Notice.id == nid))
                else:
                    n.published = args.cmd == "publish"
                    n.updated_at = utcnow()
                await db.commit()
                print(args.cmd, "ok", n.title)
            elif args.cmd == "import":
                rows = json.loads(Path(args.file).read_text(encoding="utf-8"))
                if args.replace:
                    await db.execute(delete(Notice))
                for r in rows:
                    n = build(r["title"], r["body"], bool(r.get("important")), r.get("from"), r.get("until"), bool(r.get("publish")))
                    db.add(n)
                    print("added", _line(n))
                await db.commit()
    finally:
        await engine.dispose()
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="liplab_api.tools.notice")
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("add")
    a.add_argument("--title", required=True)
    a.add_argument("--body-file")
    a.add_argument("--body")
    a.add_argument("--important", action="store_true")
    a.add_argument("--from", dest="start")
    a.add_argument("--until", dest="end")
    a.add_argument("--publish", action="store_true")
    sub.add_parser("list")
    for name in ("publish", "unpublish", "remove"):
        sub.add_parser(name).add_argument("id")
    i = sub.add_parser("import")
    i.add_argument("file")
    i.add_argument("--replace", action="store_true")
    return asyncio.run(run(ap.parse_args(argv)))


if __name__ == "__main__":
    raise SystemExit(main())
