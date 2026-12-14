"""deploy/serve.py: resumable downloads (Range/206, Content-Length, ETag) and app-origin CORS on the asset paths."""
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
    assert r.headers["access-control-allow-origin"] == APP and r.headers["vary"] == "Origin"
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
        assert r.headers["access-control-allow-origin"] == origin
        assert "range" in r.headers["access-control-allow-headers"].lower()


def test_other_origins_get_no_cors(served: TestClient) -> None:
    for path in ("/dev-model/mh_head_web.glb", "/app-assets/manifest.json"):
        r = served.get(path, headers={"Origin": "https://evil.example"})
        assert r.status_code == 200 and "access-control-allow-origin" not in r.headers
        pre = served.options(path, headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
        assert pre.status_code == 403
    # no wildcard, and the page itself does not become cross-origin readable
    assert "access-control-allow-origin" not in served.get("/", headers={"Origin": APP}).headers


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
    """The web account-deletion page (Google Play asks for it) and the mail confirmation links live in the API app."""
    r = served.get("/account/delete")
    assert r.status_code == 200 and 'action="/account/delete"' in r.text
    assert served.get("/account/page.css").status_code == 200
    assert served.get("/account/verify?token=x").status_code in (200, 400, 404, 410)  # answered by the API, not the static app
    assert "<title>x</title>" not in served.get("/account/verify?token=x").text
    assert "<title>x</title>" in served.get("/").text  # the app screen is untouched
