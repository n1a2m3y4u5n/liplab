"""보안 카운터(작업 SECLOG): 막힌·이상 요청을 세고, 시간마다 표에 모으고, 하루 요약과 ALERT 를 낸다.

세기(메모리) · 모으기(DB) · 요청 경로(엣지·핸들러) · 요약을 따로 시험한다. 원래 IP 가 어디에도 남지 않는지도 본다."""
from __future__ import annotations

import json
import sys
import time
import uuid
from datetime import UTC, date, datetime, timedelta

from conftest import API, Harness, User

from liplab_api.config import Settings
from liplab_api.jobs.retention import prune_expired
from liplab_api.security import seclog
from liplab_api.security.crypto import keyed_hash
from liplab_api.security.seclog import ALL_KIND, SecurityCounters
from liplab_api.tools.seclog import default_day, day_bounds, load_rows, summarize
from test_serve_assets import served  # noqa: F401 - 배포용 serve.py 를 띄우는 시험 도구

KEY = b"k" * 32
HOUR = 3600


class Clock:
    def __init__(self, t: float) -> None:
        self.t = t

    def __call__(self) -> float:
        return self.t


def _counters(t: float = 10 * HOUR + 30) -> tuple[SecurityCounters, Clock]:
    clock = Clock(t)
    return SecurityCounters(KEY, clock), clock


# -- 세기 ---------------------------------------------------------------------------------------------------------
def test_probe_patterns_and_path_groups() -> None:
    for path, label in {
        "/.env": "/.env", "/api/v1/.env": "/.env", "/.git/config": "/.git", "/wp-login.php": "/wp-*", "/WP-Admin/": "/wp-*",
        "/phpmyadmin/index.php": "/phpmyadmin", "/admin": "/admin", "/administrator": "/admin", "/cgi-bin/luci": "/cgi-bin",
        "/x/shell.php": "*.php", "/actuator/env": "/actuator", "/db.sql": "config/backup", "/a/../../etc/passwd": "traversal",
    }.items():
        assert seclog.probe_label(path) == label, path
    for path in ("/", "/api/v1/health", "/favicon.ico", "/robots.txt", "/api/v1/learners"):
        assert seclog.probe_label(path) is None, path
    # 경로 묶음: id 칸은 {id}, 앞 5칸만
    uid = "0197f0c2-7b1e-7a3c-9d41-0123456789ab"
    assert seclog.path_group(f"/api/v1/learners/{uid}/homework/12345/x/y/z") == "/api/v1/learners/{id}/homework"
    assert seclog.path_group("/") == "/"
    assert len(seclog.path_group("/" + "a" * 500)) <= 80


def test_record_buckets_by_minute_kind_and_group_and_hashes_ips() -> None:
    c, clock = _counters()
    for _ in range(3):
        c.record("rate_limited", "/api/v1/learners", "203.0.113.7")
    c.record("rate_limited", "/api/v1/learners", "203.0.113.8")
    c.record("probe", "/wp-login.php", "203.0.113.7")
    clock.t += 60  # 다음 분
    c.record("rate_limited", "/api/v1/learners", "203.0.113.7")
    taken = c.drain(final=True)
    assert sorted(taken) == [10 * 60 + 0, 10 * 60 + 1]
    rows = {(r.kind, r.path_group): r for r in SecurityCounters.rows_for(taken)}
    rl = rows[("rate_limited", "/api/v1/learners")]
    assert rl.count == 5 and rl.ip_count == 2
    assert rl.ip_top[0] == {"ip": keyed_hash(KEY, "203.0.113.7"), "n": 4}  # 감사 기록과 같은 ip_hmac
    assert rows[("probe", "/wp-*")].count == 1
    total = rows[(ALL_KIND, "*")]
    assert total.count == 6 and total.ip_count == 2
    assert "203.0.113" not in json.dumps([r.ip_top for r in rows.values()])  # 원래 IP 는 없다


def test_top_five_only_and_notfound_is_one_group() -> None:
    c, _ = _counters()
    for i in range(8):
        for _ in range(i + 1):
            c.record("rate_limited", "/api/v1/x", f"198.51.100.{i}")
    c.record("notfound", "/some/random/path/1", "198.51.100.1")
    c.record("notfound", "/another/path", "198.51.100.2")
    rows = {(r.kind, r.path_group): r for r in SecurityCounters.rows_for(c.drain(final=True))}
    r = rows[("rate_limited", "/api/v1/x")]
    assert r.ip_count == 8 and len(r.ip_top) == 5
    assert [e["n"] for e in r.ip_top] == [8, 7, 6, 5, 4]
    assert rows[("notfound", "other")].count == 2  # 경로가 달라도 한 묶음


def test_caps_keep_counting_but_stop_growing(monkeypatch) -> None:
    monkeypatch.setattr(seclog, "MAX_GROUPS_PER_MINUTE", 3)
    monkeypatch.setattr(seclog, "MAX_IPS_PER_MINUTE", 5)
    c, _ = _counters()
    for i in range(10):
        c.record("csrf", f"/a{i}", f"10.0.0.{i}")
    rows = SecurityCounters.rows_for(c.drain(final=True))
    csrf = [r for r in rows if r.kind == "csrf"]
    assert sum(r.count for r in csrf) == 10  # 건수는 빠짐없이
    assert {r.path_group for r in csrf} == {"/a0", "/a1", "/a2", "other"}
    assert sum(r.ip_count for r in csrf) == 5  # 분당 추적하는 IP 는 5개까지
    assert c.dropped == 5


def test_only_finished_hours_are_drained_until_final() -> None:
    c, clock = _counters(10 * HOUR + 59 * 60)
    c.record("big", "/x", "1.1.1.1")  # 10시 대
    clock.t = 11 * HOUR + 10
    c.record("big", "/x", "1.1.1.1")  # 11시 대
    taken = c.drain()
    assert {m // 60 for m in taken} == {10}
    assert {m // 60 for m in c.drain(final=True)} == {11}
    assert c.drain(final=True) == {}


def test_record_never_raises_and_is_fast() -> None:
    c = SecurityCounters(KEY)
    c.record("rate_limited", None, "1.2.3.4")  # type: ignore[arg-type]  # 잘못된 입력도 요청을 깨뜨리지 않는다
    t0 = time.perf_counter()
    for i in range(20_000):
        c.record("rate_limited", "/api/v1/learners", f"10.0.{i % 250}.{i % 200}")
    per_call = (time.perf_counter() - t0) / 20_000
    assert per_call < 200e-6, per_call  # 한 건에 0.2ms 미만(실제로는 수 µs)


# -- 모으기(DB) ---------------------------------------------------------------------------------------------------
def _flush(h: Harness, final: bool = False) -> int:
    app = h.client.app
    return h.call(app.state.seclog.flush, app.state.sessionmaker, final)


def test_flush_writes_rows_and_failure_keeps_the_counts(h: Harness, monkeypatch) -> None:
    c = h.client.app.state.seclog
    clock = Clock(time.time() - 2 * HOUR)  # 두 시간 전에 일어난 일
    c._clock = clock
    for _ in range(4):
        c.record("origin", "/api/v1/auth/login", "192.0.2.9")
    c._clock = time.time
    assert _flush(h) == 2  # origin 한 줄 + all 한 줄
    rows = h.sql("SELECT kind, path_group, count, ip_count FROM security_counters ORDER BY kind")
    assert rows == [("all", "*", 4, 1), ("origin", "/api/v1/auth/login", 4, 1)]
    assert _flush(h) == 0  # 이미 모았다

    c._clock = clock
    c.record("origin", "/x", "192.0.2.9")
    c._clock = time.time

    real = h.client.app.state.sessionmaker
    h.client.app.state.sessionmaker = lambda: (_ for _ in ()).throw(RuntimeError("db down"))
    try:
        _flush(h)
        raise AssertionError("should raise")
    except RuntimeError as exc:
        assert "db down" in str(exc)
    finally:
        h.client.app.state.sessionmaker = real
    assert _flush(h) == 2  # 실패해도 메모리에 남아 있다가 다음에 들어간다
    assert h.sql("SELECT sum(count) FROM security_counters WHERE kind = 'origin'")[0][0] == 5


def _lines(h: Harness) -> dict[tuple[str, str], tuple[int, int, list]]:
    """표의 줄들(가장 이른 시간만, (kind, 묶음) 기준). 같은 (시간, kind, 묶음) 줄이 둘이면 시험이 실패한다."""
    rows = h.sql("SELECT hour_start, kind, path_group, count, ip_count, ip_top FROM security_counters ORDER BY hour_start")
    seen: set[tuple] = set()
    out = {}
    for hour, kind, group, count, ips, top in rows:
        assert (hour, kind, group) not in seen, f"같은 줄이 두 번 생겼다: {kind} {group}"
        seen.add((hour, kind, group))
        if hour == rows[0][0]:
            out[(kind, group)] = (count, ips, json.loads(top) if isinstance(top, str) else top)
    return out


def test_partial_flush_adds_only_what_is_new_and_never_twice(h: Harness) -> None:
    """5분마다 지금 시간 몫을 더해 쓴다: 몇 번을 써도 건수·IP 가 두 번 세어지지 않고, 줄도 하나뿐이다."""
    app = h.client.app
    clock = Clock(1_800_000_000 + 100)  # 어느 시간 한가운데
    c = SecurityCounters(h.settings.ip_hmac_key_bytes, clock)
    ka = lambda ip: keyed_hash(h.settings.ip_hmac_key_bytes, ip)  # noqa: E731

    def flush(counters: SecurityCounters = c) -> int:
        return h.call(counters.flush, app.state.sessionmaker, False)

    for _ in range(3):
        c.record("rate_limited", "/api/v1/learners", "198.51.100.1")
    c.record("rate_limited", "/api/v1/learners", "198.51.100.2")
    assert flush() == 2  # 끝나지 않은 시간인데도 바로 쓴다(rate_limited 한 줄 + all 한 줄)
    assert _lines(h)[("rate_limited", "/api/v1/learners")][:2] == (4, 2)
    assert flush() == 0  # 새로 센 것이 없으면 아무것도 안 한다
    assert _lines(h)[("all", "*")][:2] == (4, 2)

    clock.t += 300  # 5분 뒤
    for _ in range(2):
        c.record("rate_limited", "/api/v1/learners", "198.51.100.3")
    c.record("rate_limited", "/api/v1/learners", "198.51.100.1")
    assert flush() == 2
    lines = _lines(h)
    count, ips, top = lines[("rate_limited", "/api/v1/learners")]
    assert (count, ips) == (7, 3)  # 4 + 3 건, 서로 다른 IP 3개(.1 은 두 번 나와도 하나)
    assert top[0] == {"ip": ka("198.51.100.1"), "n": 4} and {e["ip"] for e in top} == {ka(f"198.51.100.{i}") for i in (1, 2, 3)}
    assert lines[("all", "*")][:2] == (7, 3)
    assert flush() == 0

    # 시간이 바뀌면 지난 시간은 메모리에서 빠지고(더 쓸 게 없다) 새 시간 줄이 따로 생긴다
    clock.t += 3600
    c.record("probe", "/actuator", "198.51.100.9")
    assert flush() == 2
    assert not any(hour < (clock.t // 3600) for hour in {m // 60 for m in c._minutes})  # 지난 시간 메모리 없음
    assert h.sql("SELECT count(*) FROM security_counters")[0][0] == 4

    # 재시작: 새 프로세스(빈 메모리)가 같은 시간에 센 것은 기존 줄에 더해진다(덮어쓰지도, 줄을 늘리지도 않는다)
    clock.t -= 3600
    c2 = SecurityCounters(h.settings.ip_hmac_key_bytes, clock)
    for _ in range(5):
        c2.record("rate_limited", "/api/v1/learners", "198.51.100.1")
    assert flush(c2) == 2
    count, ips, top = _lines(h)[("rate_limited", "/api/v1/learners")]
    assert count == 12 and top[0] == {"ip": ka("198.51.100.1"), "n": 9}
    c2.record("rate_limited", "/api/v1/learners", "198.51.100.1")
    assert flush(c2) == 2
    assert _lines(h)[("rate_limited", "/api/v1/learners")][0] == 13  # 같은 프로세스의 두 번째 쓰기는 새 1건만 더한다
    assert h.sql("SELECT count(*) FROM security_counters")[0][0] == 4


def test_failed_write_changes_nothing_and_the_retry_adds_once(h: Harness) -> None:
    app = h.client.app
    clock = Clock(1_800_000_000 + 100)
    c = SecurityCounters(h.settings.ip_hmac_key_bytes, clock)
    c.record("csrf", "/api/v1/x", "198.51.100.1")
    assert h.call(c.flush, app.state.sessionmaker, False) == 2
    c.record("csrf", "/api/v1/x", "198.51.100.1")
    try:
        h.call(c.flush, lambda: (_ for _ in ()).throw(RuntimeError("db down")), False)
        raise AssertionError("should raise")
    except RuntimeError:
        pass
    assert h.call(c.flush, app.state.sessionmaker, False) == 2
    assert _lines(h)[("csrf", "/api/v1/x")][0] == 2  # 실패한 사이에 센 1건은 한 번만 더해졌다


def test_flush_runs_every_five_minutes_on_the_clock(monkeypatch) -> None:
    """기본 간격 5분, 5분 경계 + 5초에 깨어난다(정각 모으기도 그 경계 중 하나)."""
    import asyncio

    assert Settings.model_fields["seclog_flush_s"].default == 300.0
    delays: list[float] = []

    async def fake_sleep(d: float) -> None:
        delays.append(d)
        raise asyncio.CancelledError

    monkeypatch.setattr(seclog.asyncio, "sleep", fake_sleep)
    c = SecurityCounters(KEY, Clock(1_800_000_000 - (1_800_000_000 % 300) + 120))  # 경계 뒤 120초
    try:
        asyncio.run(c.run(None, 300.0))  # type: ignore[arg-type]
    except asyncio.CancelledError:
        pass
    assert delays == [300 - 120 + 5]


def test_merge_top_swaps_my_share_and_keeps_the_other_processes() -> None:
    before = [{"ip": "a", "n": 4}, {"ip": "z", "n": 10}]  # 표: 내가 전에 더한 a=4 + 다른 프로세스 z=10
    mine_before = [{"ip": "a", "n": 4}]
    mine_now = [{"ip": "a", "n": 6}, {"ip": "b", "n": 1}]
    assert seclog._merge_top(before, mine_before, mine_now) == [
        {"ip": "z", "n": 10}, {"ip": "a", "n": 6}, {"ip": "b", "n": 1}
    ]
    assert seclog._merge_top(None, [], []) == []
    assert seclog._merge_top([{"ip": "a", "n": 1}], [{"ip": "gone", "n": 5}], []) == [{"ip": "a", "n": 1}]  # 0 밑으로 안 내려감


# -- 요청 경로: 엣지·핸들러에서 실제로 세는지 -------------------------------------------------------------------------
def _taken(h: Harness) -> dict[tuple[str, str], int]:
    c = h.client.app.state.seclog
    rows = SecurityCounters.rows_for(c.drain(final=True))
    return {(r.kind, r.path_group): r.count for r in rows if r.kind != ALL_KIND}


def test_edge_and_handlers_count_blocked_and_odd_requests(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(rules={"anon.default": (6, 0.001)})
    client = h.client
    # 없는 경로: 탐색 패턴은 probe, 그 밖은 notfound (정상 응답은 세지 않는다)
    assert client.get("/.env").status_code == 404
    assert client.get("/wp-login.php").status_code == 404
    assert client.get("/api/v1/nothing-here").status_code == 404
    assert client.get("/api/v1/health").status_code == 200
    # 한도 초과(엣지): 위 4번 + 2번 더 쓰면 burst 6 이 다 찬다
    client.get("/api/v1/health")
    client.get("/api/v1/health")
    assert client.get("/api/v1/health").status_code == 429
    got = _taken(h)
    assert got[("probe", "/.env")] == 1 and got[("probe", "/wp-*")] == 1
    assert got[("notfound", "other")] == 1
    assert got[("rate_limited", "/api/v1/health")] == 1
    assert ("probe", "/api/v1/health") not in got and not any(k == "probe" and g == "other" for k, g in got)


def _served_rows(served):  # noqa: ANN001
    return SecurityCounters.rows_for(served.app.api.state.seclog.drain(final=True))


def test_serve_py_404s_are_counted_like_the_api_ones(served) -> None:  # noqa: ANN001
    """사이트 루트의 탐색(/actuator 등)은 serve.py 가 직접 답한다 → API 와 같은 카운터·같은 분류(probe·notfound)로 센다."""
    served.app.api.state.seclog.drain(final=True)
    for path in (
        "/actuator", "/cgi-bin/test", "/xmlrpc.php", "/no-such-page",
        "/dev-tts/ffffffffffffffff.m4a",  # 정적 폴더 안의 없는 파일
        "/app-assets/other.json",  # 이름 검사에서 탈락
        "/app-assets/admin.php",
        "/api/v1/nothing-here",  # API 쪽 404: API 가 센다(두 곳에서 겹쳐 세지 않는다)
        "/api/v1/actuator",
    ):
        assert served.get(path).status_code == 404, path
    got = {(r.kind, r.path_group): r.count for r in _served_rows(served) if r.kind != ALL_KIND}
    assert got == {
        ("probe", "/actuator"): 2, ("probe", "/cgi-bin"): 1, ("probe", "/wp-*"): 1, ("probe", "/admin"): 1,
        ("notfound", "other"): 4,
    }


def test_serve_py_counts_neither_pages_nor_static_files_nor_the_plain_404_twice(served, tmp_path) -> None:  # noqa: ANN001
    served.app.api.state.seclog.drain(final=True)
    (tmp_path / "web" / "app.js").write_text("export{};", encoding="utf-8")
    assert served.get("/").status_code == 200  # 앱 첫 화면(index.html)
    assert served.get("/app").status_code == 200
    assert served.get("/app.js").status_code == 200  # 있는 정적 파일
    assert served.head("/app.js").status_code == 200
    assert served.get("/app-assets/manifest.json").status_code == 200
    assert served.get("/api/v1/health").status_code == 200
    assert served.post("/", content=b"").status_code == 405  # 허용하지 않는 방식은 탐색이 아니다
    assert _served_rows(served) == []


def test_serve_py_stores_the_audit_hmac_never_the_raw_ip_and_survives_a_broken_counter(served, monkeypatch) -> None:  # noqa: ANN001
    api = served.app.api
    api.state.seclog.drain(final=True)
    for _ in range(3):
        assert served.get("/actuator").status_code == 404
    rows = {(r.kind, r.path_group): r for r in _served_rows(served)}
    assert rows[("probe", "/actuator")].ip_top == [{"ip": keyed_hash(api.state.settings.ip_hmac_key_bytes, "testclient"), "n": 3}]
    assert "testclient" not in json.dumps([r.ip_top for r in rows.values()])

    def broken(*_a, **_k):
        raise RuntimeError("no")

    monkeypatch.setattr(api.state.seclog, "record", broken)
    assert served.get("/actuator").status_code == 404  # 세다가 터져도 응답은 그대로
    assert served.get("/").status_code == 200


def test_serve_py_static_429_is_counted_as_rate_limited(served) -> None:  # noqa: ANN001
    served.app.api.state.seclog.drain(final=True)
    burst = int(sys.modules["liplab_api.config"].DEFAULT_RATE_RULES["static.media"].burst)
    for _ in range(burst * 3):
        if served.get("/dev-tts/0123456789abcdef.m4a", headers={"Range": "bytes=0-0"}).status_code == 429:
            break
    else:
        raise AssertionError("한도에 안 걸렸다")
    got = {(r.kind, r.path_group): r.count for r in _served_rows(served) if r.kind != ALL_KIND}
    assert got.get(("rate_limited", "/dev-tts/0123456789abcdef.m4a"), 0) >= 1
    assert not any(k in ("probe", "notfound") for k, _ in got)


def test_csrf_origin_and_big_bodies_are_counted(h: Harness, user: User) -> None:
    h.client.app.state.seclog.drain(final=True)  # 가입 과정에서 쌓인 것은 비운다
    child = {"kind": "child", "displayName": "아이", "guardianConsent": True}
    assert user.post("/learners", child, csrf=False).status_code == 403  # 토큰 없음 → csrf
    assert user.post("/learners", child, origin="https://evil.example").status_code == 403  # 낯선 Origin → origin
    r = h.client.post(
        f"{API}/auth/login", json={"email": user.email, "password": "x"}, headers={"Origin": "https://evil.example"}
    )
    assert r.status_code == 403  # 낯선 Origin 의 로그인 시도 → origin
    big = b"x" * (h.settings.max_body_bytes + 1)
    assert user.request("POST", "/learners", content=big, headers={"Content-Type": "application/json"}).status_code == 413
    pre = h.client.options(
        f"{API}/learners", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"}
    )
    assert pre.status_code == 400  # CORS 가 막은 사전 요청 → origin
    got = _taken(h)
    assert got[("csrf", "/api/v1/learners")] == 1
    assert got[("origin", "/api/v1/learners")] == 2  # 낯선 Origin 의 POST 1 + 사전 요청 1
    assert got[("origin", "/api/v1/auth/login")] == 1
    assert got[("big", "/api/v1/learners")] == 1


def test_stored_ip_is_the_audit_hmac_and_the_raw_ip_is_nowhere(h: Harness, user: User) -> None:
    h.client.app.state.seclog.drain(final=True)
    c = h.client.app.state.seclog
    c._clock = lambda: time.time() - 2 * HOUR
    for _ in range(3):
        assert h.client.get("/.env").status_code == 404
    c._clock = time.time
    assert _flush(h) >= 2
    (top,) = [r[0] for r in h.sql("SELECT ip_top FROM security_counters WHERE kind = 'probe'")]
    top = json.loads(top) if isinstance(top, str) else top
    assert top == [{"ip": keyed_hash(h.settings.ip_hmac_key_bytes, "testclient"), "n": 3}]
    assert all("testclient" not in json.dumps(r) for r in h.sql("SELECT * FROM security_counters"))


def test_requests_still_answer_when_counting_breaks(h: Harness, monkeypatch) -> None:
    def broken(*_a, **_k):
        raise RuntimeError("no")

    monkeypatch.setattr(h.client.app.state.seclog, "_trim", broken)
    monkeypatch.setattr(seclog, "keyed_hash", broken)
    assert h.client.get("/.env").status_code == 404  # 세다가 터져도 응답은 그대로


def test_shutdown_writes_the_current_hour(harness_factory: Harness) -> None:
    h = harness_factory
    h.start()
    assert h.client.get("/.env").status_code == 404
    h.stop()
    rows = h.sql("SELECT kind, path_group, count FROM security_counters ORDER BY kind")
    assert ("probe", "/.env", 1) in rows and ("all", "*", 1) in rows


def test_retention_drops_old_counter_rows(h: Harness) -> None:
    now = datetime.now(UTC)
    old, new = now - timedelta(days=100), now - timedelta(days=1)
    for hour in (old, new):
        h.exec(
            "INSERT INTO security_counters (id, hour_start, kind, path_group, count, ip_count, ip_top, created_at) VALUES (?, ?, 'probe', '/.env', 1, 1, '[]', ?)",
            (uuid.uuid4().hex, hour.replace(tzinfo=None).isoformat(sep=" ", timespec="microseconds"), hour.replace(tzinfo=None).isoformat(sep=" ", timespec="microseconds")),
        )
    app = h.client.app
    out = h.call(prune_expired, app.state.sessionmaker, app.state.key_provider, app.state.audit, app.state.settings, None)
    assert out["security_counters"] == 1
    assert h.sql("SELECT count(*) FROM security_counters")[0][0] == 1


# -- 하루 요약 ----------------------------------------------------------------------------------------------------
def _row(hour: int, kind: str, group: str, count: int, ips: dict[str, int] | None = None, day: date = date(2026, 12, 16)):
    start = datetime(day.year, day.month, day.day, hour, tzinfo=UTC) - timedelta(hours=9)  # KST hour 시
    ips = ips or {}
    top = [{"ip": ip, "n": n} for ip, n in sorted(ips.items(), key=lambda kv: -kv[1])[:5]]
    return (start, kind, group, count, len(ips), top)


def _settings(**over) -> Settings:
    return Settings(_env_file=None, env="test", **over)


def test_digest_line_counts_by_kind_and_names_the_top_ip() -> None:
    ipa, ipb = "a1b2c3" + "0" * 58, "ffffff" + "0" * 58
    rows = [
        _row(3, "rate_limited", "/api/v1/x", 10, {ipa: 7, ipb: 3}),
        _row(3, ALL_KIND, "*", 12, {ipa: 8, ipb: 4}),
        _row(15, "probe", "/.env", 34, {ipb: 34}),
        _row(15, "csrf", "/api/v1/y", 1, {ipb: 1}),
        _row(15, ALL_KIND, "*", 35, {ipb: 35}),
    ]
    lines = summarize(rows, date(2026, 12, 16), _settings())
    assert lines == [
        "2026-12-16 rate_limited=10 csrf=1 origin=0 big=0 probe=34 notfound=0 ips_max_hour=2 top=ffffff(39)"
    ]
    assert summarize([], date(2026, 12, 16), _settings()) == [
        "2026-12-16 rate_limited=0 csrf=0 origin=0 big=0 probe=0 notfound=0 ips_max_hour=0 top=-"
    ]


def test_digest_alerts_past_the_baselines_only() -> None:
    many = {f"{i:064x}": 1 for i in range(250)}
    top = "00000a" + "0" * 58
    rows = [
        _row(14, "rate_limited", "/api/v1/x", 500, {top: 500}),  # 정확히 기준 = 넘는 것으로 센다(>=)
        _row(14, ALL_KIND, "*", 500, {top: 500}),
        _row(20, "rate_limited", "/api/v1/x", 499),  # 기준 아래
        _row(21, "csrf", "/api/v1/x", 250, many),
        _row(21, ALL_KIND, "*", 250, many),
        _row(22, "probe", "/wp-*", 200, {top: 200}),
        _row(22, ALL_KIND, "*", 200, {top: 200}),
    ]
    lines = summarize(rows, date(2026, 12, 16), _settings())
    alerts = [ln for ln in lines if ln.startswith("ALERT")]
    assert alerts == [
        "ALERT 2026-12-16 14h-KST rate_limited=500>=500 top=00000a(500)",
        "ALERT 2026-12-16 21h-KST ips=250>=200 top=000000(1)",
        "ALERT 2026-12-16 22h-KST probe=200>=200 top=00000a(200)",
    ]
    quiet = summarize(rows, date(2026, 12, 16), _settings(seclog_alert_rate_limited_per_hour=501, seclog_alert_ips_per_hour=251, seclog_alert_probe_per_hour=201))
    assert not [ln for ln in quiet if ln.startswith("ALERT")]


def test_digest_reads_the_kst_day_from_the_table(h: Harness) -> None:
    day = date(2026, 12, 16)
    lo, hi = day_bounds(day)
    assert hi - lo == timedelta(hours=24) and lo == datetime(2026, 12, 15, 15, tzinfo=UTC)
    for hour, n in ((lo - timedelta(hours=1), 100), (lo, 1), (hi - timedelta(hours=1), 2), (hi, 100)):  # 앞뒤 하루는 빠진다
        h.exec(
            "INSERT INTO security_counters (id, hour_start, kind, path_group, count, ip_count, ip_top, created_at) VALUES (?, ?, 'csrf', '/x', ?, 0, '[]', ?)",
            (uuid.uuid4().hex, hour.replace(tzinfo=None).isoformat(sep=" ", timespec="microseconds"), n, hour.replace(tzinfo=None).isoformat(sep=" ", timespec="microseconds")),
        )
    rows = h.call(load_rows, h.client.app.state.sessionmaker, day)
    lines = summarize(rows, day, h.settings)
    assert lines == ["2026-12-16 rate_limited=0 csrf=3 origin=0 big=0 probe=0 notfound=0 ips_max_hour=0 top=-"]
    assert default_day(datetime(2026, 12, 17, 0, 10, tzinfo=UTC) - timedelta(hours=9)) == date(2026, 12, 16)


def test_error_kinds() -> None:
    k = seclog.kind_for_error
    assert k(429, "RATE_LIMITED", None, None) == "rate_limited"
    assert k(429, "ACCOUNT_LOCKED", None, None) is None  # 로그인 잠금은 감사 기록이 따로 있다
    assert k(429, "RANK_DAILY_LIMIT", None, None) is None
    assert k(403, "CSRF_FAILED", "origin", None) == "origin"
    assert k(403, "CSRF_FAILED", "token", None) == "csrf"
    assert k(403, "CSRF_FAILED", "content-type", None) == "csrf"
    assert k(403, "CSRF_FAILED", None, "origin") == "origin"
    assert k(413, "PAYLOAD_TOO_LARGE", None, None) == "big"
    assert k(404, "NOT_FOUND", None, None) is None  # 자원이 없는 것(앱 규칙)은 세지 않는다


def test_digest_command_prints_ascii_lines(h: Harness, capsys) -> None:
    from liplab_api.tools.seclog import main

    top = "00000a" + "0" * 58
    start = datetime(2026, 12, 16, 14, tzinfo=UTC) - timedelta(hours=9)
    for kind, n in (("rate_limited", 600), ("all", 600)):
        h.exec(
            "INSERT INTO security_counters (id, hour_start, kind, path_group, count, ip_count, ip_top, created_at) VALUES (?, ?, ?, '*', ?, 1, ?, ?)",
            (uuid.uuid4().hex, start.replace(tzinfo=None).isoformat(sep=" ", timespec="microseconds"), kind, n,
             json.dumps([{"ip": top, "n": n}]), start.replace(tzinfo=None).isoformat(sep=" ", timespec="microseconds")),
        )
    assert main(["digest", "--day", "2026-12-16"], h.settings) == 0
    out = capsys.readouterr().out.splitlines()
    assert out[0] == "2026-12-16 rate_limited=600 csrf=0 origin=0 big=0 probe=0 notfound=0 ips_max_hour=1 top=00000a(600)"
    assert out[1] == "ALERT 2026-12-16 14h-KST rate_limited=600>=500 top=00000a(600)"
    assert all(line.isascii() for line in out)
