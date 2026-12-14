"""Feedback (opinions that need no answer): create, validation, device consent, add words, encryption, limits,
export and deletion, the summaries and the daily digest file."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from conftest import PASSWORD, Harness, User, make_settings
from liplab_api.ids import KST, utcnow
from liplab_api.jobs.runner import run_due_jobs
from liplab_api.tools import feedback as tool

SECRET_BODY = "초록 불이 너무 빨리 꺼져요 비밀문장"
SECRET_DEVICE = "SECRET-PHONE-MODEL-77"


def _signed_in(h: Harness) -> User:
    u = User(h)
    assert u.signup().status_code == 201
    return u


# ---- create ---------------------------------------------------------------------------------------------------------
def test_create_three_kinds(h: Harness) -> None:
    u = _signed_in(h)
    r = u.post("/feedback", {"kind": "practice", "mood": 2, "screen": "/practice/listen", "practiceKind": "listen", "entry": "done", "appBuild": "0.4.1"})
    assert r.status_code == 201, r.text
    assert set(r.json()) == {"id", "createdAt"}
    g = u.post("/feedback", {"kind": "general", "body": "  메뉴에서 보내 봤어요.  ", "entry": "menu"})
    assert g.status_code == 201, g.text
    p = u.post("/feedback", {"kind": "problem", "reason": "sound", "itemId": "listen:L3-4:소", "screen": "/practice/listen?token=abc#x", "entry": "problem", "body": "소리가 작아요"})
    assert p.status_code == 201, p.text
    rows = h.sql("SELECT kind, mood, reason, screen, item_id, practice_kind, entry, app_build, body_enc IS NOT NULL FROM feedback ORDER BY created_at, id")
    assert rows == [
        ("practice", 2, None, "/practice/listen", None, "listen", "done", "0.4.1", 0),
        ("general", None, None, None, None, None, "menu", None, 1),
        ("problem", None, "sound", "/practice/listen", "listen:L3-4:소", None, "problem", None, 1),  # query string dropped
    ]
    # a bare mood tap makes no key; the two with words get one each
    assert h.sql("SELECT count(*) FROM key_ring WHERE owner_type = 'feedback'") == [(2,)]
    actions = [a for (a,) in h.sql("SELECT action FROM audit_log WHERE action LIKE 'feedback.%'")]
    assert actions == ["feedback.create"] * 3


def test_validation_rejects(h: Harness) -> None:
    u = _signed_in(h)
    bad = [
        {"kind": "practice"},  # mood required
        {"kind": "practice", "mood": 0},
        {"kind": "practice", "mood": 4},
        {"kind": "practice", "mood": "쉬움"},
        {"kind": "problem", "itemId": "x"},  # reason required
        {"kind": "problem", "reason": "sound"},  # needs itemId or screen
        {"kind": "problem", "reason": "weird", "itemId": "x"},
        {"kind": "general"},  # body required
        {"kind": "general", "body": "   "},  # whitespace only
        {"kind": "general", "body": "가" * 1001},
        {"kind": "practice", "mood": 1, "reason": "sound"},  # reason is for problem only
        {"kind": "bug", "body": "x"},
        {"kind": "practice", "mood": 1, "practiceKind": "dance"},
        {"kind": "practice", "mood": 1, "entry": "banner"},
        {"kind": "practice", "mood": 1, "screen": "/" + "a" * 120},
        {"kind": "practice", "mood": 1, "surprise": True},
        {"kind": "practice", "mood": 1, "body": " "},
    ]
    for body in bad:
        r = u.post("/feedback", body)
        assert r.status_code == 422, (body, r.status_code, r.text)
    ok = u.post("/feedback", {"kind": "general", "body": "가" * 1000})
    assert ok.status_code == 201
    assert h.sql("SELECT count(*) FROM feedback") == [(1,)]


def test_requires_login_and_csrf(h: Harness) -> None:
    anon = User(h)
    assert anon.post("/feedback", {"kind": "practice", "mood": 1}).status_code == 401
    u = _signed_in(h)
    r = u.request("POST", "/feedback", csrf=False, json={"kind": "practice", "mood": 1})
    assert r.status_code == 403, r.text
    assert u.post("/feedback", {"kind": "practice", "mood": 1}).status_code == 201
    fid = h.sql("SELECT id FROM feedback")[0][0]
    fid = str(uuid.UUID(fid) if isinstance(fid, str) else uuid.UUID(bytes=fid))
    assert anon.patch(f"/feedback/{fid}", {"body": "x"}).status_code == 401
    assert u.request("PATCH", f"/feedback/{fid}", csrf=False, json={"body": "x"}).status_code == 403


# ---- device ---------------------------------------------------------------------------------------------------------
def test_device_only_when_agreed(h: Harness) -> None:
    u = _signed_in(h)
    device = {"kind": SECRET_DEVICE, "appVersion": "0.4.1", "somethingElse": "dropped"}
    no = u.post("/feedback", {"kind": "general", "body": "동의 안 함", "includeDevice": False, "device": device})
    assert no.status_code == 201, no.text
    yes = u.post("/feedback", {"kind": "general", "body": "동의함", "includeDevice": True, "device": device})
    assert yes.status_code == 201, yes.text
    skipped = u.post("/feedback", {"kind": "general", "body": "기기 정보 없이 동의", "includeDevice": True})
    assert skipped.status_code == 201
    flags = h.sql("SELECT device_enc IS NOT NULL FROM feedback ORDER BY created_at, id")
    assert flags == [(0,), (1,), (0,)]
    assert SECRET_DEVICE.encode() not in h.raw_bytes()
    exported = u.post("/me/export").json()
    devices = [f["device"] for f in exported["feedback"]]
    assert devices == [None, {"app_version": "0.4.1", "kind": SECRET_DEVICE}, None]


# ---- add words ------------------------------------------------------------------------------------------------------
def test_patch_own_other_missing(h: Harness) -> None:
    a, b = _signed_in(h), _signed_in(h)
    fid = a.post("/feedback", {"kind": "practice", "mood": 3}).json()["id"]
    assert h.sql("SELECT body_enc FROM feedback") == [(None,)]
    r = a.patch(f"/feedback/{fid}", {"body": "  더 어려운 것도 하고 싶어요  "})
    assert r.status_code == 200 and r.json() == {"id": fid}
    first = h.sql("SELECT body_enc FROM feedback")[0][0]
    assert first and "더 어려운" not in first
    assert h.sql("SELECT count(*) FROM key_ring WHERE owner_type = 'feedback'") == [(1,)]
    # overwrite
    assert a.patch(f"/feedback/{fid}", {"body": "다시 쓸게요"}).status_code == 200
    assert h.sql("SELECT body_enc FROM feedback")[0][0] != first
    assert h.sql("SELECT count(*) FROM key_ring WHERE owner_type = 'feedback'") == [(1,)]
    # export opens it
    ex = a.post("/me/export").json()["feedback"]
    assert [f["body"] for f in ex] == ["다시 쓸게요"]
    # someone else's, a missing one, and bad bodies
    assert b.patch(f"/feedback/{fid}", {"body": "남의 것"}).status_code == 404
    assert a.patch(f"/feedback/{uuid.uuid4()}", {"body": "없는 것"}).status_code == 404
    assert a.patch(f"/feedback/{fid}", {"body": "  "}).status_code == 422
    assert a.patch(f"/feedback/{fid}", {"body": "가" * 1001}).status_code == 422
    assert a.patch(f"/feedback/{fid}", {}).status_code == 422
    assert a.patch(f"/feedback/{fid}", {"body": "ok", "kind": "problem"}).status_code == 422
    assert [f["body"] for f in a.post("/me/export").json()["feedback"]] == ["다시 쓸게요"]


# ---- encryption and logs --------------------------------------------------------------------------------------------
def test_body_is_sealed_and_never_logged(h: Harness, caplog) -> None:
    u = _signed_in(h)
    with caplog.at_level("DEBUG"):
        assert u.post("/feedback", {"kind": "general", "body": SECRET_BODY}).status_code == 201
    assert SECRET_BODY.encode() not in h.raw_bytes()
    assert "비밀문장" not in caplog.text
    assert u.email not in " ".join(str(d) for d in h.sql("SELECT detail FROM audit_log WHERE action = 'feedback.create'"))
    assert SECRET_BODY not in str(h.sql("SELECT target, detail FROM audit_log WHERE action LIKE 'feedback.%'"))


# ---- limits ---------------------------------------------------------------------------------------------------------
def test_daily_write_limit(harness_factory: Harness) -> None:
    hh = harness_factory
    hh.start(make_settings(hh.db_path, rules={"feedback.create": (3, 0.0001), "feedback.edit": (2, 0.0001)}))
    u = _signed_in(hh)
    codes = [u.post("/feedback", {"kind": "practice", "mood": 2}).status_code for _ in range(4)]
    assert codes == [201, 201, 201, 429]
    fid = hh.sql("SELECT id FROM feedback")[0][0]
    fid = str(uuid.UUID(fid) if isinstance(fid, str) else uuid.UUID(bytes=fid))
    codes = [u.patch(f"/feedback/{fid}", {"body": f"글 {i}"}).status_code for i in range(3)]
    assert codes == [200, 200, 429]
    other = _signed_in(hh)  # per user, not global
    assert other.post("/feedback", {"kind": "practice", "mood": 1}).status_code == 201


def test_default_limit_is_about_thirty_a_day(h: Harness) -> None:
    rule = h.settings.rate_limits["feedback.create"]
    assert rule.burst == 30 and abs(rule.per_sec * 86400 - 30) < 1e-6


# ---- privacy: export and deletion -----------------------------------------------------------------------------------
def test_export_and_account_deletion(h: Harness) -> None:
    keep, gone = _signed_in(h), _signed_in(h)
    keep.post("/feedback", {"kind": "general", "body": "남는 사람의 글"})
    gone.post("/feedback", {"kind": "practice", "mood": 1})
    gone.post("/feedback", {"kind": "general", "body": SECRET_BODY, "includeDevice": True, "device": {"kind": SECRET_DEVICE}})
    ex = gone.post("/me/export").json()["feedback"]
    assert [(f["kind"], f["mood"], f["body"]) for f in ex] == [("practice", 1, None), ("general", None, SECRET_BODY)]
    assert ex[1]["device"] == {"kind": SECRET_DEVICE}
    assert keep.post("/me/export").json()["feedback"][0]["body"] == "남는 사람의 글"
    assert h.sql("SELECT count(*) FROM key_ring WHERE owner_type = 'feedback' AND dek_wrapped IS NOT NULL") == [(2,)]

    assert gone.delete("/me", {"password": PASSWORD}).status_code == 202
    app = h.client.app

    async def purge():
        return await run_due_jobs(app.state.sessionmaker, app.state.key_provider, app.state.audit, utcnow() + timedelta(days=8))

    assert [o for _, o in h.call(purge)] == ["purged"]
    assert h.sql("SELECT count(*) FROM feedback") == [(1,)]
    assert h.sql("SELECT count(*) FROM key_ring WHERE owner_type = 'feedback' AND dek_wrapped IS NOT NULL") == [(1,)]
    assert h.sql("SELECT count(*) FROM key_ring WHERE owner_type = 'feedback' AND destroyed_at IS NOT NULL") == [(1,)]
    assert keep.post("/me/export").json()["feedback"][0]["body"] == "남는 사람의 글"


def test_purge_expired_keeps_the_one_year_promise(h: Harness, tmp_path: Path, capsys) -> None:
    """처리방침의 '최대 1년 보관': 기간이 지난 행과 키만 지운다. 하루 요약 명령이 같이 부른다."""
    from liplab_api.modules.feedback.service import purge_expired_feedback
    from liplab_api.security.keyring import KeyRing

    u = _signed_in(h)
    u.post("/feedback", {"kind": "practice", "mood": 2})
    u.post("/feedback", {"kind": "general", "body": SECRET_BODY})
    app = h.client.app

    def purge_at(days: int):
        async def go():
            async with app.state.sessionmaker() as db:
                n = await purge_expired_feedback(db, KeyRing(db, app.state.key_provider), utcnow() + timedelta(days=days))
                await db.commit()
                return n
        return go

    assert h.call(purge_at(364)) == 0 and h.sql("SELECT count(*) FROM feedback") == [(2,)]
    assert h.call(purge_at(366)) == 2
    assert h.sql("SELECT count(*) FROM feedback") == [(0,)]
    assert h.sql("SELECT count(*) FROM key_ring WHERE owner_type = 'feedback' AND destroyed_at IS NOT NULL") == [(1,)]
    # 명령으로도 돈다(지울 것이 없으면 0건)
    assert tool.main(["purge-expired"], settings=h.settings) == 0
    assert "지운 피드백 0건" in capsys.readouterr().out


def test_ai_report_keeps_generated_lines_sealed_and_validates(h: Harness, capsys) -> None:
    """생성형 AI 대화 신고(플레이 정책): 대화 id·신고된 문장·이유, 문장은 암호화, 내보내기·운영 명령에 따로 보인다."""
    u = _signed_in(h)
    lines = "손님: 어서 오세요\n나: 따뜻한 커피 주세요 비밀생성문장"
    ok = u.post("/feedback", {"kind": "ai_report", "reason": "inappropriate", "itemId": "talk:abc123", "context": lines,
                              "body": "말투가 이상해요", "practiceKind": "talk", "entry": "ai", "screen": "/practice/my-situation/play"})
    assert ok.status_code == 201, ok.text
    assert u.post("/feedback", {"kind": "ai_report", "reason": "other", "itemId": "talk:abc123"}).status_code == 201  # 문장·한 줄 없이도
    for bad in (
        {"kind": "ai_report", "reason": "sound", "itemId": "x"},  # 문제 알리기 이유는 안 됨
        {"kind": "ai_report", "reason": "wrong_content"},  # 대화 id 필요
        {"kind": "ai_report", "itemId": "x"},  # 이유 필요
        {"kind": "problem", "reason": "inappropriate", "itemId": "x"},  # AI 신고 이유는 문제 알리기에 안 됨
        {"kind": "problem", "reason": "sound", "itemId": "x", "context": "x"},  # context 는 ai_report 만
        {"kind": "ai_report", "reason": "other", "itemId": "x", "context": "가" * 4001},
    ):
        assert u.post("/feedback", bad).status_code == 422, bad
    raw = h.sql("SELECT context_enc, body_enc FROM feedback WHERE kind = 'ai_report' ORDER BY created_at, id")
    assert "비밀생성문장" not in "".join(str(c) for row in raw for c in row)
    assert h.sql("SELECT count(*) FROM key_ring WHERE owner_type = 'feedback'") == [(1,)]  # 문장·글이 있는 한 건만 키
    ex = u.post("/me/export").json()["feedback"]
    assert ex[0]["context"] == lines and ex[0]["body"] == "말투가 이상해요" and ex[1]["context"] is None

    # 운영: ai 명령은 ai_report 만, 문제 알리기·연습 끝 집계에는 섞이지 않는다
    u.post("/feedback", {"kind": "problem", "reason": "sound", "itemId": "listen:L3-4:소"})
    assert tool.main(["ai"], settings=h.settings) == 0
    out = capsys.readouterr().out
    assert "AI 대화 신고 2건" in out and "부적절함 1건" in out and "기타 1건" in out and "talk:abc123  2건" in out
    assert "생성 문장: 손님: 어서 오세요 나: 따뜻한 커피 주세요 비밀생성문장" in out and "listen:L3-4:소" not in out
    assert tool.main(["screens"], settings=h.settings) == 0
    assert "talk:abc123" not in capsys.readouterr().out  # 문제 알리기 상위 문항에 안 섞임
    today = utcnow().astimezone(KST).date()
    assert tool.main(["digest", "--out", str(h.db_path.parent / "dg"), "--day", today.isoformat()], settings=h.settings) == 0
    md = (h.db_path.parent / "dg" / f"feedback-{today.isoformat()}.md").read_text(encoding="utf-8")
    assert "## AI 대화 신고" in md and "> 나: 따뜻한 커피 주세요 비밀생성문장" in md and "한 줄: 말투가 이상해요" in md
    # 계정 삭제 때 문장 키도 같이 파기
    assert u.delete("/me", {"password": PASSWORD}).status_code == 202


# ---- summaries (pure) -----------------------------------------------------------------------------------------------
T0 = datetime(2026, 12, 14, 3, 0, tzinfo=timezone.utc)


def _row(kind: str = "practice", **kw) -> tool.Row:
    return tool.Row(at=kw.pop("at", T0), kind=kind, **kw)


def test_mood_summary() -> None:
    rows = [
        _row(mood=1, practice_kind="listen"),
        _row(mood=2, practice_kind="listen"),
        _row(mood=2, practice_kind="listen"),
        _row(mood=3, practice_kind="speak"),
        _row("general", mood=1),  # not a practice-end tap
        _row("problem", reason="sound", screen="/x", item_id="a"),
    ]
    s = tool.mood_summary(rows)
    assert s["total"] == 4
    assert s["counts"] == {1: 1, 2: 2, 3: 1}
    assert s["pct"] == {1: 25.0, 2: 50.0, 3: 25.0}
    assert s["by_practice_kind"]["listen"]["counts"] == {1: 1, 2: 2, 3: 0}
    assert s["by_practice_kind"]["speak"]["pct"][3] == 100.0
    empty = tool.mood_summary([])
    assert empty["total"] == 0 and empty["pct"] == {1: 0.0, 2: 0.0, 3: 0.0}
    assert "아직 없어요" in tool.render_mood(empty)
    text = tool.render_mood(s)
    assert "어려웠어요 1건 (25.0%)" in text and "적당해요 2건 (50.0%)" in text and "listen" in text


def test_screen_summary() -> None:
    rows = [
        _row(mood=1, screen="/practice/listen"),
        _row(mood=3, screen="/practice/listen"),
        _row("general", screen="/practice/listen", body="x"),
        _row(mood=2, screen="/practice/speak"),
        _row("problem", reason="sound", screen="/practice/listen", item_id="listen:L3-4:소"),
        _row("problem", reason="picture", item_id="listen:L3-4:소"),
        _row("problem", reason="other", item_id="listen:L1-1:가"),
        *[_row("problem", reason="other", item_id=f"i{n}") for n in range(12)],
    ]
    s = tool.screen_summary(rows)
    top = s["screens"][0]
    assert top["screen"] == "-" or top["n"] >= 4
    listen = next(x for x in s["screens"] if x["screen"] == "/practice/listen")
    assert listen["n"] == 4 and listen["by_kind"] == {"general": 1, "practice": 2, "problem": 1}
    assert listen["avg_mood"] == 2.0
    assert next(x for x in s["screens"] if x["screen"] == "/practice/speak")["avg_mood"] == 2.0
    assert next(x for x in s["screens"] if x["screen"] == "-")["avg_mood"] is None
    assert len(s["problem_items"]) == 10
    assert s["problem_items"][0] == {"item_id": "listen:L3-4:소", "n": 2}
    assert tool.render_screens(tool.screen_summary([])) == "아직 피드백이 없어요."


def test_day_bounds_and_lines() -> None:
    start, end = tool.kst_day_bounds(date(2026, 12, 14))
    assert start == datetime(2026, 12, 13, 15, 0, tzinfo=timezone.utc) and end - start == timedelta(days=1)
    assert tool.default_day(datetime(2026, 12, 14, 16, 0, tzinfo=timezone.utc)) == date(2026, 12, 14)  # 01:00 KST on the 15th
    long = _row("problem", reason="sound", mood=None, screen="/practice/listen", item_id="listen:L3-4:소", body="가나다 " * 60)
    line = tool.recent_line(long)
    assert "2026-12-14 12:00" in line and "문제 알리기·소리" in line and line.endswith("…") and len(line.split("  ")[-1]) == 80


# ---- digest file + CLI (real DB) ------------------------------------------------------------------------------------
def test_digest_file_is_idempotent_and_cli_prints_only_path_and_count(h: Harness, tmp_path: Path, capsys) -> None:
    u = _signed_in(h)
    u.post("/feedback", {"kind": "practice", "mood": 1, "screen": "/practice/listen", "practiceKind": "listen"})
    u.post("/feedback", {"kind": "practice", "mood": 3, "screen": "/practice/listen", "practiceKind": "listen"})
    u.post("/feedback", {"kind": "general", "body": SECRET_BODY, "screen": "/menu"})
    u.post("/feedback", {"kind": "problem", "reason": "wrong_answer", "itemId": "listen:L3-4:소"})
    today = utcnow().astimezone(KST).date()
    yesterday = today - timedelta(days=1)
    out = tmp_path / "digest"

    assert tool.main(["digest", "--out", str(out), "--day", today.isoformat()], settings=h.settings) == 0
    printed = capsys.readouterr().out
    path = out / f"feedback-{today.isoformat()}.md"
    assert printed.strip() == f"{path}  4건"
    assert SECRET_BODY not in printed
    text = path.read_text(encoding="utf-8")
    assert f"# 피드백 요약 {today.isoformat()}" in text
    assert "건수 4건" in text and "어려웠어요 1건 (50.0%)" in text and "쉬웠어요 1건 (50.0%)" in text
    assert "/practice/listen" in text and "listen:L3-4:소: 1건" in text
    assert f"> {SECRET_BODY}" in text and "글이 있는 것 (1/1건)" in text

    again = tool.main(["digest", "--out", str(out), "--day", today.isoformat()], settings=h.settings)
    assert again == 0 and path.read_text(encoding="utf-8") == text  # same day again overwrites with the same content
    assert [p.name for p in out.iterdir()] == [path.name]

    # another day is another file; an empty day still writes a file
    tool.main(["digest", "--out", str(out), "--day", (today - timedelta(days=30)).isoformat()], settings=h.settings)
    assert "건수 0건" in (out / f"feedback-{(today - timedelta(days=30)).isoformat()}.md").read_text(encoding="utf-8")
    capsys.readouterr()
    assert yesterday < today

    # other commands
    assert tool.main(["recent", "--n", "2", "--kind", "general"], settings=h.settings) == 0
    recent = capsys.readouterr().out
    assert "의견" in recent and "/menu" in recent and SECRET_BODY in recent and recent.count("\n") == 1
    assert tool.main(["mood", "--days", "7"], settings=h.settings) == 0
    assert "전체 2건" in capsys.readouterr().out
    assert tool.main(["screens"], settings=h.settings) == 0
    scr = capsys.readouterr().out
    assert "/practice/listen  2건" in scr and "listen:L3-4:소  1건" in scr


def test_digest_default_dir_comes_from_env(h: Harness, tmp_path: Path, monkeypatch, capsys) -> None:
    _signed_in(h).post("/feedback", {"kind": "practice", "mood": 2})
    monkeypatch.setenv(tool.DIGEST_ENV, str(tmp_path / "fromenv"))
    day = utcnow().astimezone(KST).date().isoformat()
    assert tool.main(["digest", "--day", day], settings=h.settings) == 0
    assert (tmp_path / "fromenv" / f"feedback-{day}.md").exists()
    capsys.readouterr()


def test_digest_survives_a_destroyed_key(h: Harness, tmp_path: Path) -> None:
    u = _signed_in(h)
    u.post("/feedback", {"kind": "general", "body": SECRET_BODY})
    h.exec("UPDATE key_ring SET dek_wrapped = NULL, kek_version = NULL, destroyed_at = ? WHERE owner_type = 'feedback'", (utcnow().isoformat(),))
    day = utcnow().astimezone(KST).date()
    path, n = h.call(tool.write_digest, h.client.app.state.sessionmaker, h.client.app.state.key_provider, day, tmp_path)
    assert n == 1 and tool.UNREADABLE in path.read_text(encoding="utf-8") and SECRET_BODY not in path.read_text(encoding="utf-8")
