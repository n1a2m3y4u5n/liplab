"""Security headers (§6.6), CORS for the Vite dev origins, docs closed in production."""
from __future__ import annotations

from conftest import Harness, make_settings, new_key

REQUIRED = {
    "strict-transport-security": "max-age=63072000; includeSubDomains",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
    "cache-control": "no-store",
}


def _check(headers) -> None:
    for k, v in REQUIRED.items():
        assert headers.get(k) == v, k
    csp = headers["content-security-policy"]
    assert "default-src 'self'" in csp and "frame-ancestors 'none'" in csp and "object-src 'none'" in csp
    assert headers["permissions-policy"] == "microphone=(self), camera=()"
    assert headers["x-request-id"]


def test_headers_on_success_and_errors(h: Harness) -> None:
    ok = h.client.get("/api/v1/health")
    assert ok.status_code == 200 and ok.json()["status"] == "ok" and ok.json()["db"] == "ok"
    _check(ok.headers)
    _check(h.client.get("/api/v1/nope").headers)
    _check(h.client.get("/api/v1/auth/session").headers)
    _check(h.client.post("/api/v1/auth/login", json={"bad": 1}).headers)


def test_cors_preflight(h: Harness) -> None:
    pre = {"Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type,x-csrf-token"}
    for origin in ("http://127.0.0.1:5173", "http://localhost:5173"):
        r = h.client.options("/api/v1/learners", headers={"Origin": origin, **pre})
        assert r.status_code == 200 and r.headers["access-control-allow-origin"] == origin
        assert r.headers["access-control-allow-credentials"] == "true"
        assert "x-csrf-token" in r.headers["access-control-allow-headers"].lower()
    r = h.client.options("/api/v1/learners", headers={"Origin": "https://evil.example", **pre})
    assert "access-control-allow-origin" not in r.headers
    r = h.client.get("/api/v1/health", headers={"Origin": "http://localhost:5173"})
    assert "x-request-id" in r.headers["access-control-expose-headers"].lower()


def test_docs_open_in_dev_closed_in_prod(h: Harness, harness_factory: Harness) -> None:
    assert h.client.get("/api/v1/openapi.json").status_code == 200
    docs = h.client.get("/api/v1/docs")
    assert docs.status_code == 200 and "cdn.jsdelivr.net" in docs.headers["content-security-policy"]
    h.stop()
    prod = make_settings(harness_factory.db_path, env="prod", dev_keys=False, kek_v1=new_key())
    harness_factory.start(prod)
    assert harness_factory.client.get("/api/v1/openapi.json").status_code == 404
    assert harness_factory.client.get("/api/v1/docs").status_code == 404


def test_prod_refuses_dev_or_placeholder_keys(tmp_path) -> None:
    import pytest

    from liplab_api.main import create_app

    with pytest.raises(RuntimeError, match="LIPLAB_DEV_KEYS"):
        create_app(make_settings(tmp_path / "a.db", env="prod", dev_keys=True))
    with pytest.raises(RuntimeError, match="placeholder"):
        create_app(make_settings(tmp_path / "a.db", env="prod", kek_v1="change-me-" + "a" * 33))
    with pytest.raises(RuntimeError, match="LIPLAB_BIDX_KEY"):
        create_app(make_settings(tmp_path / "a.db", env="test", bidx_key=None))
