"""OpenAPI: everything under /api/v1, unique module_action operation ids, and the committed openapi.json is current."""
from __future__ import annotations

import importlib.util

from liplab_api.config import API_ROOT

spec_mod = importlib.util.spec_from_file_location("export_openapi", API_ROOT / "scripts" / "export_openapi.py")
export_openapi = importlib.util.module_from_spec(spec_mod)
spec_mod.loader.exec_module(export_openapi)  # type: ignore[union-attr]


def test_paths_and_operation_ids() -> None:
    spec = export_openapi.build()
    ops = [(path, method, op["operationId"], op.get("tags", [""])[0])
           for path, item in spec["paths"].items() for method, op in item.items()]
    assert all(path.startswith("/api/v1/") for path, *_ in ops)
    ids = [op_id for _, _, op_id, _ in ops]
    assert len(ids) == len(set(ids))
    for _, _, op_id, tag in ops:
        assert op_id.startswith(f"{tag}_"), op_id
    for must in ("/api/v1/auth/login", "/api/v1/me/entitlements", "/api/v1/learners/{learner_id}/sessions/{session_id}/attempts",
                 "/api/v1/learners/{learner_id}/hearing-profile", "/api/v1/me/export", "/api/v1/health",
                 "/api/v1/learners/{learner_id}/practice-log", "/api/v1/learners/{learner_id}/link-codes",
                 "/api/v1/learners/{learner_id}/links/{link_id}/approve", "/api/v1/shared/redeem", "/api/v1/shared/{learner_id}",
                 "/api/v1/shared/{learner_id}/homework", "/api/v1/learners/{learner_id}/homework/{homework_id}"):
        assert must in spec["paths"], must
    assert "audio/wav" in spec["paths"]["/api/v1/learners/{learner_id}/speaking/check"]["post"]["requestBody"]["content"]


def test_committed_openapi_is_current() -> None:
    committed = (API_ROOT / "openapi.json").read_text(encoding="utf-8")
    assert committed == export_openapi.render(export_openapi.build()), "run scripts/export_openapi.py"
