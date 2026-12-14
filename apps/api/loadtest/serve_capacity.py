"""Capacity-test entry point (docs/ops/capacity-2026-12-14.md): the real deploy/serve.py app, but conversation generation
answers from a mock instead of the Claude API (no cost, no outside calls). The mock waits 3~6 s like a real generation
so the in-flight count looks real.

    uvicorn serve_capacity:app --app-dir <folder with serve.py and this file> ...
"""
from __future__ import annotations

import asyncio
import json
import random
from types import SimpleNamespace
from typing import Any

import serve

PAYLOAD = {
    "declined": False, "title": "카페 주문", "place": "카페", "my_role": "손님", "other_role": "점원",
    "turns": [
        {"speaker": "other", "text": "어서 오세요. 주문하시겠어요?", "hint": "", "hardWords": []},
        {"speaker": "me", "text": "따뜻한 라테 한 잔 주세요.", "hint": "", "hardWords": ["라테"]},
        {"speaker": "other", "text": "드시고 가세요, 가져가세요?", "hint": "", "hardWords": []},
        {"speaker": "me", "text": "가져갈게요.", "hint": "", "hardWords": []},
    ],
}


class MockGen:
    def __init__(self) -> None:
        self.messages = SimpleNamespace(create=self._create)

    async def _create(self, **kw: Any) -> Any:
        await asyncio.sleep(random.uniform(3.0, 6.0))
        return SimpleNamespace(
            content=[SimpleNamespace(type="text", text=json.dumps(PAYLOAD, ensure_ascii=False))], stop_reason="end_turn",
            usage=SimpleNamespace(input_tokens=0, output_tokens=0, cache_read_input_tokens=0),
        )


_mock = MockGen()
# Works with any serve.py: the generator route asks get_client() for its client.
from liplab_api.modules.gen import router as _gen_router  # noqa: E402

_gen_router.get_client = lambda app, settings: _mock
app = serve.app
