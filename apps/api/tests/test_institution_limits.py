"""Many people on one Wi-Fi (a school, a welfare centre): per-IP limits grow with the verified accounts behind the IP,
one account's flood stops at its own bucket, and the owner's institution list widens every per-IP base limit.
(task SEC, 2026-12-14; config.DEFAULT_IP_SHARES, security/ratelimit.py IpActivity · Institutions · ip_rule)"""
from __future__ import annotations

import os
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace

from conftest import API, Harness, User, make_settings

from liplab_api.config import RateRule
from liplab_api.security.ratelimit import Institutions, IpActivity, TokenBucketLimiter, ip_rule


def _age_accounts(h: Harness, days: int = 2) -> None:
    """Accounts older than a day count fully (a fresh sign-up counts 0.2)."""
    old = (datetime.now(UTC) - timedelta(days=days)).replace(tzinfo=None).isoformat(sep=" ")
    h.exec("UPDATE users SET created_at = ?", (old,))


def _class_of(h: Harness, n: int) -> list[User]:
    users = []
    for _ in range(n):
        u = User(h)
        assert u.signup().status_code == 201
        users.append(u)
    _age_accounts(h)
    for u in users:  # each one seen once on this IP (as the app's start does)
        assert u.get("/learners").status_code == 200
    return users


def _practice_round(u: User, lid: str) -> list[int]:
    """What one person's practice sends: today's screen, a review check, a practice-log save, a question record."""
    codes = [u.get(p).status_code for p in ("/app/version?platform=android&version=1.0.0", "/learners", "/me/entitlements",
                                            f"/learners/{lid}/progress", f"/learners/{lid}/homework", f"/learners/{lid}/review/due")]
    now = int(time.time() * 1000)
    session = {"id": os.urandom(8).hex(), "unit": "s-j-ch", "title": "기관 시험", "focus": "ㅅ·ㅈ", "startedAt": now - 60000,
               "endedAt": now, "effort": 3, "trials": [{"at": now - 30000, "contrast": "ㅅ·ㅈ·ㅊ", "options": ["사", "자", "차"],
                                                         "answer": "사", "picked": "사", "correct": True, "retest": False,
                                                         "hinted": False, "ms": 900, "voice": "f1"}]}
    codes.append(u.post(f"/learners/{lid}/practice-log", {"sessions": [session]}).status_code)
    att = {"v": 1, "id": os.urandom(8).hex(), "t": now, "kind": "listen", "itemId": "s-j-ch:1", "shown": "사", "answer": "사",
           "picked": "사", "ok": True}
    codes.append(u.post(f"/learners/{lid}/attempts", {"attempts": [att]}).status_code)
    return codes


def test_thirty_accounts_on_one_ip_practise_together_without_429(harness_factory: Harness) -> None:
    h = harness_factory
    h.start()  # production rules and shares (only sign-up/login are widened by the test settings)
    users = _class_of(h, 30)
    lids = {u.user_id: u.get("/learners").json()[0]["id"] for u in users}
    for u in users:
        assert u.post("/consents", {"kind": "health_data", "version": "2026-12", "granted": True, "learnerId": lids[u.user_id]}).status_code == 201
    seen: list[int] = []
    for _ in range(3):  # three rounds back to back: far denser than a real class
        for u in users:
            seen += _practice_round(u, lids[u.user_id])
    assert 429 not in seen, f"{seen.count(429)} of {len(seen)} limited"
    assert all(c < 500 for c in seen)
    # speaking: every child checks 3 sentences; the per-IP scoring net grows with the class (scorer is off in tests,
    # so the answer is "no score", never the limit)
    codes = [u.post(f"/learners/{lids[u.user_id]}/speaking/check?text=사과", content=b"RIFF", headers={"Content-Type": "audio/wav"}).status_code
             for u in users for _ in range(3)]
    assert 429 not in codes, [i for i, c in enumerate(codes) if c == 429][:5]


def test_one_account_flooding_is_limited_alone(harness_factory: Harness) -> None:
    h = harness_factory
    h.start()
    users = _class_of(h, 30)
    noisy, others = users[0], users[1:]
    flood = [noisy.get("/learners").status_code for _ in range(400)]
    assert 429 in flood, "the flooding account is limited"
    after = [u.get("/learners").status_code for u in others]
    assert after == [200] * len(others), after  # nobody else on the same IP is


def test_made_up_credentials_do_not_buy_a_bigger_limit(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(rules={"edge.ip": (50, 0.0001)})
    c = h.client
    codes = [c.get(f"{API}/learners", headers={"Authorization": f"Bearer fake-{i}"}).status_code for i in range(80)]
    assert codes.count(429) >= 25, "each fake token has its own bucket, but the IP ceiling holds"


def test_fresh_signups_count_less() -> None:
    clock = [0.0]
    act = IpActivity(window_s=900, new_age_s=86400, new_weight=0.2, clock=lambda: clock[0])
    now = datetime.now(UTC)
    for i in range(10):
        act.seen("198.51.100.7", f"new{i}", now - timedelta(minutes=5), now)
    for i in range(3):
        act.seen("198.51.100.7", f"old{i}", now - timedelta(days=30), now)
    assert abs(act.weight("198.51.100.7") - (10 * 0.2 + 3)) < 1e-9
    assert act.weight("203.0.113.1") == 0.0
    clock[0] = 901  # 15 minutes without being seen: no longer counts
    assert act.weight("198.51.100.7") == 0.0


def test_ip_rule_is_base_times_factor_plus_accounts_times_share(tmp_path: Path) -> None:
    f = tmp_path / "inst.txt"
    f.write_text("# 기관 목록\n198.51.100.0/24 10  # 복지관\n2001:db8::/48\nnot-an-ip 5\n", encoding="utf-8")
    settings = make_settings(tmp_path / "x.db", rate_limits={"s": RateRule(burst=10, per_sec=1)}, ip_shares={"s": RateRule(burst=2, per_sec=0.5)},
                             ip_share_max_accounts=5, institution_factor=20)
    act = IpActivity(900, 86400, 0.2)
    state = SimpleNamespace(ip_activity=act, institutions=Institutions(str(f), 20), limiter=TokenBucketLimiter({}))
    assert ip_rule(state, settings, "s", "203.0.113.9") == RateRule(burst=10, per_sec=1)  # nobody, not listed
    for i in range(8):
        act.seen("203.0.113.9", f"a{i}")
    assert ip_rule(state, settings, "s", "203.0.113.9") == RateRule(burst=10 + 5 * 2, per_sec=1 + 5 * 0.5)  # capped at 5
    assert ip_rule(state, settings, "s", "198.51.100.44") == RateRule(burst=100, per_sec=10)  # listed, factor 10
    assert ip_rule(state, settings, "s", "2001:db8:0:1::5") == RateRule(burst=200, per_sec=20)  # listed, default 20
    assert ip_rule(state, settings, "unknown", "198.51.100.44") is None


def test_institution_list_widens_the_anonymous_limit_without_restart(harness_factory: Harness, tmp_path: Path) -> None:
    f = tmp_path / "institutions.txt"
    h = harness_factory
    h.start(trusted_ip_header="x-test-ip", institution_ips_file=str(f), rules={"anon.default": (20, 0.0001)})
    get = lambda ip: h.client.get(f"{API}/nope", headers={"x-test-ip": ip}).status_code  # noqa: E731
    assert 429 in [get("198.51.100.7") for _ in range(25)]  # not listed: the fixed base
    f.write_text("198.51.100.0/24 5\n", encoding="utf-8")
    h.client.app.state.institutions._checked = -1e18  # the file is looked at every 30 s; don't wait in a test
    assert 429 not in [get("198.51.100.8") for _ in range(90)]  # listed: 20 x 5 = 100
    assert 429 in [get("203.0.113.5") for _ in range(25)]  # other networks unchanged
