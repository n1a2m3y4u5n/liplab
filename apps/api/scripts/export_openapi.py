"""Write apps/api/openapi.json (the API contract the web client is generated from).

    .venv/Scripts/python scripts/export_openapi.py
tests/test_openapi.py fails when this file is stale.
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "src"))

OUT = HERE.parent / "openapi.json"


def build() -> dict:
    from liplab_api.config import Settings, encode_key
    from liplab_api.main import create_app

    throwaway = {k: encode_key(os.urandom(32)) for k in ("kek_v1", "bidx_key", "ip_hmac_key")}
    app = create_app(Settings(_env_file=None, env="test", **throwaway))
    return app.openapi()


def render(spec: dict) -> str:
    return json.dumps(spec, ensure_ascii=False, indent=1, sort_keys=True) + "\n"


if __name__ == "__main__":
    OUT.write_text(render(build()), encoding="utf-8", newline="\n")
    print(f"wrote {OUT.name}")
