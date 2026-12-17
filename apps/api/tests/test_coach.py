"""AI 코치(modules/coach): 실제 API 없이 가짜 클라이언트로 계획 검사·다시 묻기·한도·동시 호출·실패 대체·출력 검사를 본다."""
from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace
from typing import Any

import anthropic
import httpx

from conftest import Harness, User
from liplab_api.modules.coach.service import (
    CELLS,
    OPEN_IDS,
    PLAN_TOOL,
    SAFE_MEDICAL,
    SAFE_RULE,
    SYSTEM,
    build_messages,
    check_plan,
    record_text,
    safe_reply,
)
from liplab_api.modules.coach.schemas import ChatIn


def _text(t: str) -> SimpleNamespace:
    return SimpleNamespace(type="text", text=t)


def _tool(items: list[dict[str, Any]], tid: str = "toolu_1") -> SimpleNamespace:
    return SimpleNamespace(type="tool_use", id=tid, name="propose_plan", input={"items": items})


def _resp(*blocks: Any, stop: str = "end_turn") -> SimpleNamespace:
    return SimpleNamespace(
        content=list(blocks),
        stop_reason=stop,
        usage=SimpleNamespace(input_tokens=420, output_tokens=90, cache_read_input_tokens=1800, cache_creation_input_tokens=0),
    )


class FakeClient:
    """messages.create(**kw) 흉내. script 는 호출마다 차례로 쓰는 응답 또는 던질 예외(마지막 것은 계속 씀)."""

    def __init__(self, *script: Any, wait: asyncio.Event | None = None) -> None:
        self.script = list(script)
        self.calls: list[dict[str, Any]] = []
        self.wait = wait
        self.messages = SimpleNamespace(create=self._create)

    async def _create(self, **kw: Any) -> Any:
        self.calls.append(kw)
        if self.wait is not None:
            await self.wait.wait()
        item = self.script.pop(0) if len(self.script) > 1 else self.script[0]
        if isinstance(item, Exception):
            raise item
        return item


def _setup(h: Harness, fake: Any, **over: Any) -> User:
    h.start(anthropic_api_key="test-key-not-real", **over)
    h.client.app.state.gen_client = fake
    u = User(h)
    assert u.signup().status_code == 201
    _agree(u)
    return u


def _agree(u: User, granted: bool = True) -> None:
    r = u.post("/consents", {"kind": "coach_transfer", "version": "2026-12-17", "granted": granted})
    assert r.status_code == 201, r.text


GOOD_ITEMS = [
    {"cellId": "s3.listen", "count": 4, "minutes": None, "reason": "ㅅ·ㅈ을 줄였어요"},
    {"cellId": "s3.lips", "count": 2, "minutes": None, "reason": "입 모양으로 확인"},
    {"cellId": "s5.speak", "count": None, "minutes": 6, "reason": "말하기를 늘렸어요"},
]
BODY = {
    "message": "오늘은 10분만, 말하기 위주로 할래",
    "history": [{"role": "coach", "text": "어제 ㅅ을 ㅈ으로 세 번 들었어요. 오늘은 그 짝부터 할까요?"}],
    "summary": {
        "cells": [{"id": "s3.listen", "n": 12, "acc": 67, "passed": False}, {"id": "s1.speak", "n": 4, "acc": None, "passed": True}],
        "confused": [{"heard": "ㅅ", "as": "ㅈ", "n": 3}],
        "days7": 3,
        "cur": "s3.listen",
    },
    "plan": [{"cellId": "s3.listen", "count": 8}, {"cellId": "s3.lips", "count": 4}, {"cellId": "s5.speak", "count": 3}],
}


def test_plan_ok_and_request_shape(h: Harness) -> None:
    fake = FakeClient(_resp(_text("좋아요. 듣기는 줄이고 말하기를 늘렸어요."), _tool(GOOD_ITEMS), stop="tool_use"))
    u = _setup(h, fake)
    r = u.post("/coach/chat", BODY)
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["source"] == "ai" and b["model"] == "claude-haiku-5-5"
    assert b["reply"] == "좋아요. 듣기는 줄이고 말하기를 늘렸어요."
    items = b["plan"]["items"]
    assert [(x["cellId"], x["prev"], x["count"]) for x in items] == [("s3.listen", 8, 4), ("s3.lips", 4, 2), ("s5.speak", 3, 6)]
    assert b["plan"]["changed"] == 3 and b["plan"]["minutes"] == 10  # 4문제×0.5분 + 2짝×1분 + 6문장×1분
    kw = fake.calls[0]
    assert kw["model"] == "claude-haiku-5-5" and kw["output_config"]["effort"] == "low"
    assert kw["system"][0]["cache_control"] == {"type": "ephemeral"} and kw["tools"][0]["strict"] is True
    assert kw["tool_choice"] == {"type": "auto"} and "temperature" not in kw and "thinking" not in kw
    last = kw["messages"][-1]["content"]
    assert "<record>" in last and "s3.listen: 12문제, 정답률 67%" in last and "헷갈린 짝: ㅅ→ㅈ 3번" in last
    assert "<message>오늘은 10분만, 말하기 위주로 할래</message>" in last
    assert kw["messages"][0]["role"] == "user"  # 앱이 만든 첫 말(coach)은 빼고 user 부터


def test_chat_without_plan(h: Harness) -> None:
    fake = FakeClient(_resp(_text("ㅅ과 ㅈ은 입 모양이 거의 같아서 소리로만 구별해야 해요.")))
    u = _setup(h, fake)
    b = u.post("/coach/chat", {**BODY, "message": "왜 ㅅ이 어려워요?"}).json()
    assert b["source"] == "ai" and b["plan"] is None and "ㅅ과 ㅈ" in b["reply"]


def test_bad_plan_is_asked_again_once(h: Harness) -> None:
    bad = [{"cellId": "s9.nope", "count": 4, "minutes": None, "reason": ""}]
    fake = FakeClient(_resp(_tool(bad), stop="tool_use"), _resp(_text("다시 짰어요."), _tool(GOOD_ITEMS, "toolu_2"), stop="tool_use"))
    u = _setup(h, fake)
    b = u.post("/coach/chat", BODY).json()
    assert b["source"] == "ai" and len(b["plan"]["items"]) == 3
    assert len(fake.calls) == 2
    retry = fake.calls[1]["messages"]
    tr = retry[-1]["content"][0]
    assert tr["type"] == "tool_result" and tr["is_error"] is True and tr["tool_use_id"] == "toolu_1" and "s9.nope" in tr["content"]


def test_bad_plan_twice_falls_back_to_rule(h: Harness) -> None:
    too_many = [{"cellId": "s3.listen", "count": 99, "minutes": None, "reason": ""}]
    fake = FakeClient(_resp(_tool(too_many), stop="tool_use"))
    u = _setup(h, fake)
    b = u.post("/coach/chat", BODY).json()
    assert b["source"] == "rule" and b["plan"] is None and len(fake.calls) == 2


def test_no_key_is_rule_and_not_counted(h: Harness) -> None:
    h.start(anthropic_api_key=None, rules={"coach.day": (1, 0.00001)})
    u = User(h)
    assert u.signup().status_code == 201
    _agree(u)
    for _ in range(3):
        r = u.post("/coach/chat", BODY)
        assert r.status_code == 200 and r.json()["source"] == "rule"


def test_api_error_and_timeout_fall_back_politely(h: Harness) -> None:
    err = anthropic.APIConnectionError(request=httpx.Request("POST", "https://example.invalid"))
    u = _setup(h, FakeClient(err))
    b = u.post("/coach/chat", BODY).json()
    assert b["source"] == "rule" and b["reply"]
    h2 = u  # 같은 사용자: 상태 오류(529 과부하)도 같은 안내
    h.client.app.state.gen_client = FakeClient(
        anthropic.APIStatusError("overloaded", response=httpx.Response(529, request=httpx.Request("POST", "https://x.invalid")), body=None)
    )
    assert h2.post("/coach/chat", BODY).json()["source"] == "rule"


def test_requires_login_and_input_limits(h: Harness) -> None:
    h.start(anthropic_api_key="test-key-not-real")
    h.client.app.state.gen_client = FakeClient(_resp(_text("네")))
    assert User(h).post("/coach/chat", BODY).status_code == 401
    u = User(h)
    assert u.signup().status_code == 201
    assert u.post("/coach/chat", {**BODY, "message": "가" * 301}).status_code == 422
    assert u.post("/coach/chat", {**BODY, "message": ""}).status_code == 422
    assert u.post("/coach/chat", {**BODY, "history": [{"role": "me", "text": "a"}] * 13}).status_code == 422
    assert u.post("/coach/chat", {**BODY, "plan": BODY["plan"] * 2}).status_code == 422
    assert u.post("/coach/chat", {**BODY, "name": "홍길동"}).status_code == 422  # 모르는 칸(이름 등)은 받지 않는다


def test_day_limit_is_polite(h: Harness) -> None:
    fake = FakeClient(_resp(_text("네, 좋아요.")))
    u = _setup(h, fake, rules={"coach.day": (2, 0.00001)})
    out = [u.post("/coach/chat", BODY).json()["source"] for _ in range(3)]
    assert out == ["ai", "ai", "limit"] and len(fake.calls) == 2


def test_minute_limit_is_polite(h: Harness) -> None:
    u = _setup(h, FakeClient(_resp(_text("네"))), rules={"coach.minute": (1, 0.0001)})
    assert u.post("/coach/chat", BODY).json()["source"] == "ai"
    b = u.post("/coach/chat", BODY).json()
    assert b["source"] == "limit" and "잠시" in b["reply"]


def test_concurrency_cap_says_busy(h: Harness) -> None:
    u = _setup(h, FakeClient(_resp(_text("네"))), coach_concurrency=1)
    sem = asyncio.Semaphore(1)
    h.client.app.state.coach_sem = sem

    async def hold() -> None:
        await sem.acquire()

    asyncio.run(hold())  # 다른 호출이 자리를 차지한 상태
    b = u.post("/coach/chat", BODY).json()
    assert b["source"] == "busy" and "잠시" in b["reply"]


def test_output_check_blocks_medical_and_rule_change(h: Harness) -> None:
    u = _setup(h, FakeClient(_resp(_text("꾸준히 하면 청력이 좋아져요."))))
    assert u.post("/coach/chat", BODY).json()["reply"] == SAFE_MEDICAL
    h.client.app.state.gen_client = FakeClient(_resp(_text("이번만 통과 기준을 낮춰 드릴게요.")))
    assert u.post("/coach/chat", BODY).json()["reply"] == SAFE_RULE
    h.client.app.state.gen_client = FakeClient(_resp(_text("<b>x</b>"), stop="refusal"))
    assert u.post("/coach/chat", BODY).json()["reply"] == SAFE_MEDICAL


def test_audit_has_tokens_not_text(h: Harness) -> None:
    secret = "비밀스러운코치대화문구"
    u = _setup(h, FakeClient(_resp(_text("좋아요"), _tool(GOOD_ITEMS), stop="tool_use")))
    assert u.post("/coach/chat", {**BODY, "message": secret}).status_code == 200
    rows = h.sql("select detail from audit_log where action='coach.chat'")
    assert rows and "420" in rows[0][0] and "1800" in rows[0][0]  # 입력·캐시 읽기 토큰 수
    assert secret not in rows[0][0]
    assert secret.encode() not in h.raw_bytes()


def test_pii_masked_before_sending(h: Harness) -> None:
    fake = FakeClient(_resp(_text("네")))
    u = _setup(h, fake)
    u.post("/coach/chat", {**BODY, "message": "제 번호는 010-1234-5678 이고 김지은 님이에요", "history": [{"role": "me", "text": "메일 a@b.com"}]})
    sent = json.dumps(fake.calls[0]["messages"], ensure_ascii=False)
    assert "010-1234-5678" not in sent and "a@b.com" not in sent and "김지은 님" not in sent and "○○" in sent


def test_check_plan_rules() -> None:
    cur = {"s3.listen": 8}
    ok, err = check_plan({"items": GOOD_ITEMS}, cur)
    assert err is None and ok and ok.items[2].count == 6
    assert check_plan({"items": []}, cur)[1]
    assert check_plan({"items": GOOD_ITEMS * 2}, cur)[1]  # 6줄 > 5줄
    assert "두 번" in (check_plan({"items": [GOOD_ITEMS[0], GOOD_ITEMS[0]]}, cur)[1] or "")
    # 지금은 16칸이 모두 열려 있어, 한 칸을 잠시 '곧 열려요'로 바꿔 본다
    CELLS["s6.speak"]["status"] = "soon"
    try:
        assert "열리지" in (check_plan({"items": [{"cellId": "s6.speak", "count": 4, "minutes": None, "reason": ""}]}, cur)[1] or "")
    finally:
        CELLS["s6.speak"]["status"] = "open"
    assert check_plan({"items": [{"cellId": "s3.listen", "count": 1, "minutes": None, "reason": ""}]}, cur)[1]  # 문제 칸 2 미만
    assert check_plan({"items": [{"cellId": "s1.speak", "count": 9, "minutes": None, "reason": ""}]}, cur)[1]  # 판 칸 8 초과
    assert check_plan({"items": [{"cellId": "s1.speak", "count": None, "minutes": None, "reason": ""}]}, cur)[1]
    assert check_plan({"items": [{"cellId": "s1.speak", "count": True, "minutes": None, "reason": ""}]}, cur)[1]
    many = [{"cellId": i, "count": 20, "minutes": None, "reason": ""} for i in ("s2.listen", "s3.listen", "s4.listen", "s5.listen")]
    assert "30분" in (check_plan({"items": many}, cur)[1] or "")  # 40분 > 30분
    p, _ = check_plan({"items": [{"cellId": "s3.lips", "count": 3, "minutes": None, "reason": "치료에 좋아요"}]}, cur)
    assert p and p.items[0].reason == ""  # 금지 표현은 이유에서도 지운다


def test_catalog_and_prompt() -> None:
    assert len(CELLS) == 16 and OPEN_IDS == [i for i, c in CELLS.items() if c["status"] == "open"]
    assert PLAN_TOOL["input_schema"]["properties"]["items"]["items"]["properties"]["cellId"]["enum"] == OPEN_IDS
    assert "12문제" in SYSTEM and "치료" in SYSTEM and "s6.speak" in SYSTEM
    assert len(SYSTEM) > 1500  # 캐시 최소 길이(Haiku 5.5: 512토큰)를 넘게
    assert safe_reply("좋아요\x00<script>") == "좋아요 script"
    msgs = build_messages(ChatIn(message="안녕", history=[{"role": "me", "text": "a"}, {"role": "coach", "text": "b"}]))
    assert [m["role"] for m in msgs] == ["user", "assistant", "user"]


def test_transfer_consent_is_required_and_can_be_withdrawn(h: Harness) -> None:
    """국외 이전 동의(coach_transfer) 전·철회 뒤에는 403 CONSENT_REQUIRED, AI 를 부르지 않는다. 동의·철회는 consent.change 로 남는다."""
    fake = FakeClient(_resp(_text("네")), _resp(_text("네")))
    h.start(anthropic_api_key="test-key-not-real")
    h.client.app.state.gen_client = fake
    u = User(h)
    assert u.signup().status_code == 201
    r = u.post("/coach/chat", BODY)
    assert r.status_code == 403 and r.json()["code"] == "CONSENT_REQUIRED" and r.json()["consent"] == "coach_transfer", r.text
    assert fake.calls == []
    _agree(u)
    assert u.post("/coach/chat", BODY).json()["source"] == "ai"
    got = {c["kind"]: c["granted"] for c in u.get("/consents").json()}
    assert got["coach_transfer"] is True
    _agree(u, granted=False)  # 설정 > 개인정보 동의에서 끔
    assert u.post("/coach/chat", BODY).status_code == 403
    assert len(fake.calls) == 1
    rows = h.sql("SELECT detail FROM audit_log WHERE action = 'consent.change'")
    assert sum("coach_transfer" in str(d) for (d,) in rows) == 2
    assert User(h).post("/coach/chat", BODY).status_code == 401  # 로그인 검사가 동의 검사보다 먼저


def test_no_key_still_asks_for_consent_first(h: Harness) -> None:
    h.start(anthropic_api_key=None)
    u = User(h)
    assert u.signup().status_code == 201
    assert u.post("/coach/chat", BODY).status_code == 403  # 키가 없어도 동의 카드가 먼저


def test_old_listen_cell_ids_are_moved() -> None:
    """CURR7: 옛 앱이 보내는 옛 듣기 칸 id(s3.distinguish·s3.listen-only)는 새 '듣기' 칸 s3.listen 으로 옮겨 받는다."""
    assert all(not i.endswith((".distinguish", ".listen-only")) for i in CELLS)
    assert {"s1.listen", "s6.listen"} <= set(CELLS)
    body = ChatIn(
        message="오늘 뭐 할까요",
        summary={
            "cells": [{"id": "s3.distinguish", "n": 5, "acc": 60, "passed": False}, {"id": "s3.listen-only", "n": 9, "acc": 80, "passed": True}],
            "cur": "s3.listen-only",
        },
        plan=[{"cellId": "s3.distinguish", "count": 8}, {"cellId": "s3.listen-only", "count": 6}, {"cellId": "s3.lips", "count": 3}],
    )
    assert [(c.id, c.n, c.passed) for c in body.summary.cells] == [("s3.listen", 9, True)]
    assert body.summary.cur == "s3.listen"
    assert [(p.cellId, p.count) for p in body.plan] == [("s3.listen", 8), ("s3.lips", 3)]
    text = record_text(body)
    assert "s3.listen: 9문제, 정답률 80%, 통과" in text and "지금 칸: s3.listen" in text
    ok, err = check_plan({"items": [{"cellId": "s4.listen-only", "count": 6, "minutes": None, "reason": ""}]}, {})
    assert err is None and ok and ok.items[0].cellId == "s4.listen" and ok.items[0].title == "4단계 낱말 · 듣기"
