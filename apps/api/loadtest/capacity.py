"""Stepped capacity test: how many people can use the home server (desk) at once (docs/ops/capacity-2026-12-14.md).

One virtual user = one person practising on a phone, with human pauses. Per round (about 90 s):
  open the app (page + script, first time only) -> "today" (5 API calls) -> listening: 10 items, each plays one
  synthetic voice clip (/dev-tts) with a 2~4 s answer pause, then one practice-log save -> speaking: 3 checks (real
  scorer) with 4~8 s between -> review (due + one answer) -> "my situation" conversation generation in 15 % of rounds
  (MOCKED on the server: serve_capacity.py, never the Claude API) -> rest 20~40 s.
Steps: 10 -> 25 -> 50 -> 100 -> 200 users (LIPLAB_CAP_STEPS / LIPLAB_CAP_STEP_S). Results per step go to
LIPLAB_CAP_OUT (JSON): p50/p95 per kind, error rate, speaking outcomes.

    LIPLAB_LOAD_RECORDINGS=<wav + sentences.txt> LIPLAB_CAP_TTS=<file with clip names> LIPLAB_CAP_OUT=out.json \
    locust -f loadtest/capacity.py --host http://127.0.0.1:18010 --headless

The API under test trusts X-Load-Ip as the client address (LIPLAB_TRUSTED_IP_HEADER=x-load-ip) so every virtual
user counts as its own phone for the per-IP limits.
"""
from __future__ import annotations

import json
import os
import random
import re
import time
import uuid
from collections import defaultdict
from pathlib import Path

from locust import HttpUser, LoadTestShape, SequentialTaskSet, constant, events, task

from locustfile import RECORDINGS, PASSWORD  # same synthetic recordings and password as the 200-user test

STEPS = [int(x) for x in os.environ.get("LIPLAB_CAP_STEPS", "10,25,50,100,200").split(",")]
STEP_S = int(os.environ.get("LIPLAB_CAP_STEP_S", "90"))
OUT = os.environ.get("LIPLAB_CAP_OUT", "capacity.json")
TAG = os.environ.get("LIPLAB_CAP_TAG", uuid.uuid4().hex[:6])
TTS = [n.strip() for n in Path(os.environ.get("LIPLAB_CAP_TTS", "")).read_text().split() if n.strip()] \
    if os.environ.get("LIPLAB_CAP_TTS") else []
GEN_SHARE = float(os.environ.get("LIPLAB_CAP_GEN", "0.15"))

_stage = {"i": 0, "t0": 0.0}
_rows: dict[int, list[tuple[str, float, bool]]] = defaultdict(list)
_counter = iter(range(1, 10**9))


def kind(name: str) -> str:
    if name.startswith("static"):
        return "static"
    if name.startswith("speaking"):
        return "speaking"
    if name.startswith("gen"):
        return "gen"
    if name in ("login", "signup"):
        return "login"
    return "api"


@events.request.add_listener
def _on_request(request_type, name, response_time, response_length, exception=None, **kw):  # noqa: ANN001
    if request_type == "RESULT":
        _rows[_stage["i"]].append((name, response_time, True))
        return
    _rows[_stage["i"]].append((name, response_time, exception is None))


def _pct(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    v = sorted(values)
    return round(v[min(len(v) - 1, int(round(p / 100 * (len(v) - 1))))])


@events.quitting.add_listener
def _write(environment, **kw):  # noqa: ANN001
    out = []
    for i, users in enumerate(STEPS):
        rows = _rows.get(i, [])
        reqs = [r for r in rows if not r[0].startswith("speaking outcome")]
        step = {"users": users, "requests": len(reqs), "rps": round(len(reqs) / STEP_S, 1),
                "errors": sum(1 for r in reqs if not r[2]), "kinds": {}, "speaking_outcomes": {}}
        step["error_rate"] = round(step["errors"] / len(reqs), 4) if reqs else 0
        by = defaultdict(list)
        err = defaultdict(int)
        for name, ms, ok in reqs:
            by[kind(name)].append(ms)
            err[kind(name)] += 0 if ok else 1
        for k, v in by.items():
            step["kinds"][k] = {"n": len(v), "p50": _pct(v, 50), "p95": _pct(v, 95), "max": round(max(v)), "errors": err[k]}
        for name, _, _ in rows:
            if name.startswith("speaking outcome"):
                o = name.split(": ", 1)[1]
                step["speaking_outcomes"][o] = step["speaking_outcomes"].get(o, 0) + 1
        out.append(step)
    Path(OUT).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")


class Steps(LoadTestShape):
    def tick(self):  # noqa: ANN201
        t = self.get_run_time()
        i = int(t // STEP_S)
        if i >= len(STEPS):
            return None
        _stage["i"] = i
        return STEPS[i], max(5, STEPS[i] // 5)


def pause(lo: float, hi: float) -> None:
    time.sleep(random.uniform(lo, hi))


class Person(SequentialTaskSet):
    token: str | None = None
    lid: str | None = None
    opened = False

    def on_start(self) -> None:
        self.ip = f"10.{random.randint(0, 255)}.{random.randint(0, 255)}.{random.randint(1, 254)}"
        self.email = f"cap-{TAG}-{next(_counter)}@load.invalid"
        self._open_app()
        self._signup()

    def _h(self) -> dict[str, str]:
        h = {"X-Load-Ip": self.ip}
        if self.token:
            h["Authorization"] = f"Bearer {self.token}"
        return h

    def _open_app(self) -> None:
        page = self.client.get("/", headers=self._h(), name="static: page")
        m = re.search(r'src="\./(assets/index-[^"]+\.js)"', page.text or "")
        if m:
            self.client.get("/" + m.group(1), headers={**self._h(), "Accept-Encoding": "gzip"}, name="static: app script")
        self.client.get("/exhibit-config.js", headers=self._h(), name="static: exhibit-config")

    def _signup(self) -> None:
        body = {"email": self.email, "password": PASSWORD, "client": "android", "deviceName": "cap", "acceptTerms": True}
        with self.client.post("/api/v1/auth/token/signup", json=body, headers=self._h(), name="signup", catch_response=True) as r:
            if r.status_code != 201:
                r.failure(f"signup {r.status_code}")
                return
            b = r.json()
            self.token, self.refresh, self.expires = b["accessToken"], b["refreshToken"], time.time() + b["expiresIn"] - 60
        ls = self.client.get("/api/v1/learners", headers=self._h(), name="api: learners")
        if ls.status_code == 200 and ls.json():
            self.lid = ls.json()[0]["id"]
            for k in ("health_data", "recording_storage"):
                self.client.post("/api/v1/consents", json={"kind": k, "version": "2026-12", "granted": True, "learnerId": self.lid},
                                 headers=self._h(), name="api: consent")

    def _fresh(self) -> None:
        if self.token and time.time() > self.expires:
            r = self.client.post("/api/v1/auth/token/refresh", json={"refreshToken": self.refresh}, headers={"X-Load-Ip": self.ip},
                                 name="api: refresh")
            if r.status_code == 200:
                b = r.json()
                self.token, self.refresh, self.expires = b["accessToken"], b["refreshToken"], time.time() + b["expiresIn"] - 60

    def _api(self, method: str, path: str, name: str, **kw):  # noqa: ANN003, ANN201
        self._fresh()
        with self.client.request(method, "/api/v1" + path, headers={**self._h(), **kw.pop("headers", {})}, name=name,
                                 catch_response=True, **kw) as r:
            if r.status_code >= 400:
                r.failure(f"{r.status_code}")
            return r

    @task
    def today(self) -> None:
        if not (self.token and self.lid):
            self._signup()
            return
        self._api("GET", "/app/version?platform=android&version=1.0.0", "api: today")
        self._api("GET", "/learners", "api: today")
        self._api("GET", "/me/entitlements", "api: today")
        self._api("GET", f"/learners/{self.lid}/progress", "api: today")
        self._api("GET", f"/learners/{self.lid}/homework", "api: today")
        pause(2, 5)

    @task
    def listening(self) -> None:
        if not self.lid:
            return
        start = int(time.time() * 1000)
        trials = []
        for k in range(10):
            if TTS:
                self.client.get(f"/dev-tts/{random.choice(TTS)}", headers=self._h(), name="static: voice clip")
            pause(2, 4)
            picked = "사" if random.random() < 0.8 else "자"
            trials.append({"at": start + (k + 1) * 3000, "contrast": "ㅅ·ㅈ·ㅊ", "options": ["사", "자", "차"], "answer": "사",
                           "picked": picked, "correct": picked == "사", "retest": False, "hinted": False,
                           "ms": random.randint(600, 2400), "voice": "f1"})
        session = {"id": uuid.uuid4().hex[:16], "unit": "s-j-ch", "title": "용량 시험", "focus": "ㅅ·ㅈ·ㅊ", "startedAt": start,
                   "endedAt": int(time.time() * 1000), "effort": 3, "trials": trials}
        self._api("POST", f"/learners/{self.lid}/practice-log", "api: save practice", json={"sessions": [session]})

    @task
    def speaking(self) -> None:
        if not (self.lid and RECORDINGS):
            return
        for _ in range(3):
            wav, sentence = random.choice(RECORDINGS)
            t0 = time.perf_counter()
            r = self._api("POST", f"/learners/{self.lid}/speaking/check", "speaking: score", params={"text": sentence}, data=wav,
                          headers={"Content-Type": "audio/wav"})
            if r.status_code == 200:
                s = r.json().get("scorer") or {}
                outcome = "scored" if s.get("status") == "scored" else f"no score ({s.get('abstain') or s.get('status')})"
            else:
                outcome = f"http {r.status_code}"
            events.request.fire(request_type="RESULT", name=f"speaking outcome: {outcome}",
                                response_time=(time.perf_counter() - t0) * 1000, response_length=0, exception=None, context={})
            pause(4, 8)

    @task
    def review(self) -> None:
        if not self.lid:
            return
        due = self._api("GET", f"/learners/{self.lid}/review/due", "api: review")
        if due.status_code == 200 and due.json().get("cards"):
            card = due.json()["cards"][0]
            self._api("POST", f"/learners/{self.lid}/review/answer", "api: review",
                      json={"clientAttemptId": uuid.uuid4().hex, "cardKey": card["cardKey"], "response": "x", "grade": 3})
        pause(1, 3)

    @task
    def situation(self) -> None:
        if self.lid and random.random() < GEN_SHARE:
            self._api("POST", "/gen/situation", "gen: my situation (mock)",
                      json={"situation": f"카페에서 따뜻한 음료를 주문하는 상황 {uuid.uuid4().hex[:6]}", "turns": 4})
            pause(5, 10)

    @task
    def rest(self) -> None:
        pause(20, 40)


class Phone(HttpUser):
    tasks = [Person]
    wait_time = constant(0)
