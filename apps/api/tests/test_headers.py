"""Security headers (§6.6), CORS for the Vite dev origins, docs closed in production."""
from __future__ import annotations

from conftest import Harness, make_settings, new_key

PROD_ORIGINS = {"cors_origins": ["https://app.example.kr"], "same_origins": ["https://api.example.kr"], "public_base_url": "https://api.example.kr"}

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
    prod = make_settings(harness_factory.db_path, env="prod", dev_keys=False, kek_v1=new_key(), **PROD_ORIGINS)
    harness_factory.start(prod)
    assert harness_factory.client.get("/api/v1/openapi.json").status_code == 404
    assert harness_factory.client.get("/api/v1/docs").status_code == 404


def test_prod_refuses_dev_or_placeholder_keys(tmp_path) -> None:
    import pytest

    from liplab_api.main import create_app

    with pytest.raises(RuntimeError, match="LIPLAB_DEV_KEYS"):
        create_app(make_settings(tmp_path / "a.db", env="prod", dev_keys=True, **PROD_ORIGINS))
    with pytest.raises(RuntimeError, match="placeholder"):
        create_app(make_settings(tmp_path / "a.db", env="prod", kek_v1="change-me-" + "a" * 33, **PROD_ORIGINS))
    with pytest.raises(RuntimeError, match="LIPLAB_BIDX_KEY"):
        create_app(make_settings(tmp_path / "a.db", env="test", bidx_key=None))


def test_never_quietly_dev(tmp_path, monkeypatch) -> None:
    """Security review M2: no LIPLAB_ENV means no start (not dev); dev keys only with env=dev; no '*' CORS anywhere;
    prod only with https origins, no dev payment provider, one process. Nothing writes keys on its own."""
    import pytest

    from liplab_api.config import Settings
    from liplab_api.main import create_app

    monkeypatch.delenv("LIPLAB_ENV", raising=False)
    monkeypatch.delenv("WEB_CONCURRENCY", raising=False)
    bare = Settings(_env_file=None, database_url=f"sqlite+aiosqlite:///{(tmp_path / 'x.db').as_posix()}",
                    kek_v1=new_key(), bidx_key=new_key(), ip_hmac_key=new_key())
    assert bare.env is None
    with pytest.raises(RuntimeError, match="LIPLAB_ENV must be set"):
        create_app(bare)
    assert not list(tmp_path.iterdir())  # no .env, no keys, no database were made

    def refuses(match: str, **over) -> None:
        with pytest.raises(RuntimeError, match=match):
            make_settings(tmp_path / "a.db", **over).validate_runtime()

    refuses("LIPLAB_DEV_KEYS", env="test", dev_keys=True)
    refuses("must list origins", env="dev", cors_origins=["*"])
    refuses("https://", env="prod", cors_origins=["http://app.example.kr"], same_origins=["https://api.example.kr"])
    refuses("https://", env="prod", cors_origins=["https://app.example.kr"])  # the default same_origins are http
    refuses("BILLING_DEV_SECRET", env="prod", billing_dev_secret="x" * 32, **PROD_ORIGINS)
    refuses("LIPLAB_OAUTH_DEV_PROVIDER", env="prod", oauth_dev_provider=True, **PROD_ORIGINS)
    refuses("LIPLAB_OAUTH_DEV_PROVIDER", env="test", oauth_dev_provider=True)
    refuses("LIPLAB_WORKERS", env="prod", workers=4, **PROD_ORIGINS)
    monkeypatch.setenv("WEB_CONCURRENCY", "3")
    refuses("LIPLAB_WORKERS", env="prod", **PROD_ORIGINS)
    make_settings(tmp_path / "a.db", env="test").validate_runtime()  # tests may run several workers
    monkeypatch.delenv("WEB_CONCURRENCY")
    make_settings(tmp_path / "a.db", env="prod", **PROD_ORIGINS).validate_runtime()
    make_settings(tmp_path / "a.db", env="dev", dev_keys=True).validate_runtime()


def test_form_pages_use_same_origin_referrer_policy_everything_else_no_referrer(h: Harness) -> None:
    """Server-rendered form screens need Chrome to post a real Origin (no-referrer makes it ``null`` → 403), the rest do not."""
    for path in ("/contact", "/account/delete", "/account/page.css"):
        r = h.client.get(path)
        assert r.status_code == 200 and r.headers["referrer-policy"] == "same-origin", path
        assert r.headers["x-frame-options"] == "DENY" and r.headers["x-content-type-options"] == "nosniff", path  # rest unchanged
    for path in ("/terms", "/privacy", "/api/v1/health", "/api/v1/nope"):
        assert h.client.get(path).headers["referrer-policy"] == "no-referrer", path
    from liplab_api.security.edge import is_form_page

    assert is_form_page("/contact") and is_form_page("/account/delete") and is_form_page("/api/v1/auth/oauth/dev/kakao/authorize")
    assert not is_form_page("/contactx") and not is_form_page("/accounts") and not is_form_page("/api/v1/auth/oauth/kakao/callback")
