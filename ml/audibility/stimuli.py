"""Stimuli for the machine listener: the old app's synthetic clips (DEV ONLY, licence unconfirmed).

- The clips are read in place from ``LIPLAB_OLD_SOUND`` (default D:/work/liplab-old/backend/data/sound) and decoded
  to 16 kHz into a cache **outside the repo** (``LIPLAB_ML_CACHE``, default <system temp>/liplab-audibility-cache).
  No audio, path list or per-clip number is ever written under the repo; only aggregates are (run_listener.py).
- Texts: every manifest text of 1–3 Hangul syllables the D-GOP label path can pronounce, in every voice it has.
- Items (closed-set questions, scored by listener.ctc_loglik):
  * ``id``   identification — one position's jamo swapped for every jamo of its class (18 initials, 21 vowels,
             7 finals), the rest of the word given. Unit = the token at that position.
  * ``set``  a ladder contrast set exactly as the app plays it (the clip is one of the set's syllables, the options
             are the set). Unit = the set key ('사/자/차').
  * ``ctx``  the same contrast in a matching syllable inside another word (same vowel and final for an initial
             contrast, and so on), the other options made by swapping that jamo. Unit = the set key.
"""
from __future__ import annotations

import json
import os
import re
import tempfile
from pathlib import Path

import numpy as np

from ladder import all_sets
from listener import jamo

OLD_SOUND = Path(os.environ.get("LIPLAB_OLD_SOUND", "D:/work/liplab-old/backend/data/sound"))
CACHE = Path(os.environ.get("LIPLAB_ML_CACHE", Path(tempfile.gettempdir()) / "liplab-audibility-cache"))
REPO = Path(__file__).resolve().parents[2]
VOICES = ("f1", "m1", "f2", "m2", "m3")
MAX_SYL = 3
ONSETS = ["o:" + j for j in jamo.ONSETS]
NUCLEI = ["n:" + j for j in jamo.NUCLEI]
CODAS = ["c:" + j for j in jamo.CODAS]
CLASS = {"o": ONSETS, "n": NUCLEI, "c": CODAS}

if CACHE.resolve().is_relative_to(REPO.resolve()):
    raise RuntimeError("LIPLAB_ML_CACHE must be outside the repo (decoded audio may never enter it)")


def manifest_clips() -> list[dict]:
    m = json.loads((OLD_SOUND / "manifest.json").read_text(encoding="utf-8"))
    out = []
    for voice, texts in m["clips"].items():
        if voice not in VOICES:
            continue
        for text, c in texts.items():
            n = len(re.findall("[가-힣]", text))
            if not 1 <= n <= MAX_SYL or jamo.unsupported_chars(text) or not jamo.text_to_tokens(text):
                continue
            out.append({"id": c["id"], "voice": voice, "text": text})
    out.sort(key=lambda c: (c["text"], c["voice"]))
    return out


def decode_all(clips: list[dict]) -> dict[str, np.ndarray]:
    """id → float32 16 kHz mono, trimmed like the scorer (0.5 s lead cap, 50 ms tail). Cached outside the repo."""
    import soundfile as sf
    from scipy.signal import resample_poly

    from listener import REPO as _  # noqa: F401  (ensures the scorer package path is set)
    from liplab_scorer import signal as dsignal

    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / "clips16k.npz"
    have: dict[str, np.ndarray] = {}
    if path.exists():
        with np.load(path) as z:
            have = {k: z[k] for k in z.files}
    missing = [c for c in clips if c["id"] not in have]
    for c in missing:
        y, sr = sf.read(OLD_SOUND / "clips" / f"{c['id']}.ogg", dtype="float32", always_2d=True)
        y = y.mean(axis=1)
        if sr != 16000:
            g = np.gcd(int(sr), 16000)
            y = resample_poly(y, 16000 // g, int(sr) // g).astype(np.float32)
        y, _off = dsignal.trim(y)
        have[c["id"]] = y.astype(np.float32)
    if missing:
        np.savez(path, **have)
    return {c["id"]: have[c["id"]] for c in clips}


def _syllables(text: str) -> list[list[str]]:
    """pronounced (onset, nucleus, coda) per syllable, words joined (short texts are almost all one word)"""
    out: list[list[str]] = []
    for w in text.split():
        out += [list(s) for s in jamo.pronounced_syllables(w)]
    return out


def _tokens(syls: list[list[str]]) -> list[str]:
    toks: list[str] = []
    for o, n, c in syls:
        if o:
            toks.append("o:" + o)
        toks.append("n:" + n)
        if c:
            toks.append("c:" + c)
    return toks


def _set_contrast(s: list[str]) -> tuple[int, list[list[str]]] | None:
    """single-syllable set → (differing slot 0/1/2, pronounced syllable per member); None for count sets"""
    if any(len(x) != 1 for x in s):
        return None
    syls = [_syllables(x)[0] for x in s]
    diff = [k for k in range(3) if len({sy[k] for sy in syls}) > 1]
    return (diff[0], syls) if len(diff) == 1 else None


def items_for(clip: dict, sets: list[list[str]]) -> list[dict]:
    text = clip["text"]
    tokens = jamo.text_to_tokens(text)
    items: list[dict] = []
    # identification
    for j, tok in enumerate(tokens):
        cls = tok[0] if len(tok) > 2 and tok[1] == ":" else None
        if cls not in CLASS:
            continue
        opts = []
        for alt in CLASS[cls]:
            seq = list(tokens)
            seq[j] = alt
            opts.append(seq)
        items.append({"kind": "id", "unit": tok, "options": opts, "answer": CLASS[cls].index(tok)})
    syls = _syllables(text)
    for s in sets:
        key = "/".join(s)
        if text in s:  # exactly as the app plays it
            items.append({"kind": "set", "unit": key, "options": [jamo.text_to_tokens(x) for x in s], "answer": s.index(text)})
            continue
        sc = _set_contrast(s)
        if sc is None:
            continue
        slot, members = sc
        for i, sy in enumerate(syls):
            ctx_ok = all(sy[k] == members[0][k] for k in range(3) if k != slot)
            if not ctx_ok or sy[slot] not in [m[slot] for m in members]:
                continue
            opts = []
            for m in members:
                alt = [list(x) for x in syls]
                alt[i][slot] = m[slot]
                opts.append(_tokens(alt))
            items.append({"kind": "ctx", "unit": key, "options": opts, "answer": [m[slot] for m in members].index(sy[slot])})
    return items


def build() -> tuple[list[dict], dict[str, np.ndarray]]:
    sets = all_sets()
    clips = manifest_clips()
    for c in clips:
        c["items"] = items_for(c, sets)
    clips = [c for c in clips if c["items"]]
    return clips, decode_all(clips)
