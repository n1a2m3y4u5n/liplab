"""OAuth 2.0 social login (Kakao, Naver, Google, Apple), PKCE, signed state, linking, and dev test provider."""
from __future__ import annotations

from urllib.parse import parse_qs, urlparse

import pytest

from conftest import ORIGIN, Harness, User, make_settings
from liplab_api.modules.auth.oauth import OAuthUserInfo, pkce_s256

PROD_ORIGINS = {"cors_origins": ["https://app.example.kr"], "same_origins": ["https://api.example.kr"], "public_base_url": "https://api.example.kr"}


def _dev_harness(harness_factory: Harness, **over) -> Harness:
    harness_factory.start(make_settings(harness_factory.db_path, env="dev", oauth_dev_provider=True, **over))
    return harness_factory


def _dev_approve(user: User, provider: str, state: str, challenge: str, *, email: str, name: str, subject: str):
    r = user.request(
        "POST",
        f"/auth/oauth/dev/{provider}/approve",
        content=(
            f"state={state}&code_challenge={challenge}&code_challenge_method=S256"
            f"&email={email}&display_name={name}&subject={subject}"
        ).encode("utf-8"),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        follow_redirects=False,
    )
    assert r.status_code == 303, r.text
    loc = r.headers["location"]
    qs = parse_qs(urlparse(loc).query)
    return qs["code"][0], qs["state"][0]


def test_dev_provider_only_allowed_in_dev(tmp_path) -> None:
    with pytest.raises(RuntimeError, match="LIPLAB_OAUTH_DEV_PROVIDER"):
        make_settings(tmp_path / "p.db", env="prod", oauth_dev_provider=True, **PROD_ORIGINS).validate_runtime()
    with pytest.raises(RuntimeError, match="LIPLAB_OAUTH_DEV_PROVIDER"):
        make_settings(tmp_path / "t.db", env="test", oauth_dev_provider=True).validate_runtime()
    with pytest.raises(RuntimeError, match="placeholder"):
        make_settings(
            tmp_path / "p2.db", env="prod", oauth_kakao_client_secret="placeholder-secret", **PROD_ORIGINS
        ).validate_runtime()
    make_settings(tmp_path / "d.db", env="dev", oauth_dev_provider=True).validate_runtime()


def test_providers_endpoint_disabled_in_test_and_enabled_in_dev(h: Harness, harness_factory: Harness) -> None:
    r = User(h).get("/auth/providers")
    assert r.status_code == 200
    body = r.json()
    assert body["devProviderEnabled"] is False
    assert all(p["enabled"] is False and p["mode"] == "disabled" for p in body["providers"])
    assert User(h).get("/auth/oauth/dev/kakao/authorize?state=x&code_challenge=y").status_code == 404

    dh = _dev_harness(harness_factory)
    r2 = User(dh).get("/auth/providers")
    assert r2.status_code == 200
    body2 = r2.json()
    assert body2["devProviderEnabled"] is True
    assert [p["id"] for p in body2["providers"]] == ["kakao", "naver", "google", "apple"]
    assert all(p["enabled"] is True and p["mode"] == "dev" for p in body2["providers"])


def test_dev_oauth_full_flow_signup_repeat_login_export_and_delete(harness_factory: Harness) -> None:
    dh = _dev_harness(harness_factory)
    u = User(dh)
    start = u.post("/auth/oauth/kakao/start", {"mode": "login", "next": "/rank"})
    assert start.status_code == 200, start.text
    sdata = start.json()
    assert sdata["authorizeUrl"].startswith("/api/v1/auth/oauth/dev/kakao/authorize?")

    # Dev authorize page clearly declares it is a dev test screen and uses no inline scripts/styles.
    page = u.request("GET", sdata["authorizeUrl"].removeprefix("/api/v1"))
    assert page.status_code == 200
    assert "개발용 시험 로그인" in page.text
    assert "<script" not in page.text.lower()

    code, state = _dev_approve(
        u, "kakao", sdata["state"], sdata["codeChallenge"],
        email="kakao-tester@example.test", name="민수", subject="kakao-sub-777",
    )
    cb = u.get(f"/auth/oauth/kakao/callback?code={code}&state={state}")
    assert cb.status_code == 201, cb.text
    u._take(cb)
    assert cb.json()["user"]["email"] == "kakao-tester@example.test"
    assert cb.json()["user"]["displayName"] == "민수"
    assert cb.json()["user"]["hasPassword"] is False
    first_uid = cb.json()["user"]["id"]

    # DB raw bytes never store plaintext email or provider subject.
    raw = dh.raw_bytes()
    assert b"kakao-tester@example.test" not in raw
    assert b"kakao-sub-777" not in raw

    # Social-only account cannot log in with password.
    assert User(dh, email="kakao-tester@example.test").login(password="any-password-123").status_code == 401

    # Export includes auth_identities decrypted without subject_bidx.
    exp = u.post("/me/export")
    assert exp.status_code == 200
    identities = exp.json()["auth_identities"]
    assert len(identities) == 1 and identities[0]["provider"] == "kakao"
    assert identities[0]["email"] == "kakao-tester@example.test"
    assert "subject_bidx" not in identities[0]

    # Logout and login again via Kakao -> resolves to the SAME user.
    assert u.post("/auth/logout").status_code == 200
    s2 = u.post("/auth/oauth/kakao/start", {"mode": "login"}).json()
    code2, state2 = _dev_approve(
        u, "kakao", s2["state"], s2["codeChallenge"],
        email="kakao-tester@example.test", name="민수", subject="kakao-sub-777",
    )
    cb2 = u.get(f"/auth/oauth/kakao/callback?code={code2}&state={state2}")
    assert cb2.status_code == 200, cb2.text
    u._take(cb2)
    assert cb2.json()["user"]["id"] == first_uid

    # Social-only user can delete account by confirming email (wrong email refused).
    assert u.delete("/me", {"confirmEmail": "wrong@example.test"}).status_code == 403
    assert u.delete("/me", {"confirmEmail": "kakao-tester@example.test"}).status_code == 202


def test_oauth_state_forged_reused_expired_wrong_provider_and_nonce(harness_factory: Harness) -> None:
    dh = _dev_harness(harness_factory)
    u = User(dh)

    # 1. Forged state & non-ASCII state (must return 400, never 500)
    r_forged = u.get("/auth/oauth/kakao/callback?code=abc&state=forged.state.value.123.sig")
    assert r_forged.status_code == 400 and r_forged.json()["code"] == "OAUTH_STATE_INVALID"
    r_non_ascii = u.get("/auth/oauth/kakao/callback?code=abc&state=한글상태.위조")
    assert r_non_ascii.status_code == 400 and r_non_ascii.json()["code"] == "OAUTH_STATE_INVALID"

    # 2. Provider mismatch (kakao state sent to google callback)
    s = u.post("/auth/oauth/kakao/start", {"mode": "login"}).json()
    r_prov = u.get(f"/auth/oauth/google/callback?code=abc&state={s['state']}")
    assert r_prov.status_code == 400 and r_prov.json()["code"] == "OAUTH_STATE_INVALID"

    # 3. Missing browser nonce cookie (different browser tries to complete state)
    other_browser = User(dh)
    r_nonce = other_browser.get(f"/auth/oauth/kakao/callback?code=abc&state={s['state']}")
    assert r_nonce.status_code == 400 and r_nonce.json()["code"] == "OAUTH_STATE_INVALID"

    # 4. Valid completion, then REUSE of same state must fail with OAUTH_STATE_REUSED
    code, state = _dev_approve(
        u, "kakao", s["state"], s["codeChallenge"],
        email="reuse@example.test", name="재사용", subject="sub-reuse",
    )
    assert u.get(f"/auth/oauth/kakao/callback?code={code}&state={state}").status_code == 201
    r_reuse = u.get(f"/auth/oauth/kakao/callback?code={code}&state={state}")
    assert r_reuse.status_code == 400 and r_reuse.json()["code"] == "OAUTH_STATE_REUSED"

    # 5. Expired state (10-minute TTL elapsed)
    s_exp = u.post("/auth/oauth/google/start", {"mode": "login"}).json()
    assert dh.exec("UPDATE oauth_states SET expires_at = '2000-01-01 00:00:00.000000' WHERE used_at IS NULL") == 1
    r_exp = u.get(f"/auth/oauth/google/callback?code=abc&state={s_exp['state']}")
    assert r_exp.status_code == 400 and r_exp.json()["code"] == "OAUTH_STATE_EXPIRED"


def test_oauth_pkce_mismatch_rejected(harness_factory: Harness) -> None:
    dh = _dev_harness(harness_factory)
    u = User(dh)
    s = u.post("/auth/oauth/google/start", {"mode": "login"}).json()
    # Approve with a tampered code_challenge (doesn't match server's code_verifier)
    wrong_challenge = pkce_s256("completely-different-verifier-string-12345")
    code, state = _dev_approve(
        u, "google", s["state"], wrong_challenge,
        email="pkce@example.test", name="검증", subject="sub-pkce",
    )
    r = u.get(f"/auth/oauth/google/callback?code={code}&state={state}")
    assert r.status_code == 400 and r.json()["code"] == "OAUTH_PKCE_MISMATCH"


def test_same_email_not_auto_merged_then_login_and_link(harness_factory: Harness) -> None:
    dh = _dev_harness(harness_factory)
    existing = User(dh, email="same@example.com")
    assert existing.signup(displayName="기존회원").status_code == 201

    # Fresh browser tries Kakao login with the SAME email -> refused (NO auto-merge!)
    visitor = User(dh)
    s1 = visitor.post("/auth/oauth/kakao/start", {"mode": "login"}).json()
    code1, state1 = _dev_approve(
        visitor, "kakao", s1["state"], s1["codeChallenge"],
        email="same@example.com", name="카카오회원", subject="sub-same-1",
    )
    r_conflict = visitor.get(f"/auth/oauth/kakao/callback?code={code1}&state={state1}")
    assert r_conflict.status_code == 409 and r_conflict.json()["code"] == "OAUTH_EMAIL_EXISTS"
    assert visitor.get("/auth/session").status_code == 401  # NOT logged in

    # Browser HTML accept gets safe redirect to login-then-link screen without email in URL
    s2 = visitor.post("/auth/oauth/kakao/start", {"mode": "login", "next": "/rank"}).json()
    code2, state2 = _dev_approve(
        visitor, "kakao", s2["state"], s2["codeChallenge"],
        email="same@example.com", name="카카오회원", subject="sub-same-1",
    )
    r_html = visitor.get(
        f"/auth/oauth/kakao/callback?code={code2}&state={state2}",
        headers={"Accept": "text/html"},
        follow_redirects=False,
    )
    assert r_html.status_code == 303
    loc = r_html.headers["location"]
    assert "#/auth/email?" in loc and "reason=link_existing" in loc and "same@example.com" not in loc

    # Existing user explicitly links Kakao (requires auth + CSRF)
    assert visitor.post("/auth/oauth/kakao/start", {"mode": "link"}).status_code == 401
    assert existing.post("/auth/oauth/kakao/start", {"mode": "link"}, csrf=False).status_code == 403

    s_link = existing.post("/auth/oauth/kakao/start", {"mode": "link"}).json()
    code3, state3 = _dev_approve(
        existing, "kakao", s_link["state"], s_link["codeChallenge"],
        email="same@example.com", name="카카오회원", subject="sub-same-1",
    )
    r_linked = existing.get(f"/auth/oauth/kakao/callback?code={code3}&state={state3}")
    assert r_linked.status_code == 200, r_linked.text

    # Another account cannot steal the same Kakao identity
    other = User(dh)
    assert other.signup().status_code == 201
    s_steal = other.post("/auth/oauth/kakao/start", {"mode": "link"}).json()
    code4, state4 = _dev_approve(
        other, "kakao", s_steal["state"], s_steal["codeChallenge"],
        email="same@example.com", name="도용", subject="sub-same-1",
    )
    r_steal = other.get(f"/auth/oauth/kakao/callback?code={code4}&state={state4}")
    assert r_steal.status_code == 409 and r_steal.json()["code"] == "IDENTITY_IN_USE"

    # Now visitor logging in with Kakao logs directly into existing account!
    s_login = visitor.post("/auth/oauth/kakao/start", {"mode": "login"}).json()
    code5, state5 = _dev_approve(
        visitor, "kakao", s_login["state"], s_login["codeChallenge"],
        email="same@example.com", name="카카오회원", subject="sub-same-1",
    )
    r_ok = visitor.get(f"/auth/oauth/kakao/callback?code={code5}&state={state5}")
    assert r_ok.status_code == 200 and r_ok.json()["user"]["id"] == existing.user_id


def test_unlink_identity_and_last_login_method_forbidden(harness_factory: Harness) -> None:
    dh = _dev_harness(harness_factory)
    # 1. Social-only user (no password)
    u = User(dh)
    s1 = u.post("/auth/oauth/kakao/start", {"mode": "login"}).json()
    c1, st1 = _dev_approve(u, "kakao", s1["state"], s1["codeChallenge"], email="only@example.test", name="단독", subject="sub-only")
    u._take(u.get(f"/auth/oauth/kakao/callback?code={c1}&state={st1}"))

    ids = u.get("/auth/identities").json()
    assert ids["hasPassword"] is False and len(ids["identities"]) == 1

    # Unlinking the ONLY login method is forbidden!
    r_block = u.delete("/auth/identities/kakao")
    assert r_block.status_code == 409 and r_block.json()["code"] == "LAST_LOGIN_METHOD"

    # 한 계정에 외부 로그인은 하나만: 이미 카카오가 있으면 구글 연결 시작부터 막힌다.
    r_second = u.post("/auth/oauth/google/start", {"mode": "link"})
    assert r_second.status_code == 409 and r_second.json()["code"] == "SOCIAL_ALREADY_LINKED"
    r_same = u.post("/auth/oauth/kakao/start", {"mode": "link"})
    assert r_same.status_code == 409 and r_same.json()["code"] == "PROVIDER_ALREADY_LINKED"
    assert len(u.get("/auth/identities").json()["identities"]) == 1

    # 2. Password user links Naver -> can unlink Naver because password remains
    pw_user = User(dh)
    assert pw_user.signup().status_code == 201
    s3 = pw_user.post("/auth/oauth/naver/start", {"mode": "link"}).json()
    c3, st3 = _dev_approve(pw_user, "naver", s3["state"], s3["codeChallenge"], email="nav@example.test", name="네이버", subject="sub-nav-1")
    assert pw_user.get(f"/auth/oauth/naver/callback?code={c3}&state={st3}").status_code == 200
    # 네이버가 연결된 동안 카카오는 연결할 수 없다
    r_k = pw_user.post("/auth/oauth/kakao/start", {"mode": "link"})
    assert r_k.status_code == 409 and r_k.json()["code"] == "SOCIAL_ALREADY_LINKED"
    assert pw_user.delete("/auth/identities/naver").status_code == 200
    assert pw_user.get("/auth/identities").json()["identities"] == []


def test_apple_form_post_and_open_redirect_sanitization(harness_factory: Harness) -> None:
    dh = _dev_harness(harness_factory)

    async def fake_exchanger(ctx, provider, code, verifier):
        assert provider == "apple" and code == "apple-code-1" and len(verifier) >= 43
        return OAuthUserInfo(provider="apple", subject="apple-sub-001", email="apple-u@privaterelay.appleid.com", display_name="사과")

    dh.client.app.state.oauth_exchanger = fake_exchanger

    u = User(dh)
    s = u.post("/auth/oauth/apple/start", {"mode": "login", "next": "https://evil.example/phish", "appPath": "//evil.example/"}).json()
    # Cross-browser Apple form_post without nonce cookie is rejected (Login CSRF protection)
    attacker = User(dh)
    r_csrf = attacker.request(
        "POST",
        "/auth/oauth/apple/callback",
        content=f"code=apple-code-1&state={s['state']}".encode("utf-8"),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    assert r_csrf.status_code == 400 and r_csrf.json()["code"] == "OAUTH_STATE_INVALID"

    # Same browser carrying SameSite=None nonce cookie succeeds
    r = u.request(
        "POST",
        "/auth/oauth/apple/callback",
        content=f"code=apple-code-1&state={s['state']}".encode("utf-8"),
        headers={"Content-Type": "application/x-www-form-urlencoded", "Accept": "text/html"},
        follow_redirects=False,
    )
    assert r.status_code == 303
    loc = r.headers["location"]
    assert loc.startswith("/design-lab/round5/web/#/auth/done?")
    assert "evil.example" not in loc
    assert "next=%2Ftoday" in loc


def test_oauth_and_reset_rate_limits(harness_factory: Harness) -> None:
    dh = _dev_harness(harness_factory, rules={"auth.oauth": (3, 0.001), "auth.reset": (2, 0.001)})
    u = User(dh)
    codes = [u.post("/auth/oauth/kakao/start", {"mode": "login"}).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]

    # 비밀번호 찾기는 없앴다(소셜 로그인 전용, 2026-12-15): 옛 경로는 남아 있지 않다
    assert u.post("/auth/password-reset/request", {"email": "x@example.com"}).status_code in (404, 405)


def _kakao_harness(harness_factory: Harness, **over) -> Harness:
    harness_factory.start(
        make_settings(harness_factory.db_path, env="test", oauth_kakao_client_id="kakao-rest-key", oauth_kakao_client_secret="kakao-secret-value", **over)
    )
    return harness_factory


def test_kakao_asks_for_nickname_only_by_default_and_scope_is_configurable(harness_factory: Harness) -> None:
    dh = _kakao_harness(harness_factory)
    url = User(dh).post("/auth/oauth/kakao/start", {"mode": "login"}).json()["authorizeUrl"]
    assert url.startswith("https://kauth.kakao.com/oauth/authorize?")
    assert parse_qs(urlparse(url).query)["scope"] == ["profile_nickname"]
    assert "account_email" not in url


def test_kakao_scope_override_from_settings(tmp_path, harness_factory: Harness) -> None:
    dh = _kakao_harness(harness_factory, oauth_kakao_scope="profile_nickname account_email")
    url = User(dh).post("/auth/oauth/kakao/start", {"mode": "login"}).json()["authorizeUrl"]
    assert parse_qs(urlparse(url).query)["scope"] == ["profile_nickname account_email"]


def test_kakao_signup_without_email_works_end_to_end(harness_factory: Harness) -> None:
    """Kakao app without the email consent: only an id and a nickname come back. Sign-up, repeat login and deletion still work."""
    dh = _kakao_harness(harness_factory)
    seen: dict[str, str] = {}

    async def fake_exchanger(ctx, provider, code, verifier):
        assert provider == "kakao" and len(verifier) >= 43
        return OAuthUserInfo(provider="kakao", subject=seen[code], email=None, display_name="민수")

    dh.client.app.state.oauth_exchanger = fake_exchanger

    u = User(dh)
    s1 = u.post("/auth/oauth/kakao/start", {"mode": "login"}).json()
    seen["code-1"] = "kakao-id-10001"
    cb = u.get(f"/auth/oauth/kakao/callback?code=code-1&state={s1['state']}")
    assert cb.status_code == 201, cb.text
    u._take(cb)
    user = cb.json()["user"]
    assert user["email"] == ""  # the internal placeholder address is never shown
    assert user["displayName"] == "민수" and user["hasPassword"] is False and user["emailVerified"] is False
    assert user["providers"] == ["kakao"]  # the app shows the Kakao mark next to the name
    uid = user["id"]
    me = u.get("/auth/session")
    assert me.status_code == 200 and me.json()["user"]["email"] == ""
    assert b"social.liplab.local" not in dh.raw_bytes()  # sealed like any email

    # same Kakao id logs in again as the same account
    assert u.post("/auth/logout").status_code == 200
    s2 = u.post("/auth/oauth/kakao/start", {"mode": "login"}).json()
    seen["code-2"] = "kakao-id-10001"
    cb2 = u.get(f"/auth/oauth/kakao/callback?code=code-2&state={s2['state']}")
    assert cb2.status_code == 200, cb2.text
    u._take(cb2)
    assert cb2.json()["user"]["id"] == uid

    # a different Kakao id is a different account (placeholder addresses never collide)
    other = User(dh)
    s3 = other.post("/auth/oauth/kakao/start", {"mode": "login"}).json()
    seen["code-3"] = "kakao-id-20002"
    cb3 = other.get(f"/auth/oauth/kakao/callback?code=code-3&state={s3['state']}")
    assert cb3.status_code == 201, cb3.text
    assert cb3.json()["user"]["id"] != uid

    # the data download does not carry the placeholder address either
    ex = u.post("/me/export")
    assert ex.status_code == 200 and "social.liplab.local" not in ex.text and ex.json()["account"]["email"] is None

    # deleting: there is no email to retype, so the word 삭제 confirms it (anything else is refused)
    assert u.delete("/me", {"confirmEmail": "kakao-xxxx@social.liplab.local"}).status_code == 403
    assert u.delete("/me", {}).status_code == 403
    assert u.delete("/me", {"confirmEmail": "삭제"}).status_code == 202
