"""``python -m clipqa check``: the content pipeline's gate for new recordings / TTS before they enter contentClips.json.

Input: JSONL, one clip per line: {"id": "<16 hex>", "text": "<intended text>", "voice": "f1", "path": "<file>"}
(``path`` relative to --audio-root; any format soundfile reads: WAV, FLAC, Ogg Opus). Output:

- ``--out``: verdict JSON (no audio): per clip ``ok``, ``qa`` (reason codes), the measured numbers and ``syl``;
  plus the tool/model versions and the thresholds used. Flagged clips go to a person to listen to — the tool only
  decides what needs ears, it does not replace them (docs/03-ml/clip-qa.md §한계).
- ``--index-out``: the clips that passed, in contentClips.json's format (text → voice → {id, ms, syl}).
"""
from __future__ import annotations

import json
from pathlib import Path

from . import __version__, align, audio, measure, rules
from . import text as T

KEEP = ("durMs", "leadMs", "trailMs", "activeDb", "peakDb", "nClip", "snrDb", "endDb", "cer", "llr", "gop",
        "lastConf", "minConf", "blankRatio", "aligned")


def check_one(y, text: str, models) -> dict:
    m = measure.measure(y, text, models)
    flags = rules.judge(m, text)
    out = {"ok": not flags, "qa": flags, "metrics": {k: m[k] for k in KEEP if k in m}}
    if T.syllable_count(text) > 1 and m.get("syl"):
        out["syl"] = align.lead_starts(m["syl"], rules.TH["sylLeadMs"])
    return out


def main(a, models) -> int:
    root = Path(a.audio_root) if a.audio_root else None
    items = [json.loads(x) for x in Path(a.items).read_text(encoding="utf-8").splitlines() if x.strip()]
    clips, index = [], {}
    for it in items:
        p = Path(it.get("path") or it["file"])
        if root and not p.is_absolute():
            p = root / p
        rec = {"id": it["id"], "text": it["text"], "voice": it.get("voice")}
        try:
            y = audio.load(p)
        except Exception as exc:  # unreadable file: flagged, never indexed
            clips.append({**rec, "ok": False, "qa": ["unreadable"], "error": type(exc).__name__})
            continue
        r = check_one(y, it["text"], models)
        clips.append({**rec, **r})
        if r["ok"] and it.get("voice"):
            ref = {"id": it["id"], "ms": r["metrics"]["durMs"]}
            if r.get("syl"):
                ref["syl"] = r["syl"]
            index.setdefault(it["text"], {})[it["voice"]] = ref
    flagged = [c for c in clips if not c["ok"]]
    counts: dict[str, int] = {}
    for c in flagged:
        for q in c["qa"]:
            counts[q] = counts.get(q, 0) + 1
    out = {
        "tool": f"ml/clip-qa {__version__}",
        "models": {k: v[:12] for k, v in models.sha256.items()},
        "rules": rules.VERSION,
        "thresholds": rules.describe(),
        "summary": {"clips": len(clips), "passed": len(clips) - len(flagged), "flagged": len(flagged), "byReason": counts},
        "clips": clips,
    }
    Path(a.out).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    if a.index_out:
        Path(a.index_out).write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(out["summary"], ensure_ascii=False))
    return 0
