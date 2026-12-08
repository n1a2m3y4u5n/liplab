"""06-monetization: beta_all_free, server-side require_entitlement, always-free features, would-block counters."""
from __future__ import annotations

from datetime import timedelta

from fastapi.routing import APIRoute

from conftest import Harness, User
from liplab_api.ids import utcnow
from liplab_api.modules.entitlements.keys import ALL_KEYS, ALWAYS_FREE, BASIC, everything
from liplab_api.modules.entitlements.service import end_beta, resolve


def _finish_one(u: User, lid: str) -> None:
    s = u.post(f"/learners/{lid}/sessions", {})
    assert s.status_code == 201, s.text
    assert u.post(f"/learners/{lid}/sessions/{s.json()['id']}/finish", {}).status_code == 200


def test_beta_unlocks_everything(user: User) -> None:
    r = user.get("/me/entitlements")
    assert r.status_code == 200
    body = r.json()
    assert body["betaAllFree"] is True and set(body["entitlements"]) == set(ALL_KEYS)
    assert all(v["unlocked"] for v in body["entitlements"].values())
    assert body["entitlements"]["practice.daily_sessions"]["limit"] is None  # unlimited
    assert body["cacheSeconds"] == 60 and set(body["alwaysFree"]) == set(ALWAYS_FREE)


def test_beta_records_would_block(h: Harness, user: User) -> None:
    lid = user.learner_id()
    _finish_one(user, lid)
    _finish_one(user, lid)  # second daily session today: basic would have blocked it
    s = user.post(f"/learners/{lid}/sessions", {"kind": "free", "sets": ["vowel.a-i-u"]})
    assert s.status_code == 201
    rows = dict(((f, n) for f, n in h.sql("SELECT feature, n FROM entitlement_would_block")))
    assert rows == {"practice.daily_sessions": 1, "practice.free_choice": 1}


def test_basic_plan_after_beta(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(beta_all_free=False)
    u = User(h)
    u.signup()
    lid = u.learner_id()
    body = u.get("/me/entitlements").json()
    assert body["betaAllFree"] is False and body["plans"] == ["basic"]
    assert body["entitlements"]["practice.free_choice"] == {"unlocked": False, "limit": None}
    assert body["entitlements"]["practice.daily_sessions"] == {"unlocked": True, "limit": 1}

    r = u.post(f"/learners/{lid}/sessions", {"kind": "free", "sets": ["vowel.a-i-u"]})
    assert r.status_code == 403 and r.json()["code"] == "ENTITLEMENT_REQUIRED" and r.json()["feature"] == "practice.free_choice"
    _finish_one(u, lid)
    r = u.post(f"/learners/{lid}/sessions", {})
    assert r.status_code == 403 and r.json()["code"] == "QUOTA_EXCEEDED" and r.json()["limit"] == 1
    r = u.post("/learners", {"kind": "child", "displayName": "아이", "guardianConsent": True})
    assert r.status_code == 403 and r.json()["feature"] == "profiles.max_learners"

    # Always-free features keep working on the basic plan.
    assert u.put(f"/learners/{lid}/hearing-profile", {"comm": "speech"}).status_code == 200
    assert u.post(f"/learners/{lid}/sound-checks", {"kind": "ling6", "detected": 6}).status_code == 201
    assert u.get(f"/learners/{lid}/review/due").status_code == 200
    assert u.get(f"/learners/{lid}/progress").status_code == 200
    assert u.post("/me/export").status_code == 200


def test_paid_grant_unlocks(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(beta_all_free=False)
    u = User(h)
    u.signup()
    h.exec(
        "INSERT INTO entitlement_grants (id, user_id, plan, source, status, starts_at, ends_at, created_at, updated_at) "
        "VALUES (?, ?, 'plus', 'coupon', 'active', '2000-01-01 00:00:00.000000', NULL, '2000-01-01 00:00:00.000000', "
        "'2000-01-01 00:00:00.000000')",
        ("0" * 31 + "1", u.user_id.replace("-", "")),
    )
    body = u.get("/me/entitlements").json()
    assert body["plans"] == ["plus"] and body["sources"] == ["coupon"]  # "basic" is implied when nothing else applies
    assert body["entitlements"]["practice.free_choice"]["unlocked"] is True
    assert body["entitlements"]["profiles.max_learners"]["limit"] == 1  # plus adds nothing here


def test_end_beta_grace(h: Harness, user: User) -> None:
    app = h.client.app

    async def finish_beta() -> int:
        async with app.state.sessionmaker() as db:
            return await end_beta(db)

    assert h.call(finish_beta) == 1
    body = user.get("/me/entitlements").json()
    assert body["betaAllFree"] is False and "beta" in body["plans"] and body["sources"] == ["beta_grace"]
    assert all(v["unlocked"] for v in body["entitlements"].values())

    async def later():
        async with app.state.sessionmaker() as db:
            return await resolve(db, __import__("uuid").UUID(user.user_id), utcnow() + timedelta(days=31))

    r = h.call(later)
    assert r.values == BASIC and not r.beta


def test_beta_values_are_the_most_generous() -> None:
    e = everything()
    assert e["practice.daily_sessions"] is None and e["practice.free_choice"] is True
    assert e["profiles.max_learners"] >= 4 and e["speaking.precise_scores_per_day"] >= 300


def _entitlement_keys(dependant) -> set[str]:
    keys: set[str] = set()
    for dep in dependant.dependencies:
        key = getattr(dep.call, "liplab_entitlement", None)
        if key:
            keys.add(key)
        keys |= _entitlement_keys(dep)
    return keys


# 06 §1.1: sign-in, privacy rights, the hearing profile and sound checks, review, progress and finishing a session
# are never behind a paywall.
ALWAYS_FREE_ROUTES = (
    "/auth/", "/consents", "/me/export", "/me", "/health", "/me/entitlements",
    "/learners/{learner_id}/hearing-profile", "/learners/{learner_id}/sound-checks",
    "/learners/{learner_id}/review/", "/learners/{learner_id}/progress",
    "/learners/{learner_id}/sessions/{session_id}", "/learners/{learner_id}/sessions/active",
    "/learners/{learner_id}/practice-log",  # backing up your own practice is never paid (decision 0006)
    # Controlling who sees your data is never paid (decision 0010): codes, approving, changing scopes, cutting.
    "/learners/{learner_id}/sharing", "/learners/{learner_id}/link-codes", "/learners/{learner_id}/links/",
    # Doing homework is always free (06 §1.1 homework.do); so is declining or hiding it.
    "/learners/{learner_id}/homework",
)


def _all_routes(routes) -> list[APIRoute]:
    out: list[APIRoute] = []
    for r in routes:
        if isinstance(r, APIRoute):
            out.append(r)
        elif getattr(r, "original_router", None) is not None:  # FastAPI ≥ 0.16x keeps included routers nested
            out.extend(_all_routes(r.original_router.routes))
        elif getattr(r, "routes", None):
            out.extend(_all_routes(r.routes))
    return out


def test_always_free_routes_have_no_entitlement_dependency(h: Harness) -> None:
    routes = _all_routes(h.client.app.routes)
    assert len(routes) >= 30
    checked = 0
    for route in routes:
        if any(route.path.startswith(p) for p in ALWAYS_FREE_ROUTES):
            assert not _entitlement_keys(route.dependant), route.path
            checked += 1
    assert checked >= 20
