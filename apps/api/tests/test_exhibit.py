"""전시 모드: POST /auth/demo 켜짐/꺼짐, 멱등, 기록 채움, 잠금(EXHIBIT_LOCKED)."""
from __future__ import annotations

from conftest import API, ORIGIN, Harness


def _demo(c):
    return c.post(f"{API}/auth/demo", headers={"Origin": ORIGIN})


def test_demo_off_is_404(h: Harness) -> None:
    c = h.start()
    r = _demo(c)
    assert r.status_code == 404


def test_demo_on_logs_in_and_seeds(h: Harness) -> None:
    c = h.start(exhibit_demo=True)
    r = _demo(c)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["user"]["email"] == "exhibit@liplab.demo"
    assert body["user"]["displayName"] == "남윤수"
    assert body["user"]["hasPassword"] is False
    me = c.get(f"{API}/auth/session")
    assert me.status_code == 200
    n1 = h.sql("SELECT count(*) FROM practice_log_sessions")[0][0]
    assert n1 >= 40
    # 다시 불러도 사용자·기록이 늘지 않는다
    assert _demo(c).status_code == 200
    assert h.sql("SELECT count(*) FROM practice_log_sessions")[0][0] == n1
    assert h.sql("SELECT count(*) FROM users")[0][0] == 1


def test_demo_user_locked_actions(h: Harness) -> None:
    c = h.start(exhibit_demo=True)
    body = _demo(c).json()
    csrf = {"X-CSRF-Token": body["csrfToken"], "Origin": ORIGIN}
    for method, path, kw in (
        ("post", "/me/export", {}),
        ("delete", "/me", {"json": {}}),
        ("post", "/auth/logout-all", {}),
        ("post", "/auth/oauth/google/start", {"json": {"mode": "link", "next": "/today"}}),
    ):
        r = c.request(method.upper(), f"{API}{path}", headers=csrf, **kw)
        assert r.status_code == 403 and r.json()["code"] == "EXHIBIT_LOCKED", (path, r.status_code, r.text)
    assert c.get(f"{API}/auth/session").status_code == 200  # 아직 로그인 상태


def test_token_demo_for_the_app(h: Harness) -> None:
    """앱(쿠키 없음)은 /auth/token/demo 로 데모 계정 토큰 한 쌍을 받는다. 전시 모드가 꺼져 있으면 404."""
    c = h.start(exhibit_demo=True)
    r = c.post(f"{API}/auth/token/demo", json={"client": "android", "deviceName": "전시 태블릿"})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["accessToken"].startswith("lpa1.") and out["refreshToken"].startswith("lpr1_")
    assert out["user"]["email"] == "exhibit@liplab.demo" and out["session"]["client"] == "android"
    assert "set-cookie" not in r.headers
    c.cookies.clear()
    me = c.get(f"{API}/auth/session", headers={"Authorization": f"Bearer {out['accessToken']}"})
    assert me.status_code == 200 and me.json()["user"]["displayName"] == "남윤수"
    ref = c.post(f"{API}/auth/token/refresh", json={"refreshToken": out["refreshToken"]})
    assert ref.status_code == 200, ref.text
    assert c.post(f"{API}/auth/token/demo", json={"client": "web"}).status_code == 422
    assert h.sql("SELECT count(*) FROM users")[0][0] == 1


def test_token_demo_off_is_404(h: Harness) -> None:
    c = h.start()
    assert c.post(f"{API}/auth/token/demo", json={"client": "ios"}).status_code == 404
