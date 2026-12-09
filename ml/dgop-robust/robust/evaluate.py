"""Score every item under every condition with one model pair; one row per (item, condition) in a JSONL cache.

Per row: the correct target (status, abstain reason, display score, band, per-sound values), the two substitution
probes (display, and the substituted sound's own value), the two other-sentence probes, and — for the shipped models
only, on conditions that keep the length — the 'clean alignment' diagnosis: the perturbed take scored on the clean
take's trim and alignment, which separates what the scorer loses from what the aligner loses.
"""
from __future__ import annotations

import json
import time

import numpy as np

from liplab_scorer import jamo

from . import engine as eng
from . import paths, perturb, segments

CONTENT_ABSTAIN = {"mismatch", "alignment"}


def _brief(r: dict) -> dict:
    if r["status"] != "scored":
        return {"st": "abstain", "why": r.get("abstain"), "snr": r.get("quality", {}).get("snrDb")}
    t = r["therapist"]
    return {"st": "scored", "d": t["display"], "raw": t["raw"], "band": r["band"], "mm": r["quality"].get("mismatch"), "snr": r["quality"].get("snrDb")}


def _value_at(r: dict, tokens: list[str], pos: int) -> float | None:
    if r["status"] != "scored":
        return None
    k = sum(1 for t in tokens[:pos] if jamo.is_scorable(t))
    ph = r["therapist"]["phones"]
    return ph[k]["value"] if k < len(ph) else None


def run(engine, set_name: str, items: list[dict], conds: list[str], out_name: str, diagnose: bool = False, limit: int | None = None) -> str:
    pool = segments.babble_talkers(set_name)
    f = paths.cache("rows", f"{out_name}.jsonl")
    done = set()
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            r = json.loads(line)
            done.add((r["item"], r["cond"]))
    t0 = time.perf_counter()
    n_new = 0
    with open(f, "a", encoding="utf-8") as out:
        for i, it in enumerate(items[:limit] if limit else items):
            talkers = segments.talkers_for(pool, it["spk"], it["id"])
            clean_take = None
            for cond in conds:
                if (it["id"], cond) in done:
                    continue
                take = perturb.make_take(it["words"], cond, segments.seed_of("take", it["id"], cond), talkers)
                toks = jamo.text_to_tokens(it["text"])
                rc = eng.score_take(engine, take, it["text"])
                row = {"item": it["id"], "spk": it["spk"], "set": set_name, "cond": cond, "syl": it["syl"], "c": _brief(rc)}
                if rc["status"] == "scored":
                    row["c"]["vals"] = [p["value"] for p in rc["therapist"]["phones"]]
                subs = []
                for s in it["subs"]:
                    rs = eng.score_take(engine, take, it["text"], tokens=s["tokens"])
                    subs.append({**_brief(rs), "kind": s["kind"], "v": _value_at(rs, s["tokens"], s["pos"]), "v0": _value_at(rc, toks, s["pos"])})
                row["s"] = subs
                row["m"] = [_brief(eng.score_take(engine, take, t)) for t in it["mismatch"]]
                if diagnose and cond != "clean" and cond in perturb.SAME_LENGTH:
                    if clean_take is None:
                        clean_take = perturb.make_take(it["words"], "clean", segments.seed_of("take", it["id"], "clean"), talkers)
                    tw = eng.trim_window(clean_take)
                    a_clean, _ = engine.log_probs(eng.signal.normalize(clean_take[tw[0] : tw[1]]))
                    ro = eng.score_take(engine, take, it["text"], trim_window=tw, aligner_lp=a_clean)
                    rt = eng.score_take(engine, take, it["text"], trim_window=tw)
                    row["oracle"] = _brief(ro)  # clean trim + clean alignment, perturbed scorer
                    row["sametrim"] = _brief(rt)  # clean trim only
                out.write(json.dumps(row, ensure_ascii=False) + "\n")
                n_new += 1
            if i % 50 == 0:
                out.flush()
                el = time.perf_counter() - t0
                print(f"[{out_name}] {i + 1}/{len(items)} items, {n_new} rows, {el:.0f} s", flush=True)
    return str(f)


def load_rows(out_name: str) -> list[dict]:
    f = paths.cache("rows", f"{out_name}.jsonl")
    return [json.loads(l) for l in f.read_text(encoding="utf-8").splitlines()]
