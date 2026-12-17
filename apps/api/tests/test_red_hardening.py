"""Red-team low-severity hardening (2026-12-15): a stale refresh token cannot force-log-out a live device (T1),
the conversation generator never reflects markup in its output (G1), and the unauthenticated support-ticket path
enforces the same per-address daily cap as the web /contact form (S1)."""
from __future__ import annotations

import secrets
from typing import Any

import httpx
from conftest import API, Harness, User, make_settings

APP_ORIGIN = "capacitor://localhost"


def _tok_post(h: Harness, path: str, body: dict, token: str | None = None) -> httpx.Response:
    headers = {"Origin": APP_ORIGIN}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    h.client.cookies = httpx.Cookies()
    return h.client.post(API + path, json=body, headers=headers)


def _tok_get(h: Harness, path: str, token: str) -> httpx.Response:
    h.client.cookies = httpx.Cookies()
    return h.client.get(API + path, headers={"Origin": APP_ORIGIN, "Authorization": f"Bearer {token}"})


def _signup(h: Harness) -> dict[str, Any]:
    r = _tok_post(h, "/auth/token/signup", {"email": "t1@example.com", "password": "quiet-river-42-lamp", "acceptTerms": True, "client": "ios", "deviceName": "폰"})
    assert r.status_code == 201, r.text
    return r.json()


# ---- T1: a rotated-away / expired refresh token must not log the live device out ----------------------------------

def test_stale_refresh_token_cannot_revoke_the_live_session(h: Harness) -> None:
    out1 = _signup(h)
    second = _tok_post(h, "/auth/token/refresh", {"refreshToken": out1["refreshToken"]})
    assert second.status_code == 200
    out2 = second.json()
    assert out2["refreshToken"] != out1["refreshToken"]
    # the current session is alive on the new access token
    assert _tok_get(h, "/auth/session", out2["accessToken"]).status_code == 200

    # an attacker who got hold of the OLD (now rotated-away) refresh token calls revoke: endpoint answers 200 either way,
    # but it must NOT kill the live device (griefing). The new access token still works.
    assert _tok_post(h, "/auth/token/revoke", {"refreshToken": out1["refreshToken"]}).status_code == 200
    assert _tok_get(h, "/auth/session", out2["accessToken"]).status_code == 200, "stale refresh token must not log the device out"

    # the device's CURRENT refresh token still logs it out normally
    assert _tok_post(h, "/auth/token/revoke", {"refreshToken": out2["refreshToken"]}).status_code == 200
    assert _tok_get(h, "/auth/session", out2["accessToken"]).status_code == 401


def test_unknown_refresh_token_is_a_noop(h: Harness) -> None:
    out = _signup(h)
    assert _tok_post(h, "/auth/token/revoke", {"refreshToken": "lpr1_" + secrets.token_urlsafe(32)}).status_code == 200
    assert _tok_get(h, "/auth/session", out["accessToken"]).status_code == 200


# ---- G1: the generator's model output is scrubbed of markup -------------------------------------------------------

def test_generator_output_strips_markup() -> None:
    from liplab_api.modules.gen.schemas import SituationIn
    from liplab_api.modules.gen.service import _s, build_out, normalize

    assert "<" not in _s("<img src=x onerror=alert(1)>", 100) and ">" not in _s("<script>", 100)
    norm = normalize(SituationIn(situation="카페에서 주문하기", turns=4))
    raw = {
        "declined": False, "title": "<b>주문</b>", "place": "카페", "my_role": "손님", "other_role": "직원",
        "turns": [
            {"speaker": "other", "text": "<script>alert(1)</script> 안녕하세요", "hint": "", "hardWords": []},
            {"speaker": "me", "text": "아메리카노 <b>한 잔</b> 주세요", "hint": "<i>hint</i>", "hardWords": []},
        ],
    }
    out = build_out(raw, want=4, model="test", norm=norm)
    blob = out.model_dump_json()
    assert "<" not in blob and ">" not in blob, "no markup may survive into the generated reply"


# ---- T2: an idle-expired session is refused on the access-token and refresh paths too -----------------------------

def test_idle_expired_session_is_refused_on_access_and_refresh(h: Harness) -> None:
    out = _signup(h)
    # the live session authenticates and refreshes normally
    assert _tok_get(h, "/auth/session", out["accessToken"]).status_code == 200
    # force the session's idle window into the past (what a long-dormant device would hit)
    n = h.exec("UPDATE auth_sessions SET idle_expires_at = ?", ("2000-01-01 00:00:00.000000",))
    assert n >= 1
    # a still-MAC-valid access token must no longer authenticate, and refresh must not rotate
    assert _tok_get(h, "/auth/session", out["accessToken"]).status_code == 401
    assert _tok_post(h, "/auth/token/refresh", {"refreshToken": out["refreshToken"]}).status_code == 401


# ---- CORS: a lone Access-Control-Allow-Credentials is not sent to a rejected origin -------------------------------

def test_cors_credentials_only_with_an_allowed_origin(h: Harness) -> None:
    bad = h.client.get(API + "/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in bad.headers
    assert "access-control-allow-credentials" not in bad.headers  # tidied away (was 'true' before)
    good = h.client.get(API + "/health", headers={"Origin": "http://127.0.0.1:5173"})
    assert good.headers.get("access-control-allow-origin") == "http://127.0.0.1:5173"
    assert good.headers.get("access-control-allow-credentials") == "true"


# ---- S1: unauthenticated ticket POST enforces the per-address daily cap -------------------------------------------

def test_anonymous_ticket_create_caps_per_email(h: Harness) -> None:
    anon = User(h)  # no signup → anonymous client
    codes = [
        anon.post("/support/tickets", {"email": "spam-target@example.com", "category": "usage", "title": "질문", "body": "내용입니다"}).status_code
        for _ in range(4)
    ]
    # per-address cap is 3/day; the 4th from the same address is refused even though the IP cap (5) is not yet reached
    assert codes == [201, 201, 201, 429], codes
