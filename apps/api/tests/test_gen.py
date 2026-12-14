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
    assert u.post("/gen/situation", {"situation": "가" * 301}).status_code == 422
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


# ---- 내 상황 만들기: 자유 글 + 선택해서 더하기(칩) --------------------------------------------------------------
def test_mask_pii() -> None:
    from liplab_api.modules.gen.service import mask_pii

    text, kinds = mask_pii("김지은 님이 010-1234-5678로 전화, 주민번호 900101-1234567, a.b@c.com, 계좌 1234-5678-9012-3456")
    assert "010" not in text and "1234567" not in text and "a.b@c.com" not in text and "김지은" not in text
    assert set(kinds) == {"이름", "전화번호", "주민번호", "이메일", "카드·계좌번호"}
    # 직함·장소 같은 말은 가리지 않는다
    assert mask_pii("선생님과 팀장님, 고객님, 사장님")[0] == "선생님과 팀장님, 고객님, 사장님"
    assert mask_pii("내일 이비인후과 진료")[1] == []


FREE = {
    "situation": "내일 이비인후과 첫 진료인데 의사 선생님이 마스크를 쓰고 있을 것 같아요. 김지은 님 010-2222-3333",
    "turns": 4,
    "place": "병원",
    "other_role": "의사",
    "wants": ["마스크를 내려 달라고 하기", "약 먹는 법 글로 받기"],
    "tone": "바쁨",
    "env": ["마스크", "시끄러움"],
    "hearing_style": "독화 위주",
    "goal": "설명 듣기",
    "must_words": ["처방전"],
}
COPE = {
    **GOOD,
    "title": "이비인후과",
    "place": "병원",
    "turns": [
        {"speaker": "other", "text": "어디가 불편하세요?", "hint": "", "hardWords": []},
        {"speaker": "me", "text": "마스크를 잠깐 내려 주실 수 있나요?", "hint": "정중하게", "hardWords": ["마스크"]},
        {"speaker": "other", "text": "네, 처방전 드릴게요.", "hint": "", "hardWords": ["처방전"]},
        {"speaker": "me", "text": "먹는 법은 글로 써 주세요.", "hint": "", "hardWords": []},
    ],
}


def test_free_text_and_chips_reach_the_model_masked(h: Harness) -> None:
    fake = FakeClient(_resp(COPE))
    u = _setup(h, fake)
    r = u.post("/gen/situation", FREE)
    assert r.status_code == 200, r.text
    msg = fake.calls[0]["messages"][0]["content"]
    assert "010-2222-3333" not in msg and "김지은" not in msg and "○○" in msg  # 보내기 전에 가려진다
    for line in ("장소: 병원", "상대 역할: 의사", "대화 목표: 설명 듣기", "상대 말투: 바쁨", "듣기 환경: 마스크, 시끄러움",
                 "내 청취 방식: 독화 위주", "<want>마스크를 내려 달라고 하기</want>", "<word>처방전</word>"):
        assert line in msg, line
    assert "다시 말해 달라고" in fake.calls[0]["system"][0]["text"]


def test_free_text_alone_is_enough(h: Harness) -> None:
    u = _setup(h, FakeClient(_resp(GOOD)))
    assert u.post("/gen/situation", {"situation": "아이 학교 상담에서 선생님과 이야기해요", "turns": 4}).status_code == 200
    assert u.post("/gen/situation", {"situation": "가" * 300, "turns": 4}).status_code == 200


def test_chip_values_are_checked(h: Harness) -> None:
    u = _setup(h, FakeClient(_resp(GOOD)))
    for bad in ({"tone": "화남"}, {"env": ["폭풍"]}, {"goal": "싸우기"}, {"hearing_style": "x"}, {"wants": ["a"] * 6}, {"must_words": ["b"] * 6}):
        assert u.post("/gen/situation", {**BODY, **bad}).status_code == 422, bad


def test_unfit_output_falls_back_then_fits(h: Harness) -> None:
    """마스크 환경인데 대처 턴이 없는 대화는 버리고 작은 모델로 한 번 더."""
    fake = FakeClient(_resp(GOOD), _resp(COPE))
    u = _setup(h, fake)
    r = u.post("/gen/situation", {**FREE, "must_words": []})
    assert r.status_code == 200, r.text
    assert r.json()["fallback"] is True and len(fake.calls) == 2


def test_missing_must_word_fails_politely(h: Harness) -> None:
    u = _setup(h, FakeClient(_resp(COPE)))
    r = u.post("/gen/situation", {**FREE, "must_words": ["엑스레이"]})
    assert r.status_code == 502 and r.json()["code"] == "GEN_FAILED"
