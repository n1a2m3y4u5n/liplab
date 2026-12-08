from __future__ import annotations

from conftest import PASSWORD, Harness, User


def test_signup_sets_cookie_and_csrf(h: Harness) -> None:
    u = User(h)
    r = u.signup(displayName="민지")
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["user"]["email"] == u.email and body["user"]["status"] == "active"
    assert body["csrfToken"] and body["token"] is None  # web: token only in the cookie
    cookie = r.headers["set-cookie"]
    assert cookie.startswith("__Host-lp_sid=") and "HttpOnly" in cookie and "Secure" in cookie and "SameSite=lax" in cookie
    assert "Path=/" in cookie and "Domain" not in cookie

    me = u.get("/auth/session")
    assert me.status_code == 200 and me.json()["csrfToken"] == u.csrf
    learners = u.get("/learners").json()
    assert [(x["kind"], x["displayName"]) for x in learners] == [("self", "민지")]
    consents = {c["kind"] for c in u.get("/consents").json()}
    assert consents == {"terms", "privacy"}


def test_password_hash_is_argon2id_and_token_is_not_stored(h: Harness, user: User) -> None:
    (pw_hash,) = h.sql("SELECT password_hash FROM users")[0]
    assert pw_hash.startswith("$argon2id$")
    token = user.jar.get("__Host-lp_sid")
    assert token and token.encode() not in h.raw_bytes()


def test_duplicate_email_and_weak_password(h: Harness, user: User) -> None:
    again = User(h, email=user.email.upper())  # blind index is case-insensitive
    r = again.signup()
    assert r.status_code == 409 and r.json()["code"] == "EMAIL_UNAVAILABLE"
    for bad in ("short", "password123", "aaaaaaaaaaaa", "user-weak@example.com"):
        r = User(h, email="user-weak@example.com").signup(password=bad)
        assert r.status_code == 422 and r.json()["code"] == "WEAK_PASSWORD", (bad, r.text)


def test_terms_must_be_accepted(h: Harness) -> None:
    r = User(h).request("POST", "/auth/signup", json={"email": "a@example.com", "password": PASSWORD, "acceptTerms": False})
    assert r.status_code == 422 and r.json()["code"] == "VALIDATION_FAILED"
    assert PASSWORD not in r.text  # validation errors never echo input


def test_login_logout_and_wrong_password(h: Harness, user: User) -> None:
    other = User(h, email=user.email)
    r = other.login(password="wrong-password-xyz")
    assert r.status_code == 401 and r.json()["code"] == "INVALID_CREDENTIALS"
    r = User(h, email="nobody@example.com").login()
    assert r.status_code == 401 and r.json()["code"] == "INVALID_CREDENTIALS"
    assert other.login().status_code == 200
    assert other.post("/auth/logout").status_code == 200
    assert other.get("/auth/session").status_code == 401
    assert user.get("/auth/session").status_code == 200  # other sessions unaffected


def test_problem_json_shape(h: Harness) -> None:
    r = User(h).get("/auth/session")
    assert r.status_code == 401
    assert r.headers["content-type"].startswith("application/problem+json")
    body = r.json()
    assert body["code"] == "UNAUTHENTICATED" and body["type"] == "/problems/unauthenticated" and body["status"] == 401
    assert body["request_id"] == r.headers["x-request-id"]  # 05 §3.2 shape


def test_session_limit_keeps_newest_five(h: Harness, user: User) -> None:
    phones = [User(h, email=user.email, client_kind="ios") for _ in range(6)]
    for p in phones:
        assert p.login().status_code == 200
    # 1 web + 6 native logins, at most 5 live: the two oldest (web, first phone) were revoked.
    assert user.get("/auth/session").status_code == 401
    assert phones[0].get("/auth/session").status_code == 401
    live = phones[-1].get("/auth/sessions").json()
    assert len(live) == 5 and sum(s["current"] for s in live) == 1


def test_logout_all_and_revoke_one(h: Harness, user: User) -> None:
    phone = User(h, email=user.email, client_kind="android")
    assert phone.login().status_code == 200
    sessions = user.get("/auth/sessions").json()
    phone_session = next(s for s in sessions if s["client"] == "android")
    assert user.delete(f"/auth/sessions/{phone_session['id']}").status_code == 200
    assert phone.get("/auth/session").status_code == 401
    assert phone.login().status_code == 200
    assert phone.post("/auth/logout-all").status_code == 200
    assert phone.get("/auth/session").status_code == 401
    assert user.get("/auth/session").status_code == 401


def test_bearer_only_for_native_sessions(h: Harness, user: User) -> None:
    native = User(h, email=user.email, client_kind="ios")
    r = native.login()
    assert r.status_code == 200 and r.json()["token"] and r.json()["csrfToken"] is None
    assert "set-cookie" not in r.headers
    # Bearer needs no CSRF header and no Origin.
    assert native.post("/learners", {"kind": "child", "displayName": "아이", "guardianConsent": True}, origin=None).status_code == 201

    # A web session token is never accepted as a Bearer token …
    web_token = user.jar.get("__Host-lp_sid")
    stolen = User(h)
    stolen.token = web_token
    assert stolen.get("/auth/session").status_code == 401
    # … and a native token is never accepted as a cookie.
    sneaky = User(h)
    sneaky.jar.set("__Host-lp_sid", native.token, domain="testserver")
    assert sneaky.get("/auth/session").status_code == 401
    bad = User(h)
    bad.token = "x"
    assert bad.request("GET", "/auth/session", headers={"Authorization": "Basic abc"}).status_code == 401


def test_idle_and_absolute_expiry(h: Harness, user: User) -> None:
    assert h.exec("UPDATE auth_sessions SET idle_expires_at = '2000-01-01 00:00:00.000000'") == 1
    assert user.get("/auth/session").status_code == 401
    assert user.login().status_code == 200
    assert h.exec("UPDATE auth_sessions SET expires_at = '2000-01-01 00:00:00.000000' WHERE revoked_at IS NULL") == 2  # the idle-expired one is not revoked, just dead
    assert user.get("/auth/session").status_code == 401


def test_guardian_has_no_self_learner_until_added(h: Harness) -> None:
    g = User(h)
    assert g.signup(kind="guardian").status_code == 201
    assert g.get("/learners").json() == []
    r = g.post("/learners", {"kind": "child", "displayName": "하늘"})
    assert r.status_code == 403 and r.json()["code"] == "CONSENT_REQUIRED"
    r = g.post("/learners", {"kind": "child", "displayName": "하늘", "guardianConsent": True})
    assert r.status_code == 201
    child = r.json()["id"]
    kinds = {(c["kind"], c["learnerId"]) for c in g.get("/consents").json()}
    assert ("guardian_child", child) in kinds
    assert g.post("/learners", {"kind": "self", "displayName": "보호자"}).status_code == 201
    r = g.post("/learners", {"kind": "self", "displayName": "또"})
    assert r.status_code == 409 and r.json()["code"] == "LEARNER_LIMIT"


def test_other_accounts_learners_are_404(h: Harness, user: User) -> None:
    other = User(h)
    other.signup()
    lid = user.learner_id()
    for path in (f"/learners/{lid}", f"/learners/{lid}/hearing-profile", f"/learners/{lid}/progress"):
        r = other.get(path)
        assert r.status_code == 404 and r.json()["code"] == "NOT_FOUND", path
    assert other.post(f"/learners/{lid}/sessions", {}).status_code == 404
