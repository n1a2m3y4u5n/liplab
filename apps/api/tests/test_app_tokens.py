"""App token login: short access token + rotating refresh token, deep-link social login, CORS, version, health."""
from __future__ import annotations

import secrets
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from conftest import API, PASSWORD, Harness, User, make_settings
from liplab_api.modules.auth.oauth import pkce_s256
from liplab_api.observability import scrub_event

APP_ORIGIN = "capacitor://localhost"


def _post(h: Harness, path: str, body: dict[str, Any], token: str | None = None) -> httpx.Response:
    headers = {"Origin": APP_ORIGIN}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    h.client.cookies = httpx.Cookies()
    return h.client.post(API + path, json=body, headers=headers)


def _get(h: Harness, path: str, token: str | None = None, **kw: Any) -> httpx.Response:
    headers = {"Origin": APP_ORIGIN}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    h.client.cookies = httpx.Cookies()
    return h.client.get(API + path, headers=headers, **kw)


def _signup(h: Harness, email: str = "app-user@example.com", device: str = "내 아이폰") -> dict[str, Any]:
    r = _post(h, "/auth/token/signup", {
        "email": email, "password": PASSWORD, "acceptTerms": True, "client": "ios", "deviceName": device,
    })
    assert r.status_code == 201, r.text
    assert "set-cookie" not in r.headers  # the app never gets a cookie
    return r.json()


def _login(h: Harness, email: str = "app-user@example.com", device: str = "내 안드로이드", client: str = "android") -> dict[str, Any]:
    r = _post(h, "/auth/token/login", {"email": email, "password": PASSWORD, "client": client, "deviceName": device})
    assert r.status_code == 200, r.text
    return r.json()


def test_signup_login_and_bearer_access(h: Harness) -> None:
    out = _signup(h)
    assert out["tokenType"] == "Bearer"
    assert out["accessToken"].startswith("lpa1.") and out["refreshToken"].startswith("lpr1_")
    assert out["expiresIn"] == 900 and out["refreshExpiresIn"] > 29 * 86400
    assert out["session"]["deviceName"] == "내 아이폰" and out["session"]["client"] == "ios"
    me = _get(h, "/auth/session", out["accessToken"])
    assert me.status_code == 200 and me.json()["user"]["email"] == "app-user@example.com"
    assert me.json()["csrfToken"] is None
    # the refresh token is not an access token, and a made-up access token is nothing
    assert _get(h, "/auth/session", out["refreshToken"]).status_code == 401
    assert _get(h, "/auth/session", "lpa1.deadbeef.1.x").status_code == 401
    # wrong password, and the lock/audit paths are the shared ones
    bad = _post(h, "/auth/token/login", {"email": "app-user@example.com", "password": "nope-nope-nope", "client": "ios"})
    assert bad.status_code == 401
    # web client names are not accepted here
    assert _post(h, "/auth/token/login", {"email": "app-user@example.com", "password": PASSWORD, "client": "web"}).status_code == 422


def test_tampered_access_token_is_rejected(h: Harness) -> None:
    out = _signup(h)
    prefix, sid, exp, mac = out["accessToken"].split(".")
    assert _get(h, "/auth/session", ".".join([prefix, sid, str(int(exp) + 3600), mac])).status_code == 401
    assert _get(h, "/auth/session", ".".join([prefix, sid, exp, mac[:-2] + "AA"])).status_code == 401




def test_expired_access_token(harness_factory: Harness) -> None:
    harness_factory.start(make_settings(harness_factory.db_path, access_token_ttl_s=-5))
    out = _signup(harness_factory)
    assert _get(harness_factory, "/auth/session", out["accessToken"]).status_code == 401
    assert _post(harness_factory, "/auth/token/refresh", {"refreshToken": out["refreshToken"]}).status_code == 200


def test_refresh_rotates_and_a_replayed_token_logs_the_device_out(h: Harness) -> None:
    first = _signup(h)
    second = _post(h, "/auth/token/refresh", {"refreshToken": first["refreshToken"]})
    assert second.status_code == 200, second.text
    pair = second.json()
    assert pair["refreshToken"] != first["refreshToken"]
    assert pair["session"]["id"] == first["session"]["id"]
    assert _get(h, "/auth/session", pair["accessToken"]).status_code == 200
    # the new refresh token works once more
    third = _post(h, "/auth/token/refresh", {"refreshToken": pair["refreshToken"]}).json()
    # an old one comes back (copied): rejected, and everything of that device dies
    replay = _post(h, "/auth/token/refresh", {"refreshToken": first["refreshToken"]})
    assert replay.status_code == 401 and replay.json()["code"] == "UNAUTHENTICATED"
    assert "reuse" not in replay.text
    assert _get(h, "/auth/session", third["accessToken"]).status_code == 401
    assert _post(h, "/auth/token/refresh", {"refreshToken": third["refreshToken"]}).status_code == 401
    rows = h.sql("SELECT action, outcome FROM audit_log WHERE action = 'auth.refresh_reuse'")
    assert rows == [("auth.refresh_reuse", "denied")]
    # a fresh login on the same account is fine
    assert _login(h)["accessToken"]


def test_refresh_token_garbage_and_wrong_kind(h: Harness) -> None:
    for token in ("lpr1_" + secrets.token_urlsafe(32), "not-a-token-at-all-123", "lpa1.x.y.z"):
        assert _post(h, "/auth/token/refresh", {"refreshToken": token}).status_code == 401


def test_logout_kills_both_tokens_and_only_that_device(h: Harness) -> None:
    phone = _signup(h)
    tablet = _login(h, device="내 태블릿")
    r = _post(h, "/auth/logout", {}, phone["accessToken"])
    assert r.status_code == 200, r.text
    assert _get(h, "/auth/session", phone["accessToken"]).status_code == 401
    assert _post(h, "/auth/token/refresh", {"refreshToken": phone["refreshToken"]}).status_code == 401
    assert _get(h, "/auth/session", tablet["accessToken"]).status_code == 200


def test_logout_all_and_per_device_revoke(h: Harness) -> None:
    phone = _signup(h)
    tablet = _login(h, device="내 태블릿")
    listing = _get(h, "/auth/sessions", phone["accessToken"]).json()
    assert {s["deviceName"] for s in listing} == {"내 아이폰", "내 태블릿"}
    # revoke the tablet from the phone
    tid = tablet["session"]["id"]
    assert _post(h, "/auth/logout", {}, tablet["accessToken"]).status_code == 200  # (own logout) then cannot revoke again
    assert h.client.delete(API + f"/auth/sessions/{tid}", headers={"Authorization": f"Bearer {phone['accessToken']}"}).status_code == 404
    third = _login(h, device="내 노트북", client="android")
    assert h.client.delete(API + f"/auth/sessions/{third['session']['id']}", headers={"Authorization": f"Bearer {phone['accessToken']}"}).status_code == 200
    assert _post(h, "/auth/token/refresh", {"refreshToken": third["refreshToken"]}).status_code == 401
    # logout-all from the phone
    other = _login(h)
    assert _post(h, "/auth/logout-all", {}, phone["accessToken"]).status_code == 200
    for t in (phone, other):
        assert _get(h, "/auth/session", t["accessToken"]).status_code == 401
        assert _post(h, "/auth/token/refresh", {"refreshToken": t["refreshToken"]}).status_code == 401


def test_revoke_with_refresh_token_only(h: Harness) -> None:
    out = _signup(h)
    assert _post(h, "/auth/token/revoke", {"refreshToken": out["refreshToken"]}).status_code == 200
    assert _get(h, "/auth/session", out["accessToken"]).status_code == 401
    # unknown tokens answer the same, so nothing can be probed
    assert _post(h, "/auth/token/revoke", {"refreshToken": "lpr1_" + secrets.token_urlsafe(32)}).status_code == 200


def test_account_deletion_revokes_app_tokens(h: Harness) -> None:
    out = _signup(h)
    r = h.client.request("DELETE", API + "/me", json={"password": PASSWORD}, headers={"Authorization": f"Bearer {out['accessToken']}"})
    assert r.status_code == 202, r.text
    assert _get(h, "/auth/session", out["accessToken"]).status_code == 401
    assert _post(h, "/auth/token/refresh", {"refreshToken": out["refreshToken"]}).status_code == 401


def test_web_session_token_never_works_as_app_token(h: Harness) -> None:
    web = User(h)
    assert web.signup().status_code == 201
    cookie = next(iter(web.jar.jar)).value
    assert _get(h, "/auth/session", cookie).status_code == 401


def test_session_cap_applies_to_devices(harness_factory: Harness) -> None:
    harness_factory.start(make_settings(harness_factory.db_path, max_sessions_per_user=2))
    first = _signup(harness_factory)
    _login(harness_factory, device="b")
    _login(harness_factory, device="c")
    assert _get(harness_factory, "/auth/session", first["accessToken"]).status_code == 401  # the oldest device was signed out


def test_cors_allows_the_app_origins_and_nothing_else(h: Harness) -> None:
    for origin in ("capacitor://localhost", "https://localhost"):
        r = h.client.options(API + "/auth/token/login", headers={
            "Origin": origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type",
        })
        assert r.status_code == 200 and r.headers["access-control-allow-origin"] == origin
    r = h.client.options(API + "/auth/token/login", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
    assert "access-control-allow-origin" not in r.headers


def test_app_origins_from_environment(harness_factory: Harness) -> None:
    harness_factory.start(make_settings(harness_factory.db_path, app_origins=["capacitor://liplab.test"]))
    r = harness_factory.client.options(API + "/health", headers={"Origin": "capacitor://liplab.test", "Access-Control-Request-Method": "GET"})
    assert r.headers.get("access-control-allow-origin") == "capacitor://liplab.test"
    r = harness_factory.client.options(API + "/health", headers={"Origin": "capacitor://localhost", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in r.headers
    with pytest.raises(RuntimeError, match="APP_ORIGINS"):
        make_settings(harness_factory.db_path, app_origins=["*"]).validate_runtime()


def test_token_routes_are_rate_limited(harness_factory: Harness) -> None:
    harness_factory.start(make_settings(harness_factory.db_path, rules={"auth.refresh": (3, 0.001)}))
    codes = [_post(harness_factory, "/auth/token/refresh", {"refreshToken": "lpr1_" + secrets.token_urlsafe(32)}).status_code for _ in range(5)]
    assert codes[:3] == [401, 401, 401] and codes[3:] == [429, 429]


# ---- social login through the deep link ------------------------------------------------------------------------------
def _dev(harness_factory: Harness) -> Harness:
    harness_factory.start(make_settings(harness_factory.db_path, env="dev", oauth_dev_provider=True))
    return harness_factory


def _start_app_oauth(dh: Harness, verifier: str, provider: str = "kakao") -> dict[str, Any]:
    r = _post(dh, f"/auth/oauth/{provider}/start", {"mode": "login", "appChallenge": pkce_s256(verifier)})
    assert r.status_code == 200, r.text
    return r.json()


def _approve(dh: Harness, provider: str, start: dict[str, Any], subject: str = "kakao-app-1") -> httpx.Response:
    dh.client.cookies = httpx.Cookies()  # the system browser has none of the app's cookies
    r = dh.client.post(
        API + f"/auth/oauth/dev/{provider}/approve",
        content=(f"state={start['state']}&code_challenge={start['codeChallenge']}&code_challenge_method=S256"
                 f"&email=app-social@example.test&display_name=민수&subject={subject}").encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded", "Origin": "null", "Sec-Fetch-Site": "same-origin"},
        follow_redirects=False,
    )
    assert r.status_code == 303, r.text
    qs = parse_qs(urlparse(r.headers["location"]).query)
    dh.client.cookies = httpx.Cookies()
    return dh.client.get(API + f"/auth/oauth/{provider}/callback?code={qs['code'][0]}&state={qs['state'][0]}", follow_redirects=False)


def test_social_login_returns_to_the_app_through_a_one_time_code(harness_factory: Harness) -> None:
    dh = _dev(harness_factory)
    verifier = secrets.token_urlsafe(48)
    cb = _approve(dh, "kakao", _start_app_oauth(dh, verifier))
    assert cb.status_code == 303 and "set-cookie" not in cb.headers
    loc = cb.headers["location"]
    assert loc.startswith("kr.liplab.app://auth/callback?")
    qs = parse_qs(urlparse(loc).query)
    assert qs["provider"] == ["kakao"] and qs["new"] == ["1"]
    code = qs["code"][0]
    # wrong verifier: refused, and the code is burnt (no second guess)
    assert _post(dh, "/auth/token/exchange", {"code": code, "codeVerifier": secrets.token_urlsafe(48), "client": "ios"}).status_code == 400
    assert _post(dh, "/auth/token/exchange", {"code": code, "codeVerifier": verifier, "client": "ios"}).status_code == 400

    # a second login, this time exchanged properly
    verifier2 = secrets.token_urlsafe(48)
    cb2 = _approve(dh, "kakao", _start_app_oauth(dh, verifier2))
    qs2 = parse_qs(urlparse(cb2.headers["location"]).query)
    assert qs2["new"] == ["0"]
    ex = _post(dh, "/auth/token/exchange", {"code": qs2["code"][0], "codeVerifier": verifier2, "client": "ios", "deviceName": "소셜 폰"})
    assert ex.status_code == 200, ex.text
    body = ex.json()
    assert body["user"]["email"] == "app-social@example.test" and body["session"]["deviceName"] == "소셜 폰"
    assert _get(dh, "/auth/session", body["accessToken"]).status_code == 200
    assert _post(dh, "/auth/token/refresh", {"refreshToken": body["refreshToken"]}).status_code == 200
    # the same code cannot be spent twice
    assert _post(dh, "/auth/token/exchange", {"code": qs2["code"][0], "codeVerifier": verifier2, "client": "ios"}).status_code == 400


def test_social_login_cancel_and_errors_go_to_the_deep_link(harness_factory: Harness) -> None:
    dh = _dev(harness_factory)
    start = _start_app_oauth(dh, secrets.token_urlsafe(48))
    dh.client.cookies = httpx.Cookies()
    r = dh.client.get(API + f"/auth/oauth/kakao/callback?error=access_denied&state={start['state']}", follow_redirects=False)
    assert r.status_code == 303 and r.headers["location"].startswith("kr.liplab.app://auth/callback?error=cancelled")


def test_app_social_login_cannot_link_and_needs_a_real_challenge(harness_factory: Harness) -> None:
    dh = _dev(harness_factory)
    assert _post(dh, "/auth/oauth/kakao/start", {"mode": "login", "appChallenge": "short"}).status_code == 422
    out = _signup(dh)
    r = _post(dh, "/auth/oauth/kakao/start", {"mode": "link", "appChallenge": pkce_s256("v" * 50)}, out["accessToken"])
    assert r.status_code == 400


def test_deeplink_is_fixed_by_settings(harness_factory: Harness) -> None:
    harness_factory.start(make_settings(harness_factory.db_path, env="dev", oauth_dev_provider=True, app_deeplink="kr.liplab.beta://auth/callback"))
    dh = harness_factory
    cb = _approve(dh, "kakao", _start_app_oauth(dh, secrets.token_urlsafe(48)))
    assert cb.headers["location"].startswith("kr.liplab.beta://auth/callback?code=")


# ---- version, health, error scrubbing ---------------------------------------------------------------------------------
def test_app_version_endpoint(harness_factory: Harness) -> None:
    harness_factory.start(make_settings(
        harness_factory.db_path, app_min_version="1.2.0", app_latest_version="1.4.1", app_store_url_ios="https://apps.apple.com/app/x",
    ))
    h = harness_factory
    r = _get(h, "/app/version", params={"platform": "ios", "version": "1.1.9"})
    assert r.status_code == 200
    assert r.json() == {
        "platform": "ios", "minVersion": "1.2.0", "latest": "1.4.1",
        "updateRequired": True, "updateAvailable": True, "updateUrl": "https://apps.apple.com/app/x",
    }
    assert _get(h, "/app/version", params={"version": "1.3"}).json()["updateRequired"] is False
    assert _get(h, "/app/version", params={"version": "1.3"}).json()["updateAvailable"] is True
    assert _get(h, "/app/version", params={"version": "v1.4.1-beta.2"}).json()["updateAvailable"] is False
    nover = _get(h, "/app/version", params={"platform": "android"}).json()
    assert nover["updateRequired"] is False and nover["updateUrl"] is None
    assert _get(h, "/app/version", params={"platform": "toaster"}).status_code == 422


def test_health_reports_db_and_scorer(h: Harness) -> None:
    class Fake:
        def __init__(self, state: str) -> None:
            self.state = state

        async def health(self) -> str:
            return self.state

    h.client.app.state.speaking_scorer = Fake("loading")
    body = h.client.get(API + "/health").json()
    assert body["db"] == "ok" and body["scorer"] == "loading" and body["status"] == "ok"
    h.client.app.state.scorer_health_cache = None
    h.client.app.state.speaking_scorer = Fake("ready")
    assert h.client.get(API + "/health").json()["scorer"] == "ready"


def test_health_is_503_when_the_database_is_gone(h: Harness) -> None:
    class Broken:
        def __call__(self):
            raise RuntimeError("db down")

    h.client.app.state.sessionmaker = Broken()
    r = h.client.get(API + "/health")
    assert r.status_code == 503 and r.json()["db"] == "error" and r.json()["status"] == "degraded"


def test_error_reports_carry_no_content() -> None:
    event = {
        "event_id": "abc", "timestamp": 1, "level": "error", "release": "liplab-api@0.1.0", "environment": "prod",
        "user": {"id": "u1", "email": "a@b.c", "ip_address": "1.2.3.4"},
        "request": {"url": "https://x/api/v1/gen?sentence=안녕", "data": {"text": "안녕하세요"}, "headers": {"Authorization": "Bearer x"}, "cookies": {"a": "b"}},
        "breadcrumbs": {"values": [{"message": "secret sentence"}]},
        "extra": {"sentence": "안녕하세요"}, "contexts": {"device": {"name": "phone"}}, "server_name": "box",
        "exception": {"values": [{
            "type": "ValueError", "module": "builtins", "value": "bad sentence: 안녕하세요",
            "stacktrace": {"frames": [{"filename": "a.py", "function": "f", "lineno": 3, "vars": {"text": "안녕하세요"}, "context_line": "x = text"}]},
        }]},
    }
    out = scrub_event(event)
    dumped = repr(out)
    for leak in ("안녕", "a@b.c", "1.2.3.4", "Bearer", "secret sentence", "phone", "box", "x = text"):
        assert leak not in dumped
    frame = out["exception"]["values"][0]["stacktrace"]["frames"][0]
    assert frame == {"filename": "a.py", "function": "f", "lineno": 3}
    assert out["exception"]["values"][0]["type"] == "ValueError" and out["environment"] == "prod"
    assert scrub_event({"message": "hello 안녕"}) == {"platform": "python", "level": "error", "message": "log event (message withheld)"}
