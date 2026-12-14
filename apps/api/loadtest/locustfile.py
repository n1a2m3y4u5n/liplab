"""Load scenario for 200 concurrent learners (docs/ops/load-test.md).

One virtual learner: log in (app token login) -> "today" screen (the calls Home makes) -> record one listening session
(practice-log sync) -> one speaking check with the reference score -> review -> rest, then again.

    LIPLAB_LOAD_HOST=http://127.0.0.1:8200 LIPLAB_LOAD_RECORDINGS=<folder with *.wav + sentences.txt> \
    locust -f loadtest/locustfile.py --headless -u 200 -r 5 -t 4m --csv var/load/run1

Accounts are created on first use (``load-<n>@load.invalid``) and reused afterwards. Every learner presents its own fake
client address in ``X-Load-Ip`` (the API under test is started with LIPLAB_TRUSTED_IP_HEADER=x-load-ip) so the per-IP
limits count real-world-like separate phones, not one test machine. Recordings are synthetic (TTS) clips kept outside the
repository; the speaking check sends them as 16 kHz mono WAV like the app does.
"""
from __future__ import annotations

import itertools
import os
import random
import time
import uuid
from pathlib import Path

from locust import HttpUser, SequentialTaskSet, between, events, task

PASSWORD = "quiet-river-42-lamp"
HOST_TAG = os.environ.get("LIPLAB_LOAD_TAG", "a")
SPEED = float(os.environ.get("LIPLAB_LOAD_THINK", "1.0"))  # 1.0 = human-ish pauses, 0.2 = hammer
_counter = itertools.count(1)


def _load_recordings() -> list[tuple[bytes, str]]:
    folder = Path(os.environ.get("LIPLAB_LOAD_RECORDINGS", ""))
    sentences: dict[str, str] = {}
    sfile = folder / "sentences.txt"
    if sfile.is_file():
        for line in sfile.read_text(encoding="utf-8").splitlines():
            if "\t" in line:
                key, text = line.split("\t", 1)
                sentences[key] = text.strip()
    out = []
    for wav in sorted(folder.glob("tts_*_r0.wav")):
        key = wav.stem.removeprefix("tts_").removesuffix("_r0")
        if key in sentences:
            out.append((wav.read_bytes(), sentences[key]))
    return out


RECORDINGS = _load_recordings()


def think(lo: float, hi: float) -> None:
    time.sleep(random.uniform(lo, hi) * SPEED)


class Learner(SequentialTaskSet):
    token: str | None = None
    lid: str | None = None

    def on_start(self) -> None:
        self.ip = f"10.{random.randint(0, 255)}.{random.randint(0, 255)}.{random.randint(1, 254)}"
        n = self.user.number
        self.email = f"load-{HOST_TAG}-{n}@load.invalid"
        self._login()

    def _h(self) -> dict[str, str]:
        h = {"X-Load-Ip": self.ip}
        if self.token:
            h["Authorization"] = f"Bearer {self.token}"
        return h

    def _login(self) -> None:
        body = {"email": self.email, "password": PASSWORD, "client": "android", "deviceName": "load"}
        with self.client.post("/api/v1/auth/token/login", json=body, headers=self._h(), name="login", catch_response=True) as r:
            if r.status_code == 401:
                r.success()  # first run: no such account yet
                su = {**body, "acceptTerms": True}
                with self.client.post("/api/v1/auth/token/signup", json=su, headers=self._h(), name="signup (first run)", catch_response=True) as r2:
                    if r2.status_code != 201:
                        r2.failure(f"signup {r2.status_code}")
                        return
                    self._take(r2.json())
                self._consents()
                return
            if r.status_code != 200:
                r.failure(f"login {r.status_code}")
                return
            self._take(r.json())

    def _take(self, body: dict) -> None:
        self.token = body["accessToken"]
        self.refresh = body["refreshToken"]
        self.expires = time.time() + body["expiresIn"] - 60

    def _consents(self) -> None:
        lid = self.client.get("/api/v1/learners", headers=self._h(), name="learners").json()[0]["id"]
        for kind in ("health_data", "recording_storage"):
            self.client.post("/api/v1/consents", json={"kind": kind, "version": "2026-12", "granted": True, "learnerId": lid},
                             headers=self._h(), name="consent (first run)")

    def _fresh(self) -> None:
        """What the app's api client does: refresh shortly before the access token ends."""
        if self.token and time.time() > self.expires:
            with self.client.post("/api/v1/auth/token/refresh", json={"refreshToken": self.refresh}, headers={"X-Load-Ip": self.ip},
                                  name="refresh", catch_response=True) as r:
                if r.status_code == 200:
                    self._take(r.json())
                else:
                    r.failure(f"refresh {r.status_code}")

    def _get(self, path: str, name: str):
        self._fresh()
        return self.client.get("/api/v1" + path, headers=self._h(), name=name)

    @task
    def today(self) -> None:
        if not self.token:
            self._login()
            return
        self._get("/app/version?platform=android&version=1.0.0", "today: app/version")
        learners = self._get("/learners", "today: learners")
        if learners.status_code == 200 and learners.json():
            self.lid = learners.json()[0]["id"]
        self._get("/me/entitlements", "today: entitlements")
        if self.lid:
            self._get(f"/learners/{self.lid}/progress", "today: progress")
            self._get(f"/learners/{self.lid}/homework", "today: homework")
        think(1, 3)

    @task
    def listening_record(self) -> None:
        if not (self.token and self.lid):
            return
        self._fresh()
        now = int(time.time() * 1000)
        start = now - 12 * 60_000
        trials = [
            {"at": start + (k + 1) * 8_000, "contrast": "ㅅ·ㅈ·ㅊ", "options": ["사", "자", "차"], "answer": "사",
             "picked": "사" if random.random() < 0.8 else "자", "correct": True, "retest": False, "hinted": False,
             "ms": random.randint(600, 2400), "voice": random.choice(["f1", "m1"])}
            for k in range(10)
        ]
        for t in trials:
            t["correct"] = t["picked"] == t["answer"]
        session = {"id": uuid.uuid4().hex[:16], "unit": "s-j-ch", "title": "부하 시험", "focus": "ㅅ·ㅈ·ㅊ", "startedAt": start,
                   "endedAt": start + 11 * 60_000, "effort": 3, "trials": trials}
        with self.client.post(f"/api/v1/learners/{self.lid}/practice-log", json={"sessions": [session]}, headers=self._h(),
                              name="listening: record session", catch_response=True) as r:
            if r.status_code != 200:
                r.failure(f"{r.status_code} {r.text[:120]}")
        think(2, 6)

    @task
    def speaking(self) -> None:
        if not (self.token and self.lid and RECORDINGS):
            return
        self._fresh()
        wav, sentence = random.choice(RECORDINGS)
        headers = {**self._h(), "Content-Type": "audio/wav"}
        t0 = time.perf_counter()
        with self.client.post(f"/api/v1/learners/{self.lid}/speaking/check", params={"text": sentence}, data=wav, headers=headers,
                              name="speaking: score", catch_response=True) as r:
            if r.status_code == 503:
                r.failure("503 busy (Retry-After)")
                outcome = "503"
            elif r.status_code != 200:
                r.failure(f"{r.status_code} {r.text[:120]}")
                outcome = str(r.status_code)
            else:
                s = (r.json().get("scorer") or {})
                outcome = s.get("status") if s.get("status") == "scored" else f"abstain:{s.get('abstain')}"
        events.request.fire(request_type="RESULT", name=f"speaking outcome: {outcome}", response_time=(time.perf_counter() - t0) * 1000,
                            response_length=0, exception=None, context={})
        think(2, 5)

    @task
    def review(self) -> None:
        if not (self.token and self.lid):
            return
        due = self._get(f"/learners/{self.lid}/review/due", "review: due")
        if due.status_code == 200 and due.json().get("cards"):
            card = due.json()["cards"][0]
            self._fresh()
            self.client.post(f"/api/v1/learners/{self.lid}/review/answer",
                             json={"clientAttemptId": uuid.uuid4().hex, "cardKey": card["cardKey"], "response": "x", "grade": 3},
                             headers=self._h(), name="review: answer")
        think(1, 3)

    @task
    def rest(self) -> None:
        think(8, 25)  # between sessions the phone sleeps; the next round starts with the "today" screen again



class Phone(HttpUser):
    tasks = [Learner]
    wait_time = between(0.5, 1.5)

    def on_start(self) -> None:
        self.number = next(_counter)
