"""``python -m clipqa report``: the rules over every dev clip → out/report.json (summary + the flagged clips, no audio)
and apps/web/src/data/devClipsQa.json (the dev index generator's overlay: per clip id, `syl` and `qa`).

Then ``node apps/web/scripts/dev-index.mjs`` folds the overlay into devClips.json.
"""
from __future__ import annotations

import json
from collections import Counter
from datetime import date

from . import REPO, __version__, align, collect, rules
from . import text as T

OUT = REPO / "ml" / "clip-qa" / "out"
WEB = REPO / "apps" / "web" / "src" / "data"
SHOW = ("cer", "llr", "gop", "minConf", "lastConf", "endDb", "trailMs", "leadMs", "snrDb", "nClip", "activeDb")


HEARD = REPO / "ml" / "clip-qa" / "heard.json"  # a person's verdicts after listening: {clip id: {"ok": bool, "by", "date", "note"}}


def _pct(n: int, d: int) -> float:
    return round(100.0 * n / max(1, d), 1)


def main() -> None:
    dev = collect.rows("dev")
    index = json.loads((WEB / "devClips.json").read_text(encoding="utf-8"))
    in_index = {ref["id"]: (text, v) for text, vs in index.items() for v, ref in vs.items()}
    texts = set(index)
    overlay: dict[str, dict] = {}
    flagged = []
    by_reason: Counter = Counter()
    by_voice: Counter = Counter()
    by_bucket: Counter = Counter()
    n_voice: Counter = Counter(r["voice"] for r in dev)
    n_bucket: Counter = Counter(r["bucket"] for r in dev)
    for r in dev:
        q = rules.judge(r, r["text"])
        entry: dict = {}
        if r["text"] in texts and T.syllable_count(r["text"]) > 1 and r.get("syl"):
            entry["syl"] = align.lead_starts(r["syl"], rules.TH["sylLeadMs"])
        if q:
            entry["qa"] = q
            by_reason.update(q)
            by_voice[r["voice"]] += 1
            by_bucket[r["bucket"]] += 1
            flagged.append({"id": r["id"], "voice": r["voice"], "text": r["text"], "qa": q, "inIndex": r["id"] in in_index,
                            **{k: r[k] for k in SHOW if k in r}})
        if entry:
            overlay[r["id"]] = entry

    # what the web index loses: clips flagged, and texts left with no playable practice voice
    idx_flagged = [f for f in flagged if f["inIndex"]]
    gone = []
    for text, vs in index.items():
        voices = [v for v, ref in vs.items() if v != "m3"]
        if voices and all(any(f["id"] == vs[v]["id"] for f in idx_flagged) for v in voices):
            gone.append(text)
    # texts where (almost) every voice is flagged: more likely the recogniser or the pronunciation rule than five
    # separate bad clips, so a person should listen before anything is re-made
    n_text = Counter(r["text"] for r in dev)
    f_text = Counter(f["text"] for f in flagged)
    systematic = sorted(t for t, k in f_text.items() if n_text[t] >= 3 and k >= 0.8 * n_text[t])
    validation = json.loads((OUT / "validation.json").read_text(encoding="utf-8")) if (OUT / "validation.json").exists() else None
    report = {
        "generated": date.today().isoformat(),
        "tool": f"ml/clip-qa {__version__}",
        "rules": rules.VERSION,
        "thresholds": rules.describe(),
        "library": {"clips": len(dev), "byVoice": dict(n_voice), "byBucket": dict(n_bucket),
                    "note": "old app Supertonic clips (dev only); every clip already passed the old app's Whisper large-v3 + D-GOP gate (2026-10)"},
        "flagged": {
            "clips": len(flagged), "pct": _pct(len(flagged), len(dev)),
            "byReason": dict(by_reason.most_common()),
            "byVoicePct": {v: _pct(by_voice[v], n_voice[v]) for v in sorted(n_voice)},
            "byBucketPct": {b: _pct(by_bucket[b], n_bucket[b]) for b in sorted(n_bucket)},
        },
        "devIndex": {"clips": len(in_index), "flagged": len(idx_flagged), "pct": _pct(len(idx_flagged), len(in_index)),
                     "textsWithoutPracticeVoice": gone},
        "systematicTexts": {"note": "≥ 80 % of a text's voices flagged: listen first (recogniser / pronunciation-rule doubt)",
                            "texts": {t: f"{f_text[t]}/{n_text[t]}" for t in systematic}},
        "validation": validation and {k: validation[k] for k in ("test", "reverse", "boundary") if k in validation},
        "flaggedClips": sorted(flagged, key=lambda f: (not f["inIndex"], f["text"], f["voice"])),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    lines = [f'"{k}":{json.dumps(v, ensure_ascii=False, separators=(",", ":"))}' for k, v in sorted(overlay.items())]
    head = {"version": 1, "tool": f"ml/clip-qa {__version__}", "rules": rules.VERSION,
            "doc": "docs/03-ml/clip-qa.md", "note": "written by python -m clipqa report; read by apps/web/scripts/dev-index.mjs"}
    body = "{\n" + ",\n".join(f'"{k}":{json.dumps(v, ensure_ascii=False)}' for k, v in head.items()) + ',\n"clips":{\n' + ",\n".join(lines) + "\n}}\n"
    (WEB / "devClipsQa.json").write_text(body, encoding="utf-8")
    print(json.dumps({"flagged": report["flagged"], "devIndex": {k: v for k, v in report["devIndex"].items()}}, ensure_ascii=False))
