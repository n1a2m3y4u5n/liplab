"""Objective read-back of one clip against its intended text. Two stages so a text-side fault (or a second
candidate text) reuses the model pass: ``acoustic`` (signal + both models once) and ``readback`` (text-dependent).

Signal, on the whole clip (16 kHz mono):
  leadMs / trailMs  silence before the first / after the last 10 ms speech window (window RMS above
                    max(p99 − 35 dB, p10 + 6 dB), apps/scorer's speech rule)
  activeDb          mean power of the speech windows, dBFS (≈ active speech level)
  peakDb, nClip     sample peak; samples at |x| ≥ 0.99
  noiseDb, snrDb    mean power of the silence before/after the speech (or, without enough silence, of the quietest
                    15 % of 20 ms frames); activeDb − noiseDb (capped at 80)
  endDb, end50Db    loudest 10 ms window in the last 30 ms of speech / mean of the last 50 ms, relative to activeDb
                    (a natural ending fades; a cut-off one stays loud to the end)
Read-back, on the clip trimmed like apps/scorer (lead capped at 0.5 s, tail at speech end + 50 ms):
  cer               jamo CER of the scorer's greedy CTC transcript vs the pronounced target (ㅐ=ㅔ, ㅒ=ㅖ, ㅙ=ㅞ=ㅚ)
  cerAligner        the same with the aligner (reported; the aligner drops a final '요' when decoding freely)
  gop               D-GOP raw: mean scorer posterior of each target jamo over its aligned span × 100
  sylConf           per syllable, mean of its jamo values (0–1); lastConf = the final syllable's
  lastBf            final vowel, blank-free scorer posterior over its re-timed span (0–1)
  llr               (log p(text | audio) − log p(best CTC path)) per target token, scorer on the whole clip
  pathLp            mean aligner log-probability along the forced path (per frame)
  blankRatio        share of jamo whose span is blank-dominated (aligner blank posterior > 0.5)
  syl               [[startMs, endMs]] per Hangul syllable in clip time
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import torch

from liplab_scorer import signal

from . import align, text as T

SR = 16000
WIN = 160  # 10 ms
FRAME = 320  # 20 ms


def _win_db(y: np.ndarray, n: int) -> np.ndarray:
    m = len(y) // n
    if m == 0:
        return np.zeros(0)
    return 10.0 * np.log10(np.mean(y[: m * n].astype(np.float64).reshape(m, n) ** 2, axis=1) + 1e-12)


def signal_stats(y: np.ndarray) -> dict:
    db = _win_db(y, WIN)
    dur_ms = len(y) / SR * 1000.0
    out: dict = {"durMs": int(round(dur_ms))}
    peak = float(np.max(np.abs(y))) if len(y) else 0.0
    out["peakDb"] = round(20 * np.log10(peak + 1e-12), 1)
    out["nClip"] = int(np.sum(np.abs(y) >= 0.99))
    if len(db) < 3:
        return {**out, "speech": False}
    thr = max(np.percentile(db, 99) - 35.0, np.percentile(db, 10) + 6.0)
    idx = np.nonzero(db > thr)[0]
    if not len(idx):
        return {**out, "speech": False}
    first, last = int(idx[0]), int(idx[-1])
    active = 10 * np.log10(np.mean(10 ** (db[idx] / 10)))
    # noise floor: the silence before and after the speech (30–40 ms clear of its edges); a clip without that much
    # silence falls back to the quietest 15 % of 20 ms frames (which, in a long sentence, is partly speech)
    edge = np.concatenate([db[: max(0, first - 3)], db[last + 5:]])
    if len(edge) >= 5:
        noise = 10 * np.log10(np.mean(10 ** (edge / 10)))
    else:
        f20 = _win_db(y, FRAME)
        quiet = f20[f20 <= np.percentile(f20, 15)]
        noise = 10 * np.log10(np.mean(10 ** (quiet / 10))) if len(quiet) else -120.0
    noise = max(float(noise), -120.0)
    sp = db[first:last + 1]
    out.update({
        "speech": True,
        "leadMs": int(first * 10),
        "trailMs": int(round(dur_ms - (last + 1) * 10)),
        "speechEndMs": int((last + 1) * 10),
        "activeDb": round(float(active), 1),
        "noiseDb": round(noise, 1),
        "snrDb": round(float(min(80.0, active - noise)), 1),
        "endDb": round(float(np.max(sp[-3:]) - active), 1),
        "end50Db": round(float(10 * np.log10(np.mean(10 ** (sp[-5:] / 10))) - active), 1),
    })
    return out


@dataclass
class Acoustic:
    stats: dict
    offset_ms: float
    end_frame: int | None
    a_lp: torch.Tensor  # trimmed clip (alignment, scores)
    s_lp: torch.Tensor
    a_full: torch.Tensor  # whole clip after the lead cap (transcript: trimming can eat a final vowel)
    s_full: torch.Tensor


def acoustic(y: np.ndarray, models) -> Acoustic:
    stats = signal_stats(y)
    trimmed, off = signal.trim(y, lead_s=signal.LEAD_MARGIN_S)
    a_lp, s_lp = models.log_probs(trimmed)
    a_full, s_full = models.log_probs(y[off:])
    end = signal.speech_end_seconds(trimmed)
    end_frame = None if end is None else int(round((end + signal.TAIL_MARGIN_S) * 1000 / align.FRAME_MS))
    return Acoustic(stats, off / SR * 1000.0, end_frame, a_lp, s_lp, a_full, s_full)


def readback(ac: Acoustic, tgt: T.Target, keep_spans: bool = False) -> dict:
    a_lp, s_lp = ac.a_lp, ac.s_lp
    jamo_ids = tgt.jamo_ids
    out: dict = {
        "frames": int(a_lp.shape[0]),
        "cer": round(T.jamo_error_rate(align.greedy(ac.s_full), jamo_ids), 3),
        "cerTrim": round(T.jamo_error_rate(align.greedy(s_lp), jamo_ids), 3),
        "cerAligner": round(T.jamo_error_rate(align.greedy(ac.a_full), jamo_ids), 3),
        "cerAlignerTrim": round(T.jamo_error_rate(align.greedy(a_lp), jamo_ids), 3),
    }
    llr = align.ctc_llr(ac.s_full, tgt.ids)
    out["llr"] = round(llr, 3) if np.isfinite(llr) else -99.0
    got = align.spans(a_lp, tgt.ids)
    if got is None:
        return {**out, "aligned": False}
    sp, path_scores = got
    out["pathLp"] = round(float(np.mean(path_scores)), 3)
    a_blank = a_lp[:, align.BLANK].exp()
    s_p = s_lp.exp()
    values: dict[int, float] = {}
    blank_dom = 0
    for i in tgt.scorable:
        s, e = sp[i]["start"], sp[i]["end"]
        values[i] = float(s_p[s:e + 1, tgt.ids[i]].mean())
        if float(a_blank[s:e + 1].mean()) > 0.5:
            blank_dom += 1
    syl_conf = [float(np.mean([values[i] for i in g])) for g in tgt.groups]
    out.update({
        "aligned": True,
        "gop": round(float(np.mean(list(values.values()))) * 100, 1),
        "sylConf": [round(c, 3) for c in syl_conf],
        "lastConf": round(syl_conf[-1], 3),
        "minConf": round(min(syl_conf), 3),
        "blankRatio": round(blank_dom / max(1, len(values)), 3),
    })
    rt = align.retime_tail(a_lp, tgt.tokens, tgt.ids, sp, ac.end_frame)
    # final vowel, blank-free scorer posterior over its re-timed span
    k = max(i for i, t in enumerate(tgt.tokens) if t.startswith("n:"))
    s, e = rt[k]["start"], rt[k]["end"]
    seg = s_lp[s:e + 1].double().clone()
    seg[:, align.BLANK] = float("-inf")
    seg = seg - torch.logsumexp(seg, dim=1, keepdim=True)
    out["lastBf"] = round(float(seg[:, tgt.ids[k]].exp().mean()), 3)
    out["retimed"] = any(x.get("retimed") for x in rt)
    # nothing past the speech end + 50 ms (the re-timed final vowel stops there; beyond is the clip's silence)
    limit = ac.stats["durMs"] if "speechEndMs" not in ac.stats else min(ac.stats["durMs"], ac.stats["speechEndMs"] + 50)
    syl = align.syllable_times(rt, tgt.groups, ac.offset_ms, limit)
    out["syl"] = syl
    if keep_spans:  # validation only: the re-timed token spans, to compare time mappings
        out["_spans"] = rt
    if syl:
        d = [b - a for a, b in syl]
        out["lastSylMs"] = d[-1]
    return out


def measure(y: np.ndarray, text: str, models) -> dict:
    tgt = T.target(text)
    ac = acoustic(y, models)
    if tgt is None:
        return {**ac.stats, "unsupported": True}
    return {**ac.stats, **readback(ac, tgt)}
