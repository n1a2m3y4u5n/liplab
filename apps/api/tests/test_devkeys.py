"""dev.py key bootstrap: writes missing keys to .env, returns names only, never overwrites."""
from __future__ import annotations

from pathlib import Path

from dotenv import dotenv_values

from liplab_api.config import Settings, decode_key
from liplab_api.devkeys import ensure_dev_env


def test_creates_missing_keys_once(tmp_path: Path, capsys, monkeypatch) -> None:
    for name in ("LIPLAB_KEK_V1", "LIPLAB_BIDX_KEY", "LIPLAB_IP_HMAC_KEY"):
        monkeypatch.delenv(name, raising=False)
    env = tmp_path / ".env"
    env.write_text("LIPLAB_ENV=dev\n", encoding="utf-8")
    created = ensure_dev_env(env)
    assert created == ["LIPLAB_KEK_V1", "LIPLAB_BIDX_KEY", "LIPLAB_IP_HMAC_KEY"]
    values = dotenv_values(env)
    for name in created:
        assert len(decode_key(values[name])) == 32
        assert values[name] not in capsys.readouterr().out
    assert values["LIPLAB_DEV_KEYS"] == "true" and values["LIPLAB_KEK_ACTIVE"] == "v1"
    before = env.read_text(encoding="utf-8")
    assert ensure_dev_env(env) == [] and env.read_text(encoding="utf-8") == before
    s = Settings(_env_file=env)
    assert s.missing_secrets() == [] and s.dev_keys is True
