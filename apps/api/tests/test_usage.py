"""App usage log (docs/ops/usage-log.md): closed catalog, trial users, signed-in link, limits, deletion, export, report tool."""
from __future__ import annotations

import json
import time
from datetime import timedelta
from typing import Any

import pytest

from conftest import PASSWORD, Harness, User
from liplab_api.ids import utcnow
from liplab_api.jobs.runner import run_due_jobs
from liplab_api.modules.usage.catalog import clean_text, fit_props
from liplab_api.tools import usage as tool

DEVICE = "dev-0123456789ab"
SESSION = "s-0123456789ab"


def now_ms() -> int:
    return int(time.time() * 1000)


def ev(name: str, p: dict[str, Any] | None = None, sc: str | None = None, t: int | None = None, s: str = SESSION) -> dict[str, Any]:
    out: dict[str, Any] = {"t": t if t is not None else now_ms(), "n": name, "s": s, "p": p or {}}
    if sc:
        out["sc"] = sc
    return out


def send(u: User, events: list[dict[str, Any]], device: str = DEVICE, level: str = "full", **kw: Any):
    return u.post("/usage/events", {"deviceId": device, "level": level, "events": events}, **kw)


def rows(h: Harness) -> list[tuple]:
    return h.sql("SELECT name, screen, props, learner_id, level, device_id FROM usage_events ORDER BY t, name")


def props_of(p: Any) -> dict[str, Any]:
    return p if isinstance(p, dict) else json.loads(p)


def ids(h: Harness) -> list[str]:
    return [props_of(p)["id"] for _n, _s, p, *_ in rows(h) if "id" in props_of(p)]


def test_trial_user_can_send_and_nothing_links_to_an_account(h: Harness) -> None:
    anon = User(h)
    r = send(anon, [ev("session_start", {"app": "web", "os": "Windows 11", "br": "Chrome 131", "sw": 390, "sh": 844}),
                    ev("screen", {"ms": 4200}, sc="/practice/listen"),
                    ev("q", {"kind": "listen", "item": "소", "ok": False, "ms": 2300, "plays": 2, "slow": True})])
    assert r.status_code == 200, r.text
    assert r.json() == {"accepted": 3, "rejected": 0}
    got = rows(h)
    assert len(got) == 3 and all(row[3] is None for row in got)  # no learner id
    assert {row[1] for row in got} == {None, "/practice/listen"}


def test_signed_in_events_carry_the_learner_id_even_without_a_working_csrf(h: Harness) -> None:
    u = User(h)
    assert u.signup().status_code == 201
    lid = u.learner_id()
    assert send(u, [ev("tap", {"id": "btn-start"})]).status_code == 200
    # a cookie session whose CSRF header is missing is not an error for telemetry: it just counts as a trial user
    assert send(u, [ev("tap", {"id": "btn-two"})], csrf=False).status_code == 200
    got = {props_of(p)["id"]: lrn for _n, _s, p, lrn, _lv, _d in rows(h)}
    assert got["btn-start"] is not None and str(got["btn-start"]).replace("-", "") == lid.replace("-", "")
    assert got["btn-two"] is None


def test_catalog_is_closed_and_free_text_cannot_get_in(h: Harness) -> None:
    anon = User(h)
    r = send(anon, [
        ev("tap", {"id": "btn-a", "label": "배가 아파요 010-1234-5678", "email": "a@b.co"}),           # unknown keys dropped
        ev("tap", {"id": "내 이메일은 a@b.co"}),                                                       # '@' not allowed in a name
        ev("tap", {"id": "x" * 49}),                                                                    # too long
        ev("tap", {"id": 'say "hi"'}),                                                                  # quotes not allowed
        ev("recording", {"wav": "AAAA"}),                                                               # not an event
        ev("q", {"kind": "video", "ok": True}),                                                        # not a kind
        ev("q", {"kind": "listen", "ok": "yes"}),                                                      # flag must be a boolean
        ev("err_js", {"msg": "Cannot read 'x' of \"홍길동 01012345678\" a@b.co", "src": "app.js"}),   # scrubbed, not rejected
    ])
    assert r.json() == {"accepted": 2, "rejected": 6}
    stored = {row[0]: props_of(row[2]) for row in rows(h)}
    assert stored["tap"] == {"id": "btn-a"}
    err = stored["err_js"]
    assert "홍길동" not in err["msg"] and "a@b.co" not in err["msg"] and "01012345678" not in err["msg"]
    raw = h.raw_bytes()
    for secret in ("배가 아파요", "010-1234-5678", "홍길동"):
        assert secret.encode() not in raw


def test_errors_only_level_keeps_only_errors(h: Harness) -> None:
    anon = User(h)
    r = send(anon, [ev("screen", {"ms": 1}, sc="/today"), ev("err_api", {"path": "/api/v1/learners", "status": 500, "m": "GET"}), ev("tap", {"id": "x1"})], level="errors")
    assert r.json() == {"accepted": 1, "rejected": 2}
    assert [row[0] for row in rows(h)] == ["err_api"] and rows(h)[0][4] == "errors"


def test_old_future_and_oversized_batches(h: Harness) -> None:
    anon = User(h)
    r = send(anon, [ev("tap", {"id": "old"}, t=now_ms() - 8 * 86_400_000), ev("tap", {"id": "future"}, t=now_ms() + 3_600_000), ev("tap", {"id": "ok"})])
    assert r.json() == {"accepted": 2, "rejected": 1}  # a future time is kept at its arrival time; a week-old one is not believed
    assert send(anon, [ev("tap", {"id": "x"})] * 101).status_code == 422
    assert send(anon, []).status_code == 422
    assert send(anon, [ev("tap", {"id": "x"})], device="short").status_code == 422
    pad = [ev("tap", {"id": "x", "junk": "y" * 900}) for _ in range(100)]  # a valid-looking batch of ~100 KB: over the 64 KB cap
    r = anon.post("/usage/events", {"deviceId": DEVICE, "events": pad})
    assert r.status_code == 413, r.text


def test_limits_per_device(h: Harness) -> None:
    anon = User(h)
    codes = [send(anon, [ev("tap", {"id": "x"})], device="dev-limit-000001").status_code for _ in range(14)]
    assert codes[:10] == [200] * 10 and 429 in codes[10:]  # burst 10, then one per 10 s


def test_daily_cap_counts_events_not_requests(h: Harness) -> None:
    anon = User(h)
    rules = h.client.app.state.limiter.rules
    rules["usage.device.day"] = type(rules["usage.device.day"])(burst=150, per_sec=0.0001)
    assert send(anon, [ev("tap", {"id": "x"})] * 100, device="dev-cap-0000001").status_code == 200
    assert send(anon, [ev("tap", {"id": "x"})] * 100, device="dev-cap-0000001").status_code == 429


def test_clear_removes_this_device_and_the_signed_in_learner(h: Harness) -> None:
    u = User(h)
    assert u.signup().status_code == 201
    send(User(h), [ev("tap", {"id": "other"})], device="dev-other-00001")
    send(u, [ev("tap", {"id": "mine-a"})])
    send(User(h), [ev("tap", {"id": "mine-trial"})])  # same device, before signing in
    send(u, [ev("tap", {"id": "mine-b"})], device="dev-second-0001")
    r = u.post("/usage/clear", {"deviceId": DEVICE})
    assert r.status_code == 200 and r.json()["deleted"] == 3
    assert ids(h) == ["other"]


def run_purge(h: Harness, days: int = 8) -> list[tuple[str, str]]:
    app = h.client.app
    return h.call(lambda: run_due_jobs(app.state.sessionmaker, app.state.key_provider, app.state.audit, utcnow() + timedelta(days=days)))


def test_export_includes_events_and_deletion_removes_them_with_the_same_devices_trial_events(h: Harness) -> None:
    u = User(h)
    assert u.signup().status_code == 201
    send(User(h), [ev("tap", {"id": "before-login"})])  # trial events from the same device
    send(u, [ev("tap", {"id": "after-login"})])
    send(User(h), [ev("tap", {"id": "someone-else"})], device="dev-another-0001")
    exp = u.post("/me/export").json()
    assert [e["props"]["id"] for e in exp["learners"][0]["usage_events"]] == ["after-login"]
    assert u.delete("/me", {"password": PASSWORD}).status_code == 202
    assert [o for _, o in run_purge(h)] == ["purged"]
    assert ids(h) == ["someone-else"]


def test_events_are_a_learner_table_so_a_deleted_learner_takes_them_along() -> None:
    from liplab_api.models import LEARNER_TABLES
    from liplab_api.modules.usage.models import UsageEvent

    assert UsageEvent in LEARNER_TABLES


def test_fit_props_unit() -> None:
    assert fit_props("q", {"kind": "listen", "ms": 99_999_999_999, "plays": -3, "speed": 125.4}) == {"kind": "listen", "ms": 3_600_000, "plays": 0, "speed": 125}
    assert clean_text("fail 'abc' for a@b.co at 123456789", 120) == "fail # for # at #"
    with pytest.raises(ValueError):
        fit_props("q", {"hint": "no"})


def test_report_tool_aggregates_and_prune_rolls_up(h: Harness, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setenv("LIPLAB_DATABASE_URL", f"sqlite+aiosqlite:///{h.db_path.as_posix()}")
    a, b = User(h), User(h)
    t = now_ms()
    for who, dev in ((a, "dev-report-0001"), (b, "dev-report-0002")):
        send(who, [ev("session_start", {"app": "android", "os": "Android 14"}), ev("screen", {"ms": 10_000}, sc="/today", t=t),
                   ev("screen", {"ms": 30_000}, sc="/practice/listen", t=t),
                   ev("q", {"kind": "listen", "item": "소", "ok": True, "ms": 1000}), ev("q", {"kind": "listen", "item": "조", "ok": False, "ms": 3000}),
                   ev("practice_quit", {"kind": "listen", "at": 4, "n": 8, "why": "exit"}),
                   ev("err_api", {"path": "/api/v1/x", "status": 500, "code": "BOOM", "m": "GET"})], device=dev)
    assert tool.main(["report", "--days", "7", "--format", "json", "--min-n", "1"]) == 0
    rep = json.loads(capsys.readouterr().out)
    assert rep["dailyUsers"][0]["devices"] == 2
    top = {r["screen"]: r for r in rep["screens"]}
    assert top["/practice/listen"]["views"] == 2 and top["/practice/listen"]["avgSec"] == 30.0
    assert rep["quitPoints"][0] == {"kind": "listen", "at": 4, "count": 2}
    q = {r["item"]: r for r in rep["questions"]}
    assert q["listen:소"]["rate"] == 1.0 and q["listen:조"]["rate"] == 0.0 and q["listen:조"]["avgSec"] == 3.0
    assert rep["errors"][0]["count"] == 2

    # retention: a raw event older than the window is rolled up into counts and deleted
    h.exec("UPDATE usage_events SET t = ?, received_at = ?", ("2025-01-10 03:00:00.000000", "2025-01-10 03:00:00.000000"))
    assert tool.main(["prune", "--keep-days", "395"]) == 0
    assert h.sql("SELECT count(*) FROM usage_events") == [(0,)]
    daily = h.sql("SELECT metric, k1, n FROM usage_daily WHERE day = '2025-01-10'")
    assert ("dau", "", 2) in daily and ("screen", "/practice/listen", 2) in daily
    capsys.readouterr()
    assert tool.main(["report", "--from", "2025-01-10", "--to", "2025-01-10", "--format", "json"]) == 0
    old = json.loads(capsys.readouterr().out)
    assert old["dailyUsers"][0]["devices"] == 2 and old["screens"][0]["views"] >= 2


def test_hearing_answers_are_never_usage_settings() -> None:
    """Hearing answers stay out of usage logs (privacy policy art. 8, consent-flow.md 5): only listed display settings pass."""
    import pytest
    from liplab_api.modules.usage.catalog import fit_props
    assert fit_props("setting", {"key": "pref.size", "val": "150"}) == {"key": "pref.size", "val": "150"}
    for key in ("pref.lv0", "pref.lv1", "pref.hcConsent", "pref.audiogram", "pref.check", "lv2"):
        with pytest.raises(ValueError):
            fit_props("setting", {"key": key, "val": "x"})
