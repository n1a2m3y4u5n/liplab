"""App-length test items cut from read sentences, plus the app's own TTS sentences.

The app scores short sentences (2–12 syllables). Corpus sentences are 5–15 s, so each one is cut at word boundaries
into up to three items of two or three words (4–14 syllables, 0.6–4.5 s). Cut points come from the shipped aligner's
word-boundary ("|") frames on the clean sentence; the same items and cuts are used for every model compared, and no
item is kept or dropped by any model's score (only by syllable count and length).

Each item also carries its probes: two other items' sentences of similar length (mismatch) and two single-sound
substitutions of its own label (one onset, one vowel), never on a silent ㅎ.
"""
from __future__ import annotations

import hashlib
import pickle
from pathlib import Path

import numpy as np

from liplab_scorer import ctc_align, jamo, signal

from . import data, paths

SR = 16000
HOP = 320
MIN_SYL, MAX_SYL = 4, 14
MIN_S, MAX_S = 0.6, 4.5
EDGE_S = 0.15


def seed_of(*parts: object) -> int:
    return int.from_bytes(hashlib.blake2b("|".join(map(str, parts)).encode(), digest_size=8).digest(), "little")


def _word_token_ranges(tokens: list[str]) -> list[tuple[int, int]]:
    out, start = [], 0
    for i, t in enumerate(tokens + [jamo.WORD_DELIM]):
        if t == jamo.WORD_DELIM:
            out.append((start, i - 1))
            start = i + 1
    return out


def cut_sentence(engine, row: dict, max_items: int = 3) -> list[dict]:
    text, y = row["text"], row["wav"]
    words = [w for w in text.split() if jamo.pronounced_syllables(w)]
    tokens = jamo.text_to_tokens(text)
    ranges = _word_token_ranges(tokens)
    if len(ranges) != len(words) or len(words) < 2:
        return []
    a_lp, _ = engine.log_probs(signal.normalize(y))
    ids = [jamo.VOCAB[t] for t in tokens]
    try:
        labels, _ = ctc_align.forced_align(a_lp, ids)
        spans = ctc_align.token_spans(labels, ids)
    except ValueError:
        return []
    T = a_lp.shape[0]
    wstart = [spans[a]["start"] for a, _ in ranges]
    wend = [spans[b]["end"] for _, b in ranges]

    def cut_before(j: int) -> int:
        if j == 0:
            return max(0, int((wstart[0] * HOP) - EDGE_S * SR))
        d = spans[ranges[j][0] - 1]  # the "|" before word j
        return int(((d["start"] + d["end"] + 1) / 2) * HOP)

    def cut_after(j: int) -> int:
        if j == len(words) - 1:
            return min(len(y), int(((wend[j] + 1) * HOP) + EDGE_S * SR))
        d = spans[ranges[j][1] + 1]  # the "|" after word j
        return min(len(y), int(((d["start"] + d["end"] + 1) / 2) * HOP))

    rng = np.random.default_rng(seed_of("cut", row["id"]))
    items, j = [], 0
    while j < len(words) and len(items) < max_items:
        n = int(rng.choice([2, 3]))
        if j + n > len(words):
            n = len(words) - j
        if n < 2:
            break
        seg_text = " ".join(words[j : j + n])
        syl = jamo.syllable_count(jamo.text_to_tokens(seg_text))
        a, b = cut_before(j), cut_after(j + n - 1)
        dur = (b - a) / SR
        if MIN_SYL <= syl <= MAX_SYL and MIN_S <= dur <= MAX_S and b <= T * HOP + HOP:
            items.append({"id": f"{row['id']}#{j}", "src": row["id"], "spk": row["spk"], "text": seg_text, "syl": syl, "words": y[a:b].copy()})
            j += n + 1  # skip a word so neighbouring items do not share a boundary
        else:
            j += 1
    return items


def tts_items() -> list[dict]:
    """The app's 16 S5 sentences + 1 long one, Windows TTS (Heami), normal and slow: apps/scorer/var/recordings."""
    import wave

    root = paths.REPO / "apps" / "scorer" / "var"
    texts = dict(l.split("\t", 1) for l in (root / "sentences.txt").read_text(encoding="utf-8").splitlines() if "\t" in l)
    out = []
    for f in sorted((root / "recordings").glob("tts_*.wav")):
        key = f.stem[4:].rsplit("_r", 1)[0]
        with wave.open(str(f), "rb") as w:
            y = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768.0
        s, e = signal.speech_start_seconds(y), signal.speech_end_seconds(y)
        a, b = max(0, int((s - 0.05) * SR)), min(len(y), int((e + 0.05) * SR))
        text = texts[key].strip()
        out.append({"id": f.stem, "src": key, "spk": "tts-heami", "text": text, "syl": jamo.syllable_count(jamo.text_to_tokens(text)), "words": y[a:b].copy()})
    return out


def add_probes(items: list[dict], tag: str) -> list[dict]:
    """Mismatch targets (two other items, syllables ±2, other sentence) and two substitutions per item."""
    onsets = [t for t in jamo.VOCAB if t.startswith("o:")]
    nuclei = [t for t in jamo.VOCAB if t.startswith("n:")]
    for it in items:
        rng = np.random.default_rng(seed_of("probe", tag, it["id"]))
        pool = [o for o in items if o["src"] != it["src"] and abs(o["syl"] - it["syl"]) <= 2 and o["text"] != it["text"]]
        if len(pool) < 2:
            pool = [o for o in items if o["src"] != it["src"] and o["text"] != it["text"]]
        pick = rng.choice(len(pool), size=min(2, len(pool)), replace=False)
        it["mismatch"] = [pool[int(k)]["text"] for k in pick]
        toks = jamo.text_to_tokens(it["text"])
        silent = set(jamo.silent_linking_h(it["text"]))
        subs = []
        for kind, cands in (("onset", onsets), ("vowel", nuclei)):
            pos = [i for i, t in enumerate(toks) if t.startswith(kind == "onset" and "o:" or "n:") and i not in silent]
            if not pos:
                continue
            p = int(rng.choice(pos))
            new = str(rng.choice([c for c in cands if c != toks[p]]))
            t2 = list(toks)
            t2[p] = new
            subs.append({"kind": kind, "pos": p, "tokens": t2})
        it["subs"] = subs
    return items


def build(engine, name: str) -> list[dict]:
    """name: 'zeroth-test' | 'zeroth-dev' | 'fleurs-test' | 'fleurs-dev' | 'fleurs-train' | 'tts'. Cached as a pickle
    outside the repo. 'fleurs-train' is the third confirmation set (docs §11): FLEURS ko_kr train, never used to train
    or measure any D-GOP model before it."""
    f = paths.cache("items", f"{name}.pkl")
    if f.exists():
        return pickle.loads(f.read_bytes())
    if name == "tts":
        items = tts_items()
    else:
        if name == "zeroth-test":
            rows = data.zeroth("test")
        elif name == "zeroth-dev":
            rows = dev_rows()
        elif name == "fleurs-test":
            rows = data.fleurs("test")
        elif name == "fleurs-dev":
            rows = data.fleurs("validation")
        elif name == "fleurs-train":
            rows = data.fleurs("train")
        else:
            raise ValueError(name)
        items = []
        for r in rows:
            if data.usable_text(r["text"]):
                items += cut_sentence(engine, r)
    items = add_probes(items, name)
    f.write_bytes(pickle.dumps(items))
    return items


# Zeroth train speakers held out of fine-tuning, for recipe checks (dev). Chosen by seed before any training.
def dev_speakers(all_spk: list[str], k: int = 6) -> list[str]:
    rng = np.random.default_rng(20261209)
    s = sorted(set(all_spk))
    return sorted(str(x) for x in rng.choice(s, size=k, replace=False))


def dev_rows(per_speaker: int = 40) -> list[dict]:
    tr = data.ZerothTrain()
    devs = set(dev_speakers([it["spk"] for it in tr.items]))
    rows, seen = [], {}
    for i, it in enumerate(tr.items):
        if it["spk"] in devs and seen.get(it["spk"], 0) < per_speaker and data.usable_text(it["text"]):
            seen[it["spk"]] = seen.get(it["spk"], 0) + 1
            rows.append({"id": it["id"], "spk": it["spk"], "text": it["text"], "wav": tr.wav(i)})
    return rows


def babble_talkers(name: str) -> dict:
    """Per item: four utterances of *other* speakers of the evaluation corpus (Zeroth test for every set)."""
    f = paths.cache("items", "babble-pool.pkl")
    if f.exists():
        pool = pickle.loads(f.read_bytes())
    else:
        rows = data.zeroth("test")
        pool = [(r["spk"], r["wav"]) for r in rows]
        f.write_bytes(pickle.dumps(pool))
    return pool


def talkers_for(pool, spk: str, item_id: str, k: int = 4) -> list[np.ndarray]:
    rng = np.random.default_rng(seed_of("babble", item_id))
    others = [w for s, w in pool if s != spk]
    pick = rng.choice(len(others), size=k, replace=False)
    return [others[int(i)] for i in pick]
