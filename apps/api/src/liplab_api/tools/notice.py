"""공지사항 운영 명령. 관리 화면은 아직 없고, 서버 컴퓨터에서 명령 한 줄로 올리고 내린다.

  python -m liplab_api.tools.notice add --title "베타 안내" --body-file beta.txt [--important] [--from 2026-12-20] [--until 2027-01-31] [--publish]
        [--image 사진.jpg --alt "사진 설명"]...      # 사진은 여러 장(--image 마다 --alt 하나, 같은 순서)
  python -m liplab_api.tools.notice list
  python -m liplab_api.tools.notice publish <id>      # 올리기(앱에 보임)
  python -m liplab_api.tools.notice unpublish <id>    # 내리기(지우지 않음)
  python -m liplab_api.tools.notice remove <id>
  python -m liplab_api.tools.notice import notices.json [--replace]   # [{title, body, important?, from?, until?, publish?, images?: [{file, alt}]}]

LIPLAB_DATABASE_URL 을 서버와 같게 둔다(desk: secrets\\api.env). add 는 --publish 가 없으면 '내려 둔' 상태로 만든다.
출력에는 제목과 날짜만(본문은 길어서 생략).

사진: jpg·png·webp, 한 장 2MB 이하, 공지 하나에 6장까지, 대체 글(--alt) 필수. 파일 내용(머리 바이트)으로 형식을 확인하고
이름은 무작위(32자리 16진수)로 바꿔 공지 사진 폴더(LIPLAB_NOTICE_IMAGES_DIR, desk: C:\\liplab-server\\notice-img)에 복사한다.
앱은 같은 출처 주소 /notice-img/<이름> 으로 받는다(serve.py). remove 는 그 공지의 사진 파일도 지운다.
번호(공지 #3)는 1부터, 지금 있는 가장 큰 번호 다음으로 붙는다(--replace 로 갈아 끼워도 이어서).
"""
from __future__ import annotations

import argparse
import asyncio
import json
import secrets
import struct
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import delete, func, select

from ..config import Settings, resolve_api_path
from ..db import make_engine, make_sessionmaker
from ..ids import utcnow, uuid7
from ..modules.notices.models import Notice

MAX_TITLE = 120
MAX_BODY = 4000
MAX_IMAGES = 6
MAX_IMAGE_BYTES = 2 * 1024 * 1024
MAX_ALT = 200
JPEG_SOF = {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}


def sniff(data: bytes) -> tuple[str, int | None, int | None]:
    """(확장자, 폭, 높이) from the file's own bytes. jpg/png/webp only; anything else is refused."""
    if data[:8] == b"\x89PNG\r\n\x1a\n" and data[12:16] == b"IHDR":
        w, h = struct.unpack(">II", data[16:24])
        return "png", w, h
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        kind = data[12:16]
        if kind == b"VP8 " and len(data) >= 30:
            w, h = struct.unpack("<HH", data[26:30])
            return "webp", w & 0x3FFF, h & 0x3FFF
        if kind == b"VP8L" and len(data) >= 25:
            b = int.from_bytes(data[21:25], "little")
            return "webp", (b & 0x3FFF) + 1, ((b >> 14) & 0x3FFF) + 1
        if kind == b"VP8X" and len(data) >= 30:
            return "webp", int.from_bytes(data[24:27], "little") + 1, int.from_bytes(data[27:30], "little") + 1
        return "webp", None, None
    if data[:3] == b"\xff\xd8\xff":
        i = 2
        while i + 9 < len(data):
            if data[i] != 0xFF:
                i += 1
                continue
            marker = data[i + 1]
            if marker in (0xD8, 0x01, 0xFF) or 0xD0 <= marker <= 0xD7:
                i += 1 if marker == 0xFF else 2
                continue
            if marker in JPEG_SOF:
                h, w = struct.unpack(">HH", data[i + 5:i + 9])
                return "jpg", w, h
            i += 2 + struct.unpack(">H", data[i + 2:i + 4])[0]
        return "jpg", None, None
    raise SystemExit("photo must be jpg, png or webp")


def image_dir() -> Path:
    return resolve_api_path(Settings().notice_images_dir)


def check_images(pairs: list[tuple[str, str]]) -> None:
    """Refuse before anything is copied or saved."""
    if len(pairs) > MAX_IMAGES:
        raise SystemExit(f"at most {MAX_IMAGES} photos per notice")
    for path, alt in pairs:
        alt = (alt or "").strip()
        if not alt or len(alt) > MAX_ALT:
            raise SystemExit(f"every photo needs --alt (1-{MAX_ALT} characters)")
        p = Path(path)
        if not p.is_file():
            raise SystemExit(f"no such photo: {path}")
        if not 0 < p.stat().st_size <= MAX_IMAGE_BYTES:
            raise SystemExit(f"photo must be at most {MAX_IMAGE_BYTES // (1024 * 1024)}MB: {path}")
        sniff(p.read_bytes())


def store_image(path: str, alt: str, folder: Path) -> dict:
    """Copy one checked photo into the notice photo folder under a random name. Returns {src, alt, w?, h?}."""
    data = Path(path).read_bytes()
    ext, w, h = sniff(data)
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{secrets.token_hex(16)}.{ext}"
    (folder / name).write_bytes(data)
    out: dict = {"src": f"/notice-img/{name}", "alt": alt.strip()}
    if w and h:
        out |= {"w": int(w), "h": int(h)}
    return out


def drop_images(images: list | None, folder: Path) -> None:
    for i in images or []:
        name = str(i.get("src", "")).rsplit("/", 1)[-1] if isinstance(i, dict) else ""
        if name and ".." not in name:
            (folder / name).unlink(missing_ok=True)


def parse_day(text: str | None) -> datetime | None:
    """'2026-12-20' (Seoul midnight) or a full ISO time. Empty means no limit."""
    if not text:
        return None
    t = datetime.fromisoformat(text)
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc).astimezone(timezone.utc)  # naive times are taken as UTC; give an offset for local ones
    return t.astimezone(timezone.utc)


def build(title: str, body: str, important: bool, start: str | None, end: str | None, publish: bool, seq: int = 0,
          images: list[dict] | None = None) -> Notice:
    title, body = title.strip(), body.strip()
    if not title or len(title) > MAX_TITLE:
        raise SystemExit(f"title must be 1-{MAX_TITLE} characters")
    if not body or len(body) > MAX_BODY:
        raise SystemExit(f"body must be 1-{MAX_BODY} characters")
    s, e = parse_day(start), parse_day(end)
    if s and e and e <= s:
        raise SystemExit("--until must be after --from")
    return Notice(id=uuid7(), seq=seq, title=title, body=body, important=important, published=publish, starts_at=s, ends_at=e,
                  images=images or None)


def _line(n: Notice) -> str:
    live = "게시" if n.published else "내림"
    span = f"{n.starts_at:%Y-%m-%d}" if n.starts_at else "-"
    span += f" ~ {n.ends_at:%Y-%m-%d}" if n.ends_at else " ~"
    pics = f"  사진 {len(n.images)}장" if n.images else ""
    return f"{n.id}  #{n.seq}  [{live}{' · 중요' if n.important else ''}]  {span}  {n.title}{pics}"


async def next_seq(db) -> int:  # noqa: ANN001
    return int((await db.execute(select(func.max(Notice.seq)))).scalar() or 0) + 1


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
                paths, alts = args.image or [], args.alt or []
                if len(paths) != len(alts):
                    raise SystemExit("give one --alt for every --image (same order)")
                pairs = list(zip(paths, alts, strict=True))
                build(args.title, body, args.important, args.start, args.end, args.publish)  # check the text first
                check_images(pairs)
                folder = image_dir()
                images = [store_image(p, a, folder) for p, a in pairs]
                n = build(args.title, body, args.important, args.start, args.end, args.publish, await next_seq(db), images)
                db.add(n)
                try:
                    await db.commit()
                except Exception:
                    drop_images(images, folder)
                    raise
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
                    pics = n.images
                    await db.execute(delete(Notice).where(Notice.id == nid))
                    await db.commit()
                    drop_images(pics, image_dir())
                    print(args.cmd, "ok", n.title)
                    return 0
                else:
                    n.published = args.cmd == "publish"
                    n.updated_at = utcnow()
                await db.commit()
                print(args.cmd, "ok", n.title)
            elif args.cmd == "import":
                src = Path(args.file)
                rows = json.loads(src.read_text(encoding="utf-8"))
                pairs_of = [[(str(src.parent / i["file"]), i.get("alt", "")) for i in r.get("images") or []] for r in rows]
                for r, pairs in zip(rows, pairs_of, strict=True):  # check everything before touching the database or folder
                    build(r["title"], r["body"], bool(r.get("important")), r.get("from"), r.get("until"), bool(r.get("publish")))
                    check_images(pairs)
                folder = image_dir()
                seq = await next_seq(db)  # numbers are never reused, even after --replace
                gone: list = []
                if args.replace:
                    gone = [i for o in (await db.execute(select(Notice))).scalars() for i in (o.images or [])]
                    await db.execute(delete(Notice))
                made: list[dict] = []
                for k, (r, pairs) in enumerate(zip(rows, pairs_of, strict=True)):
                    images = [store_image(p, a, folder) for p, a in pairs]
                    made += images
                    n = build(r["title"], r["body"], bool(r.get("important")), r.get("from"), r.get("until"), bool(r.get("publish")), seq + k, images)
                    db.add(n)
                    print("added", _line(n))
                try:
                    await db.commit()
                except Exception:
                    drop_images(made, folder)
                    raise
                drop_images(gone, folder)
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
    a.add_argument("--image", action="append", help="jpg/png/webp, 2MB 이하, 여러 번 가능")
    a.add_argument("--alt", action="append", help="사진 설명(대체 글), --image 마다 하나")
    sub.add_parser("list")
    for name in ("publish", "unpublish", "remove"):
        sub.add_parser(name).add_argument("id")
    i = sub.add_parser("import")
    i.add_argument("file")
    i.add_argument("--replace", action="store_true")
    return asyncio.run(run(ap.parse_args(argv)))


if __name__ == "__main__":
    raise SystemExit(main())
