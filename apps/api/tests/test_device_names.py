"""Signed-in device names: a short "browser · system" read from the request, never the raw User-Agent."""
from __future__ import annotations

import pytest

from conftest import PASSWORD, Harness, User
from liplab_api.security.device import app_label, clean, parse_user_agent

CHROME_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36"
EDGE_WIN = CHROME_WIN + " Edg/143.0.0.0"
SAFARI_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15"
SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1"
CHROME_ANDROID = "Mozilla/5.0 (Linux; Android 15; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36"
FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:134.0) Gecko/20100101 Firefox/134.0"
SAMSUNG = "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36"


@pytest.mark.parametrize(
    ("ua", "version", "want"),
    [
        (CHROME_WIN, "15.0.0", "Chrome · Windows 11"),
        (CHROME_WIN, "10.0.0", "Chrome · Windows 10"),
        (CHROME_WIN, None, "Chrome · Windows"),  # the UA alone cannot tell 10 from 11
        (EDGE_WIN, "13.0.0", "Edge · Windows 11"),
        (SAFARI_MAC, None, "Safari · macOS"),
        (SAFARI_IPHONE, None, "Safari · iPhone (iOS 18)"),
        (CHROME_ANDROID, None, "Chrome · Android 15"),
        (SAMSUNG, None, "삼성 인터넷 · Android 14"),
        (FIREFOX_LINUX, None, "Firefox · Linux"),
        ("curl/8.5.0", None, None),
        ("", None, None),
    ],
)
def test_parse_user_agent(ua: str, version: str | None, want: str | None) -> None:
    assert parse_user_agent(ua, version) == want


def test_clean_strips_control_characters_markup_and_length() -> None:
    assert clean("  립랩 앱 · Galaxy\n S24 <b>(Android 15)</b> ") == "립랩 앱 · Galaxy S24 b (Android 15) /b"
    assert clean("x" * 200) == "x" * 48
    assert clean("\x00\x01") is None and clean(None) is None


def _login(h: Harness, email: str, headers: dict[str, str], client: str = "web"):
    u = User(h, email=email, client_kind=client)
    r = u.request("POST", "/auth/login", json={"email": email, "password": PASSWORD, "client": client}, headers=headers)
    assert r.status_code == 200, r.text
    u._take(r)
    return u


def test_session_list_shows_device_names_and_marks_this_one(h: Harness) -> None:
    u = User(h)
    assert u.signup().status_code == 201
    laptop = _login(h, u.email, {"User-Agent": CHROME_WIN, "X-Liplab-Platform-Version": "15.0.0"})
    phone = _login(h, u.email, {"User-Agent": SAFARI_IPHONE})
    sessions = {s["deviceName"]: s for s in laptop.get("/auth/sessions").json()}
    assert "Chrome · Windows 11" in sessions and "Safari · iPhone (iOS 18)" in sessions
    assert sessions["Chrome · Windows 11"]["current"] is True and sessions["Safari · iPhone (iOS 18)"]["current"] is False
    # the first (test client) session has no readable name: the list says null, the screens say "알 수 없는 기기"
    assert any(s["deviceName"] is None for s in phone.get("/auth/sessions").json())
    # only the short name is stored, never the raw User-Agent
    raw = h.raw_bytes()
    assert b"AppleWebKit" not in raw and b"Mozilla/5.0" not in raw


def test_app_sends_its_own_device_name(h: Harness) -> None:
    u = User(h)
    assert u.signup().status_code == 201
    r = User(h, email=u.email, client_kind="android").request(
        "POST", "/auth/token/login", json={"email": u.email, "password": PASSWORD, "client": "android"},
        headers={"X-Liplab-Device": "Galaxy S24 (Android 15)", "User-Agent": "okhttp/4"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["session"]["deviceName"] == "립랩 앱 · Galaxy S24 (Android 15)"
    # a body field (the old way) still wins when the app sends one
    r2 = User(h, email=u.email, client_kind="android").request(
        "POST", "/auth/token/login", json={"email": u.email, "password": PASSWORD, "client": "android", "deviceName": "내 갤럭시"},
        headers={"X-Liplab-Device": "Galaxy S24 (Android 15)"},
    )
    assert r2.json()["session"]["deviceName"] == "내 갤럭시"


WV_ANDROID = "Mozilla/5.0 (Linux; Android 15; SM-S921N Build/AP3A.240905.015) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36"
WV_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"


def test_app_label_from_web_view_user_agent() -> None:
    assert app_label(WV_ANDROID, "android") == "립랩 앱 · SM-S921N (Android 15)"
    assert app_label(WV_IOS, "ios") == "립랩 앱 · iPhone (iOS 18)"
    assert app_label("", "android") == "립랩 앱 · Android"
    assert app_label(WV_ANDROID, "web") is None


def test_native_login_without_a_header_uses_the_app_user_agent(h: Harness) -> None:
    u = User(h)
    assert u.signup().status_code == 201
    r = User(h, email=u.email, client_kind="android").request(
        "POST", "/auth/token/login", json={"email": u.email, "password": PASSWORD, "client": "android"}, headers={"User-Agent": WV_ANDROID},
    )
    assert r.json()["session"]["deviceName"] == "립랩 앱 · SM-S921N (Android 15)"
    assert b"AP3A.240905" not in h.raw_bytes()
