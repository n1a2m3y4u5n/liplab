"""deploy/serve.py: resumable downloads (Range/206, Content-Length, ETag), public CORS on the asset paths, HTML headers,
the exhibit-config fallback and the per-IP static limit (작업 SEC)."""
from __future__ import annotations

import importlib.util
import json
import os
import sys
from pathlib import Path

import pytest
from starlette.testclient import TestClient

from conftest import new_key
from liplab_api.config import REPO_ROOT, Settings

APP = "capacitor://localhost"
GLB = bytes(range(256)) * 40  # 10 240 bytes, every byte value appears
TTS_NAME = "0123456789abcdef.m4a"


@pytest.fixture
def served(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    (tmp_path / "dev" / "model").mkdir(parents=True)
    (tmp_path / "dev" / "tts").mkdir(parents=True)
    (tmp_path / "app-assets").mkdir()
    (tmp_path / "web").mkdir()
    (tmp_path / "web" / "index.html").write_text("<!doctype html><title>x</title>", encoding="utf-8")
    (tmp_path / "dev" / "model" / "mh_head_web.glb").write_bytes(GLB)
    (tmp_path / "dev" / "tts" / TTS_NAME).write_bytes(b"m4a" * 1000)
    (tmp_path / "app-assets" / "manifest.json").write_text(
        json.dumps({"version": 1, "files": [{"path": "/dev-model/mh_head_web.glb", "size": len(GLB)}]}), encoding="utf-8"
    )
    # Isolation: the developer's local apps/api/.env (LIPLAB_DEV_KEYS and friends) and any LIPLAB_* already in the shell
    # must not leak in. No env file at all, then every setting this test relies on is set below.
    monkeypatch.setitem(Settings.model_config, "env_file", None)
    for name in [k for k in os.environ if k.startswith("LIPLAB_")]:
        monkeypatch.delenv(name)
    for k, v in {
        "LIPLAB_ENV": "test", "LIPLAB_KEK_V1": new_key(), "LIPLAB_BIDX_KEY": new_key(), "LIPLAB_IP_HMAC_KEY": new_key(),
        "LIPLAB_DATABASE_URL": f"sqlite+aiosqlite:///{(tmp_path / 'x.db').as_posix()}",
        "LIPLAB_WEB_DIR": str(tmp_path / "web"), "LIPLAB_BRAND_DIR": str(tmp_path / "brand"),
        "LIPLAB_DEV_DIR": str(tmp_path / "dev"), "LIPLAB_APP_ASSETS_DIR": str(tmp_path / "app-assets"),
        "LIPLAB_APP_ORIGINS": '["capacitor://localhost","https://localhost"]',
    }.items():
        monkeypatch.setenv(k, v)
    spec = importlib.util.spec_from_file_location("serve_under_test", REPO_ROOT / "deploy" / "serve.py")
    mod = importlib.util.module_from_spec(spec)
    sys.modules["serve_under_test"] = mod
    spec.loader.exec_module(mod)
    return TestClient(mod.app, base_url="https://testserver")


def test_manifest_is_served_fresh_with_cors(served: TestClient) -> None:
    r = served.get("/app-assets/manifest.json", headers={"Origin": APP})
    assert r.status_code == 200 and r.json()["files"][0]["path"] == "/dev-model/mh_head_web.glb"
    assert r.headers["content-type"].startswith("application/json")
    assert r.headers["access-control-allow-origin"] == "*" and "vary" not in r.headers
    assert r.headers["cache-control"] == "no-cache"
    assert served.get("/app-assets/other.json").status_code == 404  # only the manifest, nothing else in that folder


def test_manifest_missing_is_404_until_the_deploy_step_puts_it_there(served: TestClient, tmp_path: Path) -> None:
    (tmp_path / "app-assets" / "manifest.json").unlink()
    assert served.get("/app-assets/manifest.json").status_code == 404


@pytest.mark.parametrize("path", ["/dev-model/mh_head_web.glb", f"/dev-tts/{TTS_NAME}"])
def test_range_resume_length_and_etag(served: TestClient, path: str) -> None:
    full = served.get(path, headers={"Origin": APP})
    assert full.status_code == 200 and int(full.headers["content-length"]) == len(full.content)
    assert full.headers["accept-ranges"] == "bytes" and full.headers["etag"]
    assert "content-length" in full.headers["access-control-expose-headers"].lower()
    n = len(full.content)
    part = served.get(path, headers={"Range": f"bytes={n - 1000}-", "Origin": APP})
    assert part.status_code == 206 and part.content == full.content[n - 1000:]
    assert part.headers["content-range"] == f"bytes {n - 1000}-{n - 1}/{n}" and int(part.headers["content-length"]) == 1000
    assert part.headers["etag"] == full.headers["etag"]
    mid = served.get(path, headers={"Range": "bytes=10-19"})
    assert mid.status_code == 206 and mid.content == full.content[10:20]
    assert served.get(path, headers={"Range": f"bytes={n + 5}-"}).status_code == 416
    again = served.get(path, headers={"If-None-Match": full.headers["etag"]})
    assert again.status_code == 304
    head = served.head(path)
    assert head.status_code == 200 and int(head.headers["content-length"]) == n


@pytest.mark.parametrize("origin", ["capacitor://localhost", "https://localhost"])
def test_preflight_for_a_range_request(served: TestClient, origin: str) -> None:
    for path in ("/dev-model/mh_head_web.glb", f"/dev-tts/{TTS_NAME}", "/app-assets/manifest.json"):
        r = served.options(path, headers={"Origin": origin, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "range"})
        assert r.status_code == 204, path
        assert r.headers["access-control-allow-origin"] == "*"
        assert "range" in r.headers["access-control-allow-headers"].lower()


def test_public_assets_answer_the_same_to_everyone(served: TestClient) -> None:
    """Cloudflare caches one copy per URL (no Vary: Origin on the free plan), so the CORS answer must not depend on the
    Origin: '*' for all, never with credentials. The files are public; the app fetches them with credentials: 'omit'."""
    for path in ("/dev-model/mh_head_web.glb", f"/dev-tts/{TTS_NAME}", "/app-assets/manifest.json"):
        for headers in ({}, {"Origin": APP}, {"Origin": "https://other.example"}):
            r = served.get(path, headers=headers)
            assert r.status_code == 200 and r.headers["access-control-allow-origin"] == "*", (path, headers)
            assert "access-control-allow-credentials" not in r.headers and "vary" not in r.headers
    # the page itself and the API do not become cross-origin readable
    assert "access-control-allow-origin" not in served.get("/", headers={"Origin": APP}).headers
    assert "access-control-allow-origin" not in served.get("/api/v1/health", headers={"Origin": "https://other.example"}).headers


def test_html_is_not_rewritten_by_the_cdn(served: TestClient) -> None:
    """no-transform stops Cloudflare from injecting scripts (Web Analytics beacon) that the CSP would block."""
    r = served.get("/")
    assert r.status_code == 200 and r.headers["cache-control"] == "no-cache, no-transform"
    assert "frame-ancestors 'none'" in r.headers["content-security-policy"]
    assert r.headers["x-content-type-options"] == "nosniff" and "max-age=" in r.headers["strict-transport-security"]
    assert r.headers["permissions-policy"] == "microphone=(self), camera=()"


def test_missing_exhibit_config_is_an_empty_script(served: TestClient, tmp_path: Path) -> None:
    r = served.get("/exhibit-config.js")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/javascript")
    assert b"LIPLAB_EXHIBIT" not in r.content and r.headers["x-content-type-options"] == "nosniff"
    (tmp_path / "web" / "exhibit-config.js").write_text("window.LIPLAB_EXHIBIT = true;", encoding="utf-8")
    assert b"LIPLAB_EXHIBIT = true" in served.get("/exhibit-config.js").content  # an exhibit build still wins


def test_static_files_have_a_per_ip_limit(served: TestClient) -> None:
    rules = sys.modules["liplab_api.config"].DEFAULT_RATE_RULES
    burst = int(rules["static.media"].burst)
    first_429 = next(i for i in range(burst * 3)
                     if served.get(f"/dev-tts/{TTS_NAME}", headers={"Range": "bytes=0-0"}).status_code == 429)
    assert first_429 >= burst  # the whole burst is served first (it refills while the loop runs, so >=)
    r = served.get(f"/dev-tts/{TTS_NAME}")
    assert r.status_code == 429 and int(r.headers["retry-after"]) >= 1 and r.headers["cache-control"] == "no-store"
    assert served.get("/").status_code == 200  # the page has its own, wider bucket


def test_only_asset_paths_accept_options(served: TestClient) -> None:
    assert served.options("/", headers={"Origin": APP}).status_code == 405


def test_origins_come_from_the_environment(served: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    spec = importlib.util.spec_from_file_location("serve_env", REPO_ROOT / "deploy" / "serve.py")
    mod = importlib.util.module_from_spec(spec)
    sys.modules["serve_env"] = mod
    monkeypatch.setenv("LIPLAB_APP_ORIGINS", '["capacitor://liplab.test"]')
    spec.loader.exec_module(mod)
    assert mod.app_origins() == frozenset({"capacitor://liplab.test"})
    monkeypatch.setenv("LIPLAB_APP_ORIGINS", '["*"]')
    assert mod.app_origins() == frozenset()  # a wildcard is never honoured
    monkeypatch.delenv("LIPLAB_APP_ORIGINS")
    assert "capacitor://localhost" in mod.app_origins()


def test_old_host_is_redirected_to_the_public_address(served: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LIPLAB_PUBLIC_BASE_URL", "https://liplab.example")
    monkeypatch.setenv("LIPLAB_REDIRECT_HOSTS", '["old.liplab.example"]')
    client = TestClient(sys.modules["serve_under_test"].build_app(), base_url="https://testserver")
    r = client.get("/api/v1/health?x=1", headers={"Host": "old.liplab.example"}, follow_redirects=False)
    assert r.status_code == 301 and r.headers["location"] == "https://liplab.example/api/v1/health?x=1"
    r2 = client.get("/", headers={"Host": "old.liplab.example"}, follow_redirects=False)
    assert r2.status_code == 301 and r2.headers["location"] == "https://liplab.example/"
    # the real address and unknown hosts are untouched
    assert client.get("/", headers={"Host": "liplab.example"}, follow_redirects=False).status_code == 200
    assert client.get("/app-assets/other.json", follow_redirects=False).status_code == 404


def test_account_pages_reach_the_api(served: TestClient) -> None:
    """The web account-deletion page (Google Play asks for it) lives in the API app."""
    r = served.get("/account/delete")
    assert r.status_code == 200 and "먼저 로그인해 주세요" in r.text and "<title>x</title>" not in r.text
    assert served.get("/account/page.css").status_code == 200
    assert "<title>x</title>" in served.get("/").text  # the app screen is untouched


def test_hashed_build_files_are_immutable_for_the_cdn(served: TestClient, tmp_path: Path) -> None:
    """Vite puts a content hash in every bundled file name, so Cloudflare and the browser may keep it for a year
    without asking desk again (작업 SCALE). A file under assets/ without a hash keeps the one-day rule."""
    assets = tmp_path / "web" / "assets"
    assets.mkdir()
    (assets / "index-Gs1vAmDD.js").write_text("export{};", encoding="utf-8")
    (assets / "plain.js").write_text("export{};", encoding="utf-8")
    assert served.get("/assets/index-Gs1vAmDD.js").headers["cache-control"] == "public, max-age=31536000, immutable"
    assert served.get("/assets/plain.js").headers["cache-control"] == "public, max-age=86400"


PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
PHONE = "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"
GOOGLE_PHONE = "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"


@pytest.fixture
def with_landing(served: TestClient, tmp_path: Path) -> TestClient:
    (tmp_path / "web" / "landing.html").write_text("<!doctype html><title>landing</title>", encoding="utf-8")
    served.cookies.clear()
    return served


def _is_landing(r) -> bool:
    return r.status_code == 200 and "<title>landing</title>" in r.text


def test_first_pc_guest_gets_the_landing(with_landing: TestClient) -> None:
    r = with_landing.get("/", headers={"User-Agent": PC})
    assert _is_landing(r)
    assert r.headers["cache-control"] == "no-cache, no-transform" and "content-security-policy" in r.headers
    assert "Cookie" in r.headers["vary"] and "User-Agent" in r.headers["vary"]
    assert _is_landing(with_landing.get("/?utm_source=kakao&fbclid=x", headers={"User-Agent": PC}))


@pytest.mark.parametrize("headers,query", [
    ({"User-Agent": PC, "Cookie": "__Host-lp_sid=abc"}, ""),  # 로그인 됨
    ({"User-Agent": PC, "Cookie": "x=1; lp_sid=abc"}, ""),
    ({"User-Agent": PHONE}, ""),  # 휴대폰 → 앱 로그인(파도 장면)
    ({"User-Agent": PC, "Sec-CH-UA-Mobile": "?1"}, ""),
    ({"User-Agent": PC}, "?theme=bc2"),  # 앱이 읽는 질의
])
def test_signed_in_phone_and_app_queries_get_the_app(with_landing: TestClient, headers: dict, query: str) -> None:
    r = with_landing.get("/" + query, headers=headers)
    assert r.status_code == 200 and "<title>x</title>" in r.text


def test_bots_get_the_landing_even_as_a_phone(with_landing: TestClient) -> None:
    assert _is_landing(with_landing.get("/", headers={"User-Agent": GOOGLE_PHONE}))


def test_fixed_addresses(with_landing: TestClient) -> None:
    for p in ("/about", "/landing"):
        assert _is_landing(with_landing.get(p, headers={"User-Agent": PHONE, "Cookie": "__Host-lp_sid=a"}))
    r = with_landing.get("/app", headers={"User-Agent": PC})
    assert r.status_code == 200 and "<title>x</title>" in r.text and r.headers["x-robots-tag"] == "noindex"
    r = with_landing.get("/app/", follow_redirects=False)
    assert r.status_code == 301 and r.headers["location"] == "/app"


def test_landing_can_be_switched_off(with_landing: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LIPLAB_LANDING", "0")
    assert "<title>x</title>" in with_landing.get("/", headers={"User-Agent": PC}).text
    assert with_landing.get("/about").status_code == 404


def test_without_a_landing_file_root_is_the_app(served: TestClient) -> None:
    assert "<title>x</title>" in served.get("/", headers={"User-Agent": PC}).text
