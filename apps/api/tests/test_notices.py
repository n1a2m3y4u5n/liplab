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
