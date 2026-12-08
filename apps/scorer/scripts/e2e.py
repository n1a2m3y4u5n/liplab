"""End-to-end through the web origin: Vite (5173, /api proxy) → API (8000) → scorer (8100).

    apps/scorer/.venv/Scripts/python apps/scorer/scripts/e2e.py   (httpx comes with transformers) [--base http://127.0.0.1:5173] [--out var/e2e.json]

Signs up a throwaway dev account, then POSTs app-like takes (the TTS recordings in var/recordings with a 0.5 s lead,
0.6 s tail and a −55 dBFS noise floor — SYNTHETIC speech, label it so) to /learners/{id}/speaking/check?text=…, plus a
wrong sentence, silence and noise only. Measures wall time per request (≈ end of recording → result, minus the
browser's own resample/encode). Respects the API's per-user limit (10 at once, then one per 6 s).
"""
from __future__ import annotations

import argparse
import io
import json
import time
import uuid
import wave
from pathlib import Path

import httpx
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SR = 16000
RNG = np.random.default_rng(11)


def wav(y: np.ndarray) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
    return buf.getvalue()


def read(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as w:
        return np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32) / 32768


def take(speech: np.ndarray, lead=0.5, tail=0.6) -> np.ndarray:
    y = np.concatenate([np.zeros(int(lead * SR), np.float32), speech, np.zeros(int(tail * SR), np.float32)])
    return y + (RNG.standard_normal(len(y)) * 10 ** (-55 / 20)).astype(np.float32)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:5173")
    ap.add_argument("--out", default=str(ROOT / "var" / "e2e.json"))
    ap.add_argument("--n", type=int, default=20)
    a = ap.parse_args()
    sents = dict(l.split("\t", 1) for l in (ROOT / "var" / "sentences.txt").read_text(encoding="utf-8").splitlines() if l.strip())
    recs = [(p, p.stem.split("_")[1]) for p in sorted((ROOT / "var" / "recordings").glob("*_r0.wav"))]
    c = httpx.Client(base_url=a.base + "/api/v1", headers={"Origin": a.base}, timeout=30, trust_env=False)
    email = f"e2e-{uuid.uuid4().hex[:8]}@example.com"
    r = c.post("/auth/signup", json={"email": email, "password": "quiet-river-42-lamp", "acceptTerms": True, "client": "web"})
    r.raise_for_status()
    csrf = r.json()["csrfToken"]
    # The session cookie is `__Host-…; Secure`: browsers send it to http://127.0.0.1 (a secure context), httpx does not,
    # so pass it by hand. Never printed.
    c.headers["Cookie"] = "; ".join(v.split(";", 1)[0] for k, v in r.headers.multi_items() if k.lower() == "set-cookie")
    c.cookies.clear()
    lid = c.get("/learners").json()[0]["id"]

    def check(data: bytes, text: str | None) -> tuple[int, dict, float]:
        params = {"text": text} if text is not None else None
        for _ in range(30):
            t0 = time.perf_counter()
            try:
                resp = c.post(f"/learners/{lid}/speaking/check", params=params, content=data,
                              headers={"Content-Type": "audio/wav", "X-CSRF-Token": csrf})
            except httpx.RemoteProtocolError:  # a 429 sent before the body was read can drop the proxied connection
                time.sleep(6.2)
                continue
            ms = (time.perf_counter() - t0) * 1000
            if resp.status_code != 429:
                return resp.status_code, resp.json(), ms
            time.sleep(float(resp.headers.get("Retry-After", "6")) + 0.2)
        raise SystemExit("rate limited for too long")

    out: dict = {"note": "audio = SYNTHETIC TTS (Windows Microsoft Heami ko-KR) made app-like (lead/tail, -55 dBFS floor)",
                 "base": a.base}
    p, sid = recs[2]
    y = read(p)
    status, body, ms = check(wav(take(y)), sents[sid])
    out["correct"] = {"file": p.name, "text": sents[sid], "status": status, "ms": round(ms), "body": body}
    other = [s for s in sents if s != sid][4]
    status, body, ms = check(wav(take(y)), sents[other])
    out["wrong_sentence"] = {"file": p.name, "text": sents[other], "status": status, "ms": round(ms), "body": body}
    status, body, ms = check(wav((RNG.standard_normal(2 * SR) * 10 ** (-70 / 20)).astype(np.float32)), sents[sid])
    out["silence"] = {"status": status, "ms": round(ms), "body": body}
    status, body, ms = check(wav((RNG.standard_normal(2 * SR) * 10 ** (-25 / 20)).astype(np.float32)), sents[sid])
    out["noise_only"] = {"status": status, "ms": round(ms), "body": body}
    status, body, ms = check(wav(take(y)), None)
    out["no_text"] = {"status": status, "ms": round(ms), "body": body}

    lat, outcomes, lengths = [], [], []
    for i in range(a.n):
        if i % 5 == 4:  # every fifth: a ~9-10 s take (several sentences read back to back)
            parts, texts, tot = [], [], 0.0
            for q, s in recs[i % len(recs):] + recs:
                y2 = read(q)
                if tot + len(y2) / SR > 8.6:
                    break
                parts.append(y2)
                texts.append(sents[s])
                tot += len(y2) / SR
            data, text, secs = wav(take(np.concatenate(parts), 0.4, 0.4)), " ".join(texts), tot + 0.8
        else:
            q, s = recs[i % len(recs)]
            y2 = take(read(q))
            data, text, secs = wav(y2), sents[s], len(y2) / SR
        status, body, ms = check(data, text)
        lat.append(ms)
        lengths.append(round(secs, 2))
        sc = body.get("scorer") or {}
        outcomes.append(sc.get("band") or sc.get("abstain") or f"http_{status}")
    xs = sorted(lat)
    out["latency"] = {"n": len(xs), "p50": round(xs[len(xs) // 2]), "p95": round(xs[min(len(xs) - 1, int(0.95 * len(xs)))]),
                      "max": round(xs[-1]), "takeSeconds": [min(lengths), max(lengths)], "outcomes": outcomes}
    Path(a.out).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
