"""공지사항: public read, publish window, cache header, and the operator tool."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from conftest import Harness, User
from liplab_api.tools import notice as tool


def run_tool(h: Harness, monkeypatch: pytest.MonkeyPatch, *argv: str) -> int:
    monkeypatch.setenv("LIPLAB_DATABASE_URL", f"sqlite+aiosqlite:///{h.db_path.as_posix()}")
    return tool.main(list(argv))


def titles(h: Harness) -> list[str]:
    r = User(h).get("/notices")
    assert r.status_code == 200
    return [n["title"] for n in r.json()["items"]]


def test_notices_are_public_cached_and_only_live_ones(h: Harness, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert titles(h) == []
    body = tmp_path / "b.txt"
    body.write_text("본문입니다.\n둘째 줄.", encoding="utf-8")
    assert run_tool(h, monkeypatch, "add", "--title", "내려 둔 공지", "--body-file", str(body)) == 0  # not published by default
    assert run_tool(h, monkeypatch, "add", "--title", "올린 공지", "--body-file", str(body), "--important", "--publish") == 0
    assert run_tool(h, monkeypatch, "add", "--title", "아직 시작 전", "--body-file", str(body), "--publish", "--from", "2999-01-01") == 0
    assert run_tool(h, monkeypatch, "add", "--title", "이미 끝남", "--body-file", str(body), "--publish", "--from", "2020-01-01", "--until", "2020-02-01") == 0
    r = User(h).get("/notices")
    assert r.status_code == 200
    assert r.headers["cache-control"] == "public, max-age=300"  # same for everyone, no cookie
    items = r.json()["items"]
    assert [n["title"] for n in items] == ["올린 공지"]
    assert items[0]["important"] is True and items[0]["body"] == "본문입니다.\n둘째 줄." and items[0]["publishedAt"]


def test_publish_unpublish_remove_and_import(h: Harness, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    f = tmp_path / "n.json"
    f.write_text(json.dumps([{"title": "베타 안내", "body": "안내 본문", "publish": False}, {"title": "둘째", "body": "내용", "publish": True}], ensure_ascii=False), encoding="utf-8")
    assert run_tool(h, monkeypatch, "import", str(f)) == 0
    assert titles(h) == ["둘째"]
    capsys.readouterr()
    run_tool(h, monkeypatch, "list")
    listing = capsys.readouterr().out
    beta_id = next(line.split()[0] for line in listing.splitlines() if "베타 안내" in line)
    assert run_tool(h, monkeypatch, "publish", beta_id) == 0
    assert set(titles(h)) == {"베타 안내", "둘째"}
    assert run_tool(h, monkeypatch, "unpublish", beta_id) == 0
    assert titles(h) == ["둘째"]
    assert run_tool(h, monkeypatch, "remove", beta_id) == 0
    assert run_tool(h, monkeypatch, "remove", beta_id) == 1  # already gone


def test_tool_refuses_bad_input(h: Harness, monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(SystemExit):
        run_tool(h, monkeypatch, "add", "--title", "x" * 121, "--body", "내용")
    with pytest.raises(SystemExit):
        run_tool(h, monkeypatch, "add", "--title", "제목", "--body", "내용", "--from", "2026-02-01", "--until", "2026-01-01")
    with pytest.raises(SystemExit):
        run_tool(h, monkeypatch, "add", "--title", "제목")  # no body


def test_limit_is_validated(h: Harness) -> None:
    assert User(h).get("/notices?limit=0").status_code == 422
    assert User(h).get("/notices?limit=51").status_code == 422


# ───────── 번호·사진 (작업 NOTICE) ─────────
import struct  # noqa: E402
import zlib  # noqa: E402

from liplab_api.config import resolve_api_path  # noqa: E402


def png(w: int = 3, h: int = 2) -> bytes:
    raw = b"".join(b"\x00" + b"\xff\x00\x00" * w for _ in range(h))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)  # noqa: E731
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


def jpeg(w: int = 40, h: int = 30) -> bytes:  # header only, enough for the size reader
    app0 = b"\xff\xe0" + struct.pack(">H", 16) + b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
    sof = b"\xff\xc0" + struct.pack(">HBHHB", 11, 8, h, w, 1) + b"\x01\x11\x00"
    return b"\xff\xd8" + app0 + sof + b"\xff\xd9"


def test_numbers_and_photos(h: Harness, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    folder = tmp_path / "notice-img"
    monkeypatch.setenv("LIPLAB_NOTICE_IMAGES_DIR", str(folder))
    a, b = tmp_path / "a.png", tmp_path / "b.jpg"
    a.write_bytes(png(1200, 800))
    b.write_bytes(jpeg(40, 30))
    assert run_tool(h, monkeypatch, "add", "--title", "첫 공지", "--body", "하나", "--publish") == 0
    assert run_tool(h, monkeypatch, "add", "--title", "사진 공지", "--body", "둘", "--publish",
                    "--image", str(a), "--alt", "새 연습 화면", "--image", str(b), "--alt", "랭킹 칸") == 0
    items = {n["title"]: n for n in User(h).get("/notices").json()["items"]}
    assert items["첫 공지"]["number"] == 1 and items["첫 공지"]["images"] == []
    pics = items["사진 공지"]["images"]
    assert items["사진 공지"]["number"] == 2
    assert [p["alt"] for p in pics] == ["새 연습 화면", "랭킹 칸"]
    assert (pics[0]["w"], pics[0]["h"], pics[1]["w"], pics[1]["h"]) == (1200, 800, 40, 30)
    import re
    for p in pics:  # random same-origin names, file really copied
        assert re.fullmatch(r"/notice-img/[0-9a-f]{32}\.(png|jpg)", p["src"])
        assert (folder / p["src"].rsplit("/", 1)[1]).is_file()
    assert pics[0]["src"].rsplit("/", 1)[1] != "a.png"  # 원래 파일 이름이 아님(임의 16진 이름이 우연히 ...a.png 로 끝나도 통과, MERGE 12-17)


def test_photo_rules(h: Harness, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    folder = tmp_path / "img"
    monkeypatch.setenv("LIPLAB_NOTICE_IMAGES_DIR", str(folder))
    good = tmp_path / "g.png"
    good.write_bytes(png())
    gif = tmp_path / "x.png"
    gif.write_bytes(b"GIF89a" + b"\x00" * 20)  # wrong type even with a .png name
    big = tmp_path / "big.png"
    big.write_bytes(png() + b"\x00" * (2 * 1024 * 1024))
    for extra in (["--image", str(good)],  # no alt
                  ["--image", str(good), "--alt", " "],  # blank alt
                  ["--image", str(gif), "--alt", "그림"],
                  ["--image", str(big), "--alt", "큰 그림"],
                  ["--image", str(tmp_path / "none.png"), "--alt", "없음"],
                  *[[x for _ in range(7) for x in ("--image", str(good), "--alt", "여러 장")]]):
        with pytest.raises(SystemExit):
            run_tool(h, monkeypatch, "add", "--title", "제목", "--body", "내용", *extra)
    assert not folder.exists() or not any(folder.iterdir())  # nothing copied when refused
    assert titles(h) == []


def test_remove_drops_photos_and_import_takes_photos(h: Harness, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    folder = tmp_path / "img"
    monkeypatch.setenv("LIPLAB_NOTICE_IMAGES_DIR", str(folder))
    (tmp_path / "p.png").write_bytes(png())
    f = tmp_path / "n.json"
    f.write_text(json.dumps([{"title": "사진 안내", "body": "본문", "publish": True, "images": [{"file": "p.png", "alt": "안내 그림"}]}], ensure_ascii=False), encoding="utf-8")
    assert run_tool(h, monkeypatch, "import", str(f)) == 0
    n = User(h).get("/notices").json()["items"][0]
    assert n["number"] == 1 and n["images"][0]["alt"] == "안내 그림"
    assert len(list(folder.iterdir())) == 1
    # --replace keeps counting (no reused number) and clears the old photos
    assert run_tool(h, monkeypatch, "import", str(f), "--replace") == 0
    n = User(h).get("/notices").json()["items"][0]
    assert n["number"] == 2 and len(list(folder.iterdir())) == 1
    capsys.readouterr()
    run_tool(h, monkeypatch, "list")
    nid = capsys.readouterr().out.split()[0]
    assert run_tool(h, monkeypatch, "remove", nid) == 0
    assert list(folder.iterdir()) == []


def test_resolve_api_path_keeps_absolute(tmp_path: Path) -> None:
    assert resolve_api_path(str(tmp_path)) == tmp_path
    assert resolve_api_path("var/notice-img").is_absolute()
