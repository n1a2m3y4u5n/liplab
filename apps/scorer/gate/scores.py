"""Scorer outputs for the gate: call the local scorer (127.0.0.1) or read a cached JSONL.

Cache line (one per manifest row key, numbers only — no audio, no text):
  {"key", "status": "scored"|"abstain", "abstain": reason|null, "display", "raw", "band", "calibration",
   "phones": [{"token", "chip"}], "snrDb"}
The token is read the way the API reads it (LIPLAB_SCORER_TOKEN, else LIPLAB_SCORER_TOKEN_FILE, else
apps/scorer/var/scorer.token) and is never printed or written anywhere.
"""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import quote

from .manifest import Row

SCORER_ROOT = Path(__file__).resolve().parents[1]


class ScorerUnavailable(RuntimeError):
    pass


def read_token(env: dict | None = None) -> str:
    e = os.environ if env is None else env
    tok = (e.get("LIPLAB_SCORER_TOKEN") or "").strip()
    if tok:
        return tok
    path = Path(e.get("LIPLAB_SCORER_TOKEN_FILE") or SCORER_ROOT / "var" / "scorer.token")
    if path.is_file():
        tok = path.read_text(encoding="ascii").strip()
        if tok:
            return tok
    raise ScorerUnavailable("scorer token not found: set LIPLAB_SCORER_TOKEN or start the scorer once (dev token file)")


def slim(key: str, result: dict) -> dict:
    th = result.get("therapist") or {}
    q = result.get("quality") or {}
    return {"key": key, "status": result.get("status"), "abstain": result.get("abstain"),
            "display": th.get("display"), "raw": th.get("raw"), "band": result.get("band"),
            "calibration": result.get("calibration"),
            "phones": [{"token": p["token"], "chip": p["chip"]} for p in th.get("phones", [])],
            "snrDb": q.get("snrDb")}


def load_cache(path: Path) -> dict[str, dict]:
    out: dict[str, dict] = {}
    if path.is_file():
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                d = json.loads(line)
                out[d["key"]] = d
    return out


def score_http(rows: list[Row], audio_root: Path, base: str, cache_path: Path, token: str | None = None,
               timeout_s: float = 60.0, log=print) -> dict[str, dict]:
    """Score every sentence row not yet in the cache; append each result to the cache as it arrives (resumable)."""
    cache = load_cache(cache_path)
    todo = [r for r in rows if r.task == "sentence" and r.key not in cache]
    if not todo:
        return cache
    token = token or read_token()
    try:
        with urllib.request.urlopen(base.rstrip("/") + "/health", timeout=5) as resp:
            health = json.loads(resp.read())
    except (urllib.error.URLError, OSError) as exc:
        raise ScorerUnavailable(f"scorer not reachable at {base} ({type(exc).__name__})") from None
    if not health.get("ready"):
        raise ScorerUnavailable(f"scorer at {base} is not ready (status {health.get('status')})")
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.perf_counter()
    with cache_path.open("a", encoding="utf-8") as fh:
        for i, r in enumerate(todo, 1):
            data = (audio_root / r.file).read_bytes()
            req = urllib.request.Request(f"{base.rstrip('/')}/v1/score?text={quote(r.text)}", data=data, method="POST",
                                         headers={"X-Scorer-Token": token, "Content-Type": "audio/wav"})
            for attempt in range(60):
                try:
                    with urllib.request.urlopen(req, timeout=timeout_s) as resp:
                        result = json.loads(resp.read())
                    break
                except urllib.error.HTTPError as exc:
                    if exc.code == 503:          # busy / loading: wait and retry
                        time.sleep(min(5.0, 0.25 * (attempt + 1)))
                        continue
                    if exc.code == 401:
                        raise ScorerUnavailable("scorer refused the token (401)") from None
                    raise ScorerUnavailable(f"scorer answered HTTP {exc.code}") from None
            else:
                raise ScorerUnavailable("scorer stayed busy")
            line = slim(r.key, result)
            cache[r.key] = line
            fh.write(json.dumps(line, ensure_ascii=False) + "\n")
            if i % 50 == 0 or i == len(todo):
                log(f"  scored {i}/{len(todo)} ({time.perf_counter() - t0:.0f}s)")
    return cache


def load_machine(paths: list[Path]) -> dict[str, dict]:
    """Pair-check / VOT outputs keyed by manifest `file`: {"file", "pair_choice"} or {"file", "vot_est_ms"}."""
    out: dict[str, dict] = {}
    for p in paths:
        for line in Path(p).read_text(encoding="utf-8").splitlines():
            if line.strip():
                d = json.loads(line)
                out.setdefault(str(d["file"]).replace("\\", "/"), {}).update({k: v for k, v in d.items() if k != "file"})
    return out
