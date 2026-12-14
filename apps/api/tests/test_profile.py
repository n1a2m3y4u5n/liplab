"""Learner + hearing profile API, the separate health-data consent, band estimation, sound checks."""
from __future__ import annotations

from conftest import Harness, User
from liplab_api.modules.adaptive.engine.bands import estimate_band


def test_default_profile(user: User) -> None:
    lid = user.learner_id()
    p = user.get(f"/learners/{lid}/hearing-profile").json()
    assert p["version"] == 0 and p["onboarded"] is False and p["band"] == 2 and p["bandName"] == "소리 구별"
    assert p["healthConsent"] is False and p["isChild"] is False and p["goals"] == [] and p["minutes"] == 10


def test_health_fields_need_separate_consent(user: User) -> None:
    lid = user.learner_id()
    base = {"onboarded": True, "minutes": 15, "reading": "fluent"}
    r = user.put(f"/learners/{lid}/hearing-profile", base)
    assert r.status_code == 200 and r.json()["version"] == 1  # no health fields: no consent needed
    # The onboarding answers 평소 듣기 / 이야기하는 방법 / 힘든 순간 hint at a hearing disability too (LEGAL 2026-12-14).
    for field, value in (("device", "ha-both"), ("onset", "recent"), ("memory", "yes"), ("ciActivated", "2024-01-02"),
                         ("audiogram", [{"hz": 500, "left": 40}]), ("selfRating", 3), ("comm", "speech"), ("goals", ["phone"])):
        r = user.put(f"/learners/{lid}/hearing-profile", {**base, field: value})
        assert r.status_code == 403 and r.json()["code"] == "CONSENT_REQUIRED" and r.json()["consent"] == "health_data", field
    user.grant("health_data", lid)
    r = user.put(f"/learners/{lid}/hearing-profile", {**base, "device": "ha-both", "audiogram": [{"hz": 500, "left": 40}],
                                                       "comm": "speech", "selfRating": 3, "goals": ["phone"]})
    assert r.status_code == 200
    body = r.json()
    assert body["healthConsent"] is True and body["device"] == "ha-both" and body["version"] == 2

    # Withdrawing the consent removes the health fields (and older versions that held them).
    user.grant("health_data", lid, granted=False)
    after = user.get(f"/learners/{lid}/hearing-profile").json()
    assert after["device"] is None and after["audiogram"] is None and after["comm"] is None and after["selfRating"] is None
    assert after["goals"] == [] and after["minutes"] == 15 and after["reading"] == "fluent"  # the rest stays
    assert after["healthConsent"] is False


def test_band_matches_estimate_band(user: User) -> None:
    lid = user.learner_id()
    user.grant("health_data", lid)
    cases = [
        {"comm": "sign"},
        {"comm": "speech", "selfRating": 5, "check": {"detected": 6, "discrimination": 0.9, "words": 0.85}},
        {"comm": "speech", "selfRating": 4, "check": {"detected": 6, "discrimination": 0.7, "words": 0.6}},
        {"comm": "both", "selfRating": 2},
        {"comm": "text", "check": {"detected": 3, "discrimination": 0.4}},
    ]
    for c in cases:
        r = user.put(f"/learners/{lid}/hearing-profile", c)
        assert r.status_code == 200, r.text
        payload = {"comm": c.get("comm"), "selfRating": c.get("selfRating"),
                   "check": {"detected": None, "discrimination": None, "words": None, **c.get("check", {})}}
        assert r.json()["band"] == estimate_band(payload), c


def test_sound_checks_update_band(user: User) -> None:
    lid = user.learner_id()
    user.grant("health_data", lid)
    user.put(f"/learners/{lid}/hearing-profile", {"comm": "speech", "selfRating": 5})
    r = user.post(f"/learners/{lid}/sound-checks", {"kind": "ling6", "detected": 6, "highDetected": True, "falseAlarms": 0})
    assert r.status_code == 201
    r = user.post(f"/learners/{lid}/sound-checks", {"kind": "ax", "correct": 9, "total": 10})
    r = user.post(f"/learners/{lid}/sound-checks", {"kind": "words", "correct": 6, "total": 10})
    assert r.status_code == 201 and r.json()["band"] == 3
    prof = user.get(f"/learners/{lid}/hearing-profile").json()
    assert prof["check"]["detected"] == 6 and prof["check"]["words"] == 0.6 and prof["check"]["doneAt"]
    assert [c["kind"] for c in user.get(f"/learners/{lid}/sound-checks").json()] == ["words", "ax", "ling6"]
    bad = user.post(f"/learners/{lid}/sound-checks", {"kind": "words", "correct": 11, "total": 10})
    assert bad.status_code == 422
    bad = user.post(f"/learners/{lid}/sound-checks", {"kind": "din"})
    assert bad.status_code == 422


def test_validation(user: User) -> None:
    lid = user.learner_id()
    for body in ({"comm": "telepathy"}, {"audiogram": [{"hz": 1234, "left": 10}]}, {"goals": ["phone", "phone"]},
                 {"minutes": 7}, {"unknownField": 1}, {"selfRating": 9}):
        r = user.put(f"/learners/{lid}/hearing-profile", body)
        assert r.status_code == 422, body


def test_child_profile_reads_are_audited(h: Harness, user: User) -> None:
    child = user.post("/learners", {"kind": "child", "displayName": "아이", "guardianConsent": True}).json()["id"]
    p = user.get(f"/learners/{child}/hearing-profile").json()
    assert p["isChild"] is True
    assert ("hearing.read",) in h.sql("SELECT action FROM audit_log")


def test_learner_update_and_settings(user: User) -> None:
    lid = user.learner_id()
    r = user.patch(f"/learners/{lid}", {"displayName": "새이름", "settings": {"lipsHints": False, "textSize": 1.2}})
    assert r.status_code == 200 and r.json()["settings"] == {"lipsHints": False, "textSize": 1.2}
    assert user.patch(f"/learners/{lid}", {"settings": {"bad key!": 1}}).status_code == 422


def test_consent_scope_validation(user: User) -> None:
    assert user.post("/consents", {"kind": "health_data", "version": "1", "granted": True}).status_code == 422
    r = user.post("/consents", {"kind": "terms", "version": "1", "granted": True, "learnerId": user.learner_id()})
    assert r.status_code == 422
    assert user.post("/consents", {"kind": "research", "version": "1", "granted": "yes", "learnerId": user.learner_id()}).status_code == 422
