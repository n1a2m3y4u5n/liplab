"""문장·대화 생성(modules/gen): 실제 API 없이 가짜 클라이언트로 정상·제한·캐시·키 없음·JSON 복구·대체 모델을 본다."""
from __future__ import annotations

import json
from types import SimpleNamespace
from typing import Any

import anthropic
import httpx

from conftest import Harness, User, make_settings
from liplab_api.modules.gen.service import build_out, extract_json

GOOD = {
    "declined": False,
    "title": "치과 예약",
    "place": "치과",
    "my_role": "환자",
    "other_role": "접수 직원",
    "turns": [
        {"speaker": "other", "text": "안녕하세요, 치과입니다. 무엇을 도와드릴까요?", "hint": "", "hardWords": []},
        {"speaker": "me", "text": "내일 오후에 예약하고 싶어요.", "hint": "시간을 또박또박", "hardWords": ["예약"]},
        {"speaker": "other", "text": "오후 세 시가 비어 있어요.", "hint": "", "hardWords": ["오후"]},
        {"speaker": "me", "text": "네, 세 시로 할게요.", "hint": "", "hardWords": []},
    ],
}


def _resp(payload: Any, stop: str = "end_turn") -> SimpleNamespace:
    text = payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False)
    return SimpleNamespace(
        content=[SimpleNamespace(type="text", text=text)],
        stop_reason=stop,
        usage=SimpleNamespace(input_tokens=300, output_tokens=120, cache_read_input_tokens=0),
    )


class FakeClient:
    """messages.create(**kw)를 흉내 낸다. script는 호출마다 차례로 쓰는 응답 또는 던질 예외."""

    def __init__(self, *script: Any) -> None:
        self.script = list(script)
        self.calls: list[dict[str, Any]] = []
        self.messages = SimpleNamespace(create=self._create)

    async def _create(self, **kw: Any) -> Any:
        self.calls.append(kw)
        item = self.script.pop(0) if len(self.script) > 1 else self.script[0]
        if isinstance(item, Exception):
            raise item
        return item


def _conn_error() -> Exception:
    return anthropic.APIConnectionError(request=httpx.Request("POST", "https://example.invalid"))


def _setup(h: Harness, fake: Any, **over: Any) -> User:
    h.start(**over)
    h.client.app.state.gen_client = fake
    u = User(h)
    assert u.signup().status_code == 201
    return u


BODY = {"situation": "치과에 전화로 예약하기", "turns": 4}


def test_ok_and_prompt_shape(h: Harness) -> None:
    fake = FakeClient(_resp(GOOD))
    u = _setup(h, fake)
    r = u.post("/gen/situation", {**BODY, "difficulty": "easy", "my_role": "환자"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["title"] == "치과 예약" and body["place"] == "치과"
    assert [t["speaker"] for t in body["turns"]] == ["other", "me", "other", "me"]
    assert body["turns"][1]["hardWords"] == ["예약"] and body["turns"][0]["hint"] is None
    assert body["cached"] is False and body["fallback"] is False and body["model"] == "claude-sonnet-5-5"
    kw = fake.calls[0]
    assert kw["model"] == "claude-sonnet-5-5" and kw["timeout"] <= 20
    assert kw["output_config"]["format"]["type"] == "json_schema"
    assert "치과에 전화로 예약하기" in kw["messages"][0]["content"] and "내 역할: 환자" in kw["messages"][0]["content"]


def test_requires_login(h: Harness) -> None:
    h.start()
    h.client.app.state.gen_client = FakeClient(_resp(GOOD))
    r = User(h).post("/gen/situation", BODY)
    assert r.status_code == 401


def test_input_limits(h: Harness) -> None:
    u = _setup(h, FakeClient(_resp(GOOD)))
    assert u.post("/gen/situation", {"situation": "가" * 201}).status_code == 422
    assert u.post("/gen/situation", {**BODY, "turns": 13}).status_code == 422
    assert u.post("/gen/situation", {**BODY, "turns": 1}).status_code == 422
    assert u.post("/gen/situation", {**BODY, "difficulty": "x"}).status_code == 422


def test_cache_returns_without_second_call(h: Harness) -> None:
    fake = FakeClient(_resp(GOOD))
    u = _setup(h, fake)
    a = u.post("/gen/situation", BODY).json()
    b = u.post("/gen/situation", {**BODY, "situation": "  치과에  전화로 예약하기 "}).json()  # 공백만 달라도 같은 입력
    assert len(fake.calls) == 1
    assert a["cached"] is False and b["cached"] is True and a["turns"] == b["turns"]


def test_minute_limit_counts_only_new_generation(h: Harness) -> None:
    fake = FakeClient(_resp(GOOD))
    u = _setup(h, fake, rules={"gen.minute": (3, 0.0001)})
    for i in range(3):
        assert u.post("/gen/situation", {**BODY, "situation": f"치과 예약 {i}번"}).status_code == 200
    r = u.post("/gen/situation", {**BODY, "situation": "치과 예약 새 글"})
    assert r.status_code == 429 and r.headers["Retry-After"]
    assert u.post("/gen/situation", {**BODY, "situation": "치과 예약 0번"}).status_code == 200  # 캐시는 안 센다
    assert len(fake.calls) == 3


def test_day_limit(h: Harness) -> None:
    u = _setup(h, FakeClient(_resp(GOOD)), rules={"gen.day": (2, 0.00001), "gen.minute": (100, 1)})
    codes = [u.post("/gen/situation", {**BODY, "situation": f"상황 {i} 번"}).status_code for i in range(3)]
    assert codes == [200, 200, 429]


def test_no_key_is_503(h: Harness) -> None:
    h.start(anthropic_api_key=None)
    u = User(h)
    assert u.signup().status_code == 201
    r = u.post("/gen/situation", BODY)
    assert r.status_code == 503 and r.json()["code"] == "GEN_UNAVAILABLE"


def test_bad_json_is_recovered(h: Harness) -> None:
    fenced = "여기 있어요\n```json\n" + json.dumps(GOOD, ensure_ascii=False) + "\n```"
    u = _setup(h, FakeClient(_resp(fenced)))
    r = u.post("/gen/situation", BODY)
    assert r.status_code == 200 and len(r.json()["turns"]) == 4


def test_unparsable_output_falls_back_to_small_model(h: Harness) -> None:
    fake = FakeClient(_resp("죄송합니다 JSON이 아니에요"), _resp(GOOD))
    u = _setup(h, fake)
    r = u.post("/gen/situation", BODY)
    assert r.status_code == 200
    assert r.json()["fallback"] is True and r.json()["model"] == "claude-haiku-5-5"
    assert [c["model"] for c in fake.calls] == ["claude-sonnet-5-5", "claude-haiku-5-5"]


def test_api_error_falls_back_once_then_fails_politely(h: Harness) -> None:
    fake = FakeClient(_conn_error())
    u = _setup(h, fake)
    r = u.post("/gen/situation", BODY)
    assert r.status_code == 502 and r.json()["code"] == "GEN_FAILED"
    assert len(fake.calls) == 2  # 주 모델 한 번, 작은 모델 한 번
    assert "다시 해 주세요" in r.json()["detail"]


def test_refusal_and_declined(h: Harness) -> None:
    u = _setup(h, FakeClient(_resp("", stop="refusal")))
    r = u.post("/gen/situation", BODY)
    assert r.status_code == 422 and r.json()["code"] == "GEN_DECLINED"
    u2 = _setup(h, FakeClient(_resp({**GOOD, "declined": True, "turns": []})))
    assert u2.post("/gen/situation", BODY).json()["code"] == "GEN_DECLINED"


def test_audit_has_tokens_but_not_the_input(h: Harness) -> None:
    secret = "비밀스러운상황문구"
    u = _setup(h, FakeClient(_resp(GOOD)))
    assert u.post("/gen/situation", {**BODY, "situation": secret + " 예약"}).status_code == 200
    rows = h.sql("select detail from audit_log where action='gen.situation'")
    assert rows and '"output_tokens": 120' in rows[0][0].replace(":", ": ", 0) or "120" in rows[0][0]
    assert secret not in rows[0][0]
    assert secret.encode() not in h.raw_bytes()


def test_build_out_repairs() -> None:
    norm = {"situation": "상황", "my_role": None, "other_role": None}
    raw = {
        "title": "", "place": "", "my_role": "", "other_role": "",
        "turns": [
            {"speaker": "me", "text": "먼저 말함"},  # 첫 턴이 me면 버린다
            {"speaker": "other", "text": "가" * 200, "hardWords": ["a", "b", "c"]},
            {"speaker": "robot", "text": "x"},
            {"speaker": "me", "text": "네", "hint": "짧게"},
            {"speaker": "other", "text": "하나 더"},
            {"speaker": "me", "text": "넘침"},
        ],
    }
    out = build_out(raw, 3, "m", norm)
    assert [t.speaker for t in out.turns] == ["other", "me", "other"]
    assert len(out.turns[0].text) == 90 and out.turns[0].hardWords == ["a", "b"]
    assert out.title == "상황"


def test_extract_json_variants() -> None:
    assert extract_json('{"a": 1}') == {"a": 1}
    assert extract_json('앞말 {"a": 1} 뒷말') == {"a": 1}
    for bad in ("", "no braces", "{broken", "[1,2]"):
        try:
            extract_json(bad)
        except ValueError:
            continue
        raise AssertionError(bad)


def test_key_never_in_settings_repr() -> None:
    s = make_settings(__import__("pathlib").Path("x.db"), anthropic_api_key="sk-ant-test-not-real")
    assert "sk-ant-test-not-real" not in repr(s) and "sk-ant-test-not-real" not in str(s.model_dump())
