"""One command from gate recordings to a pre-registered verdict (docs/03-ml/dgop-gate-prereg.md).

    cd apps/scorer
    .venv/Scripts/python -m gate.run_gate --manifest D:/gate/manifest.csv --audio-root D:/gate/audio \
        --scorer http://127.0.0.1:8100 --out var/gate/run1 [--machine pair.jsonl vot.jsonl] [--human-checks h.json]

    # or, with scores already cached (no scorer, no audio needed):
    .venv/Scripts/python -m gate.run_gate --manifest M.csv --scores var/gate/run1/scores.jsonl --out var/gate/run1

Steps: read + validate the manifest → add the synthetic different-sentence pairs (prereg.MISMATCH_PER_RECORDING,
seeded) → score every pair not yet cached (scorer over HTTP, resumable cache) → speaker split (seeded, leak-checked)
→ isotonic calibration on calibration speakers → every 07 §1 gate row with speaker-cluster bootstrap intervals →
verdict.json + report.md (Korean) + calibration.json + split.json in --out.

Verdicts per row: 통과 (every criterion's interval clears its threshold), 미달 (any criterion fails), 판정 불가
(no failure, but a criterion lacks the planned sample or data). Anything but 통과 means the app keeps the row's
'미달 시' fallback. Rows from tts/synthetic sources force --dry-run, and a dry run is stamped '드라이런 — 출시 판정 아님'.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import math
import sys
from collections import Counter
from pathlib import Path

import numpy as np

from liplab_scorer import calibration as C

from . import calibrate, metrics, prereg
from .manifest import ManifestError, Row, check_audio, expand_mismatch, read_manifest, scorable_tokens, sha256_file
from .scores import ScorerUnavailable, load_cache, load_machine, score_http

WORD = {"pass": "통과", "fail": "미달", "undetermined": "판정 불가"}
DRY = "드라이런 — 출시 판정 아님"
GATE_DIR = Path(__file__).resolve().parent


def need(plan: float) -> int:
    return math.ceil(prereg.MIN_SHARE * plan - 1e-9)


def crit(cid: str, label: str, population: str, est: metrics.Estimate | None, unit: str = "",
         short: str | None = None, reason: str | None = None, extra: dict | None = None) -> dict:
    """A criterion: the estimate, its pre-registered threshold and the verdict. ``short`` (sample below plan) or a
    missing estimate make it 'undetermined' even when the interval would clear."""
    op, thr = prereg.THRESHOLDS.get(cid.split("-")[0], ("", float("nan")))  # "P3-hi" → P3
    if est is None:
        verdict = "undetermined"
    elif short:
        verdict, reason = "undetermined", short
    else:
        verdict = metrics.judge(op, thr, est)
        if verdict == "undetermined" and not reason:
            reason = "구간을 낼 수 없음(부트스트랩 표본의 절반 넘게 정의되지 않음)"
    d = {"id": cid, "label": label, "population": population, "op": op, "threshold": thr, "unit": unit,
         "verdict": verdict, "reason": reason}
    if est is not None:
        d["estimate"] = est.as_dict()
    if extra:
        d.update(extra)
    return d


def combine(criteria: list[dict]) -> str:
    vs = [c["verdict"] for c in criteria]
    return "fail" if "fail" in vs else "undetermined" if "undetermined" in vs else "pass"


def _rs(rows_spk: list[str], strata: dict[str, str], B: int, seed: int) -> metrics.Resampler:
    return metrics.Resampler(rows_spk, {s: strata[s] for s in set(rows_spk)}, B=B, seed=seed)


def _short(have: dict[str, int], plan: dict[str, float]) -> str | None:
    miss = [f"{g} {have.get(g, 0)}명 < {need(p)}명" for g, p in plan.items() if have.get(g, 0) < need(p)]
    return ("표본 부족: " + ", ".join(miss)) if miss else None


def _count(rows: list[Row]) -> dict[str, int]:
    c = Counter(g for _, g in {(r.speaker, r.gate_group) for r in rows})
    return {"general": c.get("general", 0), "hi": c.get("hi", 0)}


# ------------------------------------------------------------------------------------------- 문장 참고 점수
def eval_sentence(rows: list[Row], scores: dict[str, dict], split: dict | None, table: C.Isotonic,
                  B: int = prereg.BOOTSTRAP, seed: int = prereg.SEED) -> dict:
    sent = [r for r in rows if r.task == "sentence"]
    strata = {r.speaker: r.gate_group for r in sent}
    sub_strata = {r.speaker: r.group for r in sent}
    real = [r for r in sent if not r.synthetic_pair]
    crits: list[dict] = []
    reported: dict = {}

    # design coverage (07 §1: 8 devices, quiet + noise, 30 + 20 speakers)
    devices = sorted({r.device for r in real})
    conds = sorted({r.condition for r in real})
    have = _count(real)
    design_ok = (len(devices) >= need(prereg.PLAN_DEVICES) and set(conds) == set(prereg.PLAN_CONDITIONS)
                 and not _short(have, prereg.PLAN_SPEAKERS))
    design = {"id": "D0", "label": "설계 충족(화자·기기·조건)", "population": "녹음 전체", "op": "", "threshold": None,
              "unit": "", "verdict": "pass" if design_ok else "undetermined",
              "reason": None if design_ok else
              f"계획: 일반 {prereg.PLAN_SPEAKERS['general']}·청각장애 {prereg.PLAN_SPEAKERS['hi']}명, 기기 {prereg.PLAN_DEVICES}종, "
              f"조용·소음 / 실제: 일반 {have['general']}·청각장애 {have['hi']}명, 기기 {len(devices)}종, 조건 {conds}",
              "design": {"speakers": have, "devices": devices, "conditions": conds}}
    crits.append(design)

    # discrimination set: scored → display; model-level abstain → −inf; signal-level abstain → coverage only
    disc = []
    for r in sent:
        s = scores[r.key]
        if s["status"] == "scored":
            disc.append((r, float(s["display"])))
        elif s.get("abstain") in prereg.MODEL_ABSTAINS:
            disc.append((r, -math.inf))
    d_spk = [r.speaker for r, _ in disc]
    d_val = [v for _, v in disc]
    d_pos = [r.matches for r, _ in disc]
    rs_all = _rs(d_spk, strata, B, seed)
    s1 = metrics.auc_ci(d_val, d_pos, d_spk, rs_all)
    crits.append(crit("S1", "맞는/다른 문장 AUC — 전체", "전체 화자", s1,
                      short=_short(_count([r for r, _ in disc]), prereg.PLAN_SPEAKERS)))
    hi_idx = [i for i, (r, _) in enumerate(disc) if r.hi]
    if hi_idx:
        hs = [d_spk[i] for i in hi_idx]
        s2 = metrics.auc_ci([d_val[i] for i in hi_idx], [d_pos[i] for i in hi_idx], hs, _rs(hs, sub_strata, B, seed))
    else:
        s2 = None
    crits.append(crit("S2", "맞는/다른 문장 AUC — 청각장애(인공와우·보청기)", "청각장애 화자", s2,
                      short=_short({"hi": len({r.speaker for r, _ in disc if r.hi})}, {"hi": prereg.PLAN_SPEAKERS["hi"]}),
                      reason=None if s2 else "청각장애 화자 녹음 없음"))

    # breakdowns (reported only)
    def auc_sub(pred) -> dict:
        idx = [i for i, (r, _) in enumerate(disc) if pred(r)]
        if not idx:
            return {"n": 0}
        sp = [d_spk[i] for i in idx]
        return metrics.auc_ci([d_val[i] for i in idx], [d_pos[i] for i in idx], sp, _rs(sp, strata, B, seed)).as_dict()

    reported["aucBy"] = {
        **{f"group:{g}": auc_sub(lambda r, g=g: r.group == g) for g in ("general", "ci", "ha")},
        **{f"onset:{o}": auc_sub(lambda r, o=o: r.onset == o) for o in ("pre", "post")},
        **{f"condition:{c}": auc_sub(lambda r, c=c: r.condition == c) for c in prereg.PLAN_CONDITIONS},
        **{f"device:{d}": auc_sub(lambda r, d=d: r.device == d) for d in devices},
    }
    neg = [r for r in sent if not r.matches]  # different sentences (synthetic pairs + real misreadings)
    if neg:
        hi_band = [scores[r.key]["status"] == "scored" and table.band(table(float(scores[r.key]["display"]))) == "high"
                   for r in neg]
        ns = [r.speaker for r in neg]
        reported["differentSentenceHigh"] = metrics.rate_ci(hi_band, ns, _rs(ns, strata, B, seed)).as_dict()
    sc_idx = [i for i, v in enumerate(d_val) if np.isfinite(v)]
    sp = [d_spk[i] for i in sc_idx]
    reported["aucScoredOnly"] = metrics.auc_ci([d_val[i] for i in sc_idx], [d_pos[i] for i in sc_idx], sp,
                                               _rs(sp, strata, B, seed)).as_dict() if sc_idx else {"n": 0}

    # coverage: abstain on real readings of the shown sentence
    cov = [r for r in real if r.matches]
    if cov:
        ab = [scores[r.key]["status"] == "abstain" for r in cov]
        cs = [r.speaker for r in cov]
        reported["abstain"] = {
            "overall": metrics.rate_ci(ab, cs, _rs(cs, strata, B, seed)).as_dict(),
            "reasons": dict(Counter(scores[r.key]["abstain"] for r in cov if scores[r.key]["status"] == "abstain")),
            "by": {f"{k}:{v}": round(float(np.mean([a for a, r in zip(ab, cov) if getattr(r, k) == v])), 4)
                   for k, vals in (("gate_group", ("general", "hi")), ("condition", prereg.PLAN_CONDITIONS),
                                   ("device", devices)) for v in vals if any(getattr(r, k) == v for r in cov)},
        }

    # populations that depend on fitted parameters: test speakers when a table was fitted
    fitted = table.fitted and split is not None
    pop = set(split["test"]) if fitted else {r.speaker for r in sent}
    pop_name = "시험 화자(보정에 안 쓴 화자)" if fitted else "전체 화자(보정표 없음: 임시 항등표)"
    plan_pop = {g: n * ((1 - prereg.CAL_FRACTION) if fitted else 1.0) for g, n in prereg.PLAN_SPEAKERS.items()}
    has_accept = any(r.accept_mean() is not None for r in real)

    def correct(r: Row) -> bool:  # "맞게 읽은 문장": the shown sentence, and every SLP who rated it accepted it
        if not r.matches or r.synthetic_pair:
            return False
        acc = [a for a in r.accept if a is not None]
        return all(a == 1.0 for a in acc) if (has_accept and acc) else (not has_accept)

    cr = [r for r in sent if r.speaker in pop and correct(r) and scores[r.key]["status"] == "scored"]
    low = [table.band(table(float(scores[r.key]["display"]))) == "low" for r in cr]
    note = None if has_accept else "SLP 받아들임 라벨 없음: '맞게 읽은 문장'을 read_text_matches만으로 정의"
    if cr:
        cs = [r.speaker for r in cr]
        s3 = metrics.rate_ci(low, cs, _rs(cs, strata, B, seed))
        s4 = metrics.rate_diff_ci(low, cs, [r.hi for r in cr], _rs(cs, strata, B, seed))
    else:
        s3 = s4 = None
    crits.append(crit("S3", "맞게 읽은 문장의 '낮음' 비율", pop_name, s3, unit="%", short=_short(_count(cr), plan_pop),
                      reason=None if cr else "해당 녹음 없음", extra={"note": note} if note else None))
    crits.append(crit("S4", "'낮음' 비율 집단 차(청각장애 − 일반)", pop_name, s4, unit="%p",
                      short=_short(_count(cr), plan_pop), reason=None if cr else "해당 녹음 없음"))
    if has_accept and cr:  # sensitivity: correct = read_text_matches only
        alt = [r for r in sent if r.speaker in pop and r.matches and not r.synthetic_pair
               and scores[r.key]["status"] == "scored"]
        al = [table.band(table(float(scores[r.key]["display"]))) == "low" for r in alt]
        asp = [r.speaker for r in alt]
        reported["lowRateMatchesOnly"] = metrics.rate_ci(al, asp, _rs(asp, strata, B, seed)).as_dict()
    if cr:
        band_rows = [r for r in sent if r.speaker in pop and r.matches and not r.synthetic_pair
                     and scores[r.key]["status"] == "scored"]
        reported["bandsOfCorrectReads"] = dict(Counter(table.band(table(float(scores[r.key]["display"]))) for r in band_rows))

    # ECE (test speakers, fitted table)
    if fitted:
        lab = calibrate.labelled(rows, scores, pop)
        if lab:
            ls = [r.speaker for r, _, _ in lab]
            s5 = metrics.ece_ci([table(x) for _, x, _ in lab], [y for _, _, y in lab], ls, _rs(ls, strata, B, seed))
        else:
            s5 = None
        crits.append(crit("S5", f"ECE(보정 뒤, 같은 질량 {prereg.ECE_BINS}구간)", pop_name, s5,
                          short=_short(_count([r for r, _, _ in lab]), plan_pop) if lab else None,
                          reason=None if lab else "시험 화자에 SLP 라벨 없음"))
    else:
        crits.append(crit("S5", f"ECE(보정 뒤, 같은 질량 {prereg.ECE_BINS}구간)", "—", None,
                          reason="SLP 받아들임 라벨이 없어 보정표를 만들 수 없음"))

    # ICC: model (mapped onto the SLP intelligibility scale on calibration speakers) vs SLP mean, test speakers
    s6, s6_reason, s6_extra = None, None, {}
    intel_rows = [r for r in real if r.matches and r.intel_pair() and scores[r.key]["status"] == "scored"]
    if not intel_rows:
        s6_reason = "SLP 명료도 평정 없음"
    elif split is None:
        s6_reason = "화자 분할 없음"
    else:
        cal_set, test_set = set(split["calibration"]), set(split["test"])
        cal_i = [r for r in intel_rows if r.speaker in cal_set]
        tst_i = [r for r in intel_rows if r.speaker in test_set]
        if len(cal_i) < 2 or not tst_i:
            s6_reason = "보정·시험 화자 양쪽에 명료도 평정이 있어야 함"
        else:
            m = C.fit_isotonic([float(scores[r.key]["display"]) for r in cal_i], [float(np.mean(r.intel)) for r in cal_i],
                               version="intel-map", low=0.0, high=100.0, source="gate S6 mapping")
            X = np.array([[m(float(scores[r.key]["display"])), float(np.mean(r.intel))] for r in tst_i])
            R = np.array([r.intel_pair() for r in tst_i], float)
            ts = [r.speaker for r in tst_i]
            rs = _rs(ts, strata, B, seed)
            s6 = metrics.icc_ci(X, ts, rs, 0)
            rel1 = metrics.icc_ci(R, ts, rs, 0)
            rel2 = metrics.icc_ci(R, ts, rs, 1)
            s6_extra = {"slpReliability": {"icc21": rel1.as_dict(), "icc2k": rel2.as_dict()}}
            if not (rel1.value >= prereg.THRESHOLDS["S6"][1]):
                s6_reason = (f"사람 기준 불안정: 언어재활사 간 ICC(2,1) {rel1.value:.3f} < "
                             f"{prereg.THRESHOLDS['S6'][1]} → 평정 재교육 뒤 재평정")
            if _short(_count(tst_i), plan_pop):
                s6_reason = s6_reason or _short(_count(tst_i), plan_pop)
    c6 = crit("S6", "언어재활사 명료도(2명 평균)와 ICC(2,1)", "시험 화자, 맞게 읽은 녹음", s6, extra=s6_extra or None)
    if s6_reason:  # an unreliable human reference or a short sample decides nothing either way
        c6["verdict"], c6["reason"] = "undetermined", s6_reason
    crits.append(c6)
    return {"id": "sentence", "name": "문장 참고 점수", "criteria": crits, "reported": reported,
            "table": {"version": table.version, "fitted": table.fitted, "low": table.low, "high": table.high}}


# ------------------------------------------------------------------------------------------- 소리 칩
def eval_chips(rows: list[Row], scores: dict[str, dict], B: int = prereg.BOOTSTRAP, seed: int = prereg.SEED) -> dict:
    sent = [r for r in rows if r.task == "sentence" and not r.synthetic_pair and r.matches and any(r.sounds)]
    strata = {r.speaker: r.gate_group for r in rows}
    toks: list[tuple[str, str, float, int, int]] = []  # speaker, sound, chip, ref, sentence index
    pairs: list[tuple[int, int, str]] = []
    skipped: Counter = Counter()
    disagree = 0
    for si, r in enumerate(sent):
        s = scores[r.key]
        if s["status"] != "scored":
            skipped["abstain"] += 1
            continue
        phones = s.get("phones") or []
        if [p["token"] for p in phones] != scorable_tokens(r.text):
            skipped["token_mismatch"] += 1
            continue
        r1, r2 = r.sounds
        for i, p in enumerate(phones):
            a = r1[i] if r1 else None
            b = r2[i] if r2 else None
            if a is not None and b is not None:
                pairs.append((a, b, r.speaker))
                if a != b:
                    disagree += 1
                    continue
            ref = a if a is not None else b
            if ref is not None:
                toks.append((r.speaker, p["token"], float(p["chip"]), int(ref), si))
    out: dict = {"id": "chips", "name": "소리 칩", "criteria": [], "reported": {"skippedSentences": dict(skipped)}}
    if pairs:
        ps = [s for _, _, s in pairs]
        out["reported"]["slpKappa"] = metrics.kappa_ci([a for a, _, _ in pairs], [b for _, b, _ in pairs], ps,
                                                       _rs(ps, strata, B, seed)).as_dict()
        out["reported"]["slpDisagreeShare"] = round(disagree / len(pairs), 4)
    if not toks:
        out["criteria"].append(crit("C1", "소리별 AUC", "—", None, reason="소리 단위 언어재활사 라벨 없음"))
        return out
    spk = np.array([t[0] for t in toks])
    sound = np.array([t[1] for t in toks])
    chip = np.array([t[2] for t in toks])
    ref = np.array([t[3] for t in toks])
    sidx = np.array([t[4] for t in toks])
    per_sound = []
    validated = []
    judged = 0
    for snd in sorted(set(sound.tolist())):
        m = sound == snd
        n_err, n_ok = int((ref[m] >= 1).sum()), int((ref[m] == 0).sum())
        n_spk = len(set(spk[m].tolist()))
        row = {"sound": snd, "nError": n_err, "nOk": n_ok, "nSpeakers": n_spk}
        if n_err < prereg.CHIP_MIN_ERR_TOKENS or n_ok < prereg.CHIP_MIN_OK_TOKENS or n_spk < prereg.CHIP_MIN_SPEAKERS:
            row["verdict"] = "undetermined"
            row["reason"] = "표본 부족"
            per_sound.append(row)
            continue
        judged += 1
        sp = spk[m].tolist()
        rs = _rs(sp, strata, B, seed)
        a = metrics.auc_ci(1 - chip[m], ref[m] >= 1, sp, rs)
        ok = m & (ref == 0)
        f = metrics.rate_ci(chip[ok] * 100 < prereg.CHIP_FLAG, spk[ok].tolist(), rs)
        va, vf = metrics.judge(*prereg.THRESHOLDS["C1"], a), metrics.judge(*prereg.THRESHOLDS["C2"], f)
        row.update({"auc": a.as_dict(), "falseFlag": f.as_dict(), "aucVerdict": va, "falseFlagVerdict": vf,
                    "verdict": combine([{"verdict": va}, {"verdict": vf}])})
        if row["verdict"] == "pass":
            validated.append(snd)
        per_sound.append(row)
    out["reported"]["perSound"] = sorted(per_sound, key=lambda d: (d["verdict"] != "pass", d["sound"]))
    out["validatedSounds"] = validated
    n_s = len(set(sound.tolist()))
    c12 = {"id": "C1·C2", "label": "소리별 AUC ≥ 0.80 · 거짓 '확인 필요' ≤ 10%", "population": "전체 화자, 라벨 단 소리",
           "op": "", "threshold": None, "unit": "", "verdict": "pass" if validated else ("fail" if judged else "undetermined"),
           "reason": (f"통과 {len(validated)}개 / 판정 {judged}개 / 라벨 단 소리 {n_s}개" if judged
                      else f"모든 소리가 표본 부족(오류 ≥{prereg.CHIP_MIN_ERR_TOKENS}, 맞음 ≥{prereg.CHIP_MIN_OK_TOKENS}, "
                           f"화자 ≥{prereg.CHIP_MIN_SPEAKERS})")}
    out["criteria"].append(c12)
    if not validated:
        return out
    v = np.isin(sound, validated)
    sentences = sorted(set(sidx.tolist()))
    ff = {s: 0 for s in sentences}
    for s_, flag in zip(sidx[v & (ref == 0)], chip[v & (ref == 0)] * 100 < prereg.CHIP_FLAG):
        ff[int(s_)] += int(flag)
    s_spk = [sent[s].speaker for s in sentences]
    rs = _rs(s_spk, strata, B, seed)
    out["criteria"].append(crit("C3", "문장당 거짓 '확인 필요'(통과한 소리만)", "라벨 단 문장", metrics.mean_ci(
        [ff[s] for s in sentences], s_spk, rs), unit="개"))
    cat = np.where(chip * 100 >= prereg.CHIP_OK, 0, np.where(chip * 100 >= prereg.CHIP_FLAG, 1, 2))
    vs = spk[v].tolist()
    out["criteria"].append(crit("C4", f"가중 카파({prereg.KAPPA_WEIGHTS}, 칩 3범주 대 언어재활사)", "통과한 소리의 토큰",
                                metrics.kappa_ci(cat[v], ref[v], vs, _rs(vs, strata, B, seed))))
    return out


# ------------------------------------------------------------------------------------------- 짝 소리 점검
def eval_pair(rows: list[Row], machine: dict[str, dict], B: int = prereg.BOOTSTRAP, seed: int = prereg.SEED) -> dict:
    out: dict = {"id": "pair", "name": "짝 소리 점검", "criteria": [], "reported": {}}
    pr = [r for r in rows if r.task == "pair"]
    if not pr:
        out["criteria"].append(crit("P1", "정확 — 일반", "—", None, reason="짝 소리 녹음 없음"))
        return out
    have = [r for r in pr if machine.get(r.file, {}).get("pair_choice")]
    if not have:
        out["criteria"].append(crit("P1", "정확 — 일반", "—", None,
                                    reason="짝 소리 점검기 출력(pair_choice) 없음 — 기능 구현 전"))
        return out
    use = [r for r in have if r.pair and r.pair[2] in ("target", "foil")]
    out["reported"]["excluded"] = {"noMachine": len(pr) - len(have), "heardOtherOrUnlabelled": len(have) - len(use)}
    strata = {r.speaker: r.gate_group for r in use}
    plan = dict(prereg.PLAN_PAIR_SPEAKERS)
    for cid, g, name in (("P1", "general", "일반"), ("P2", "hi", "청각장애")):
        grp = [r for r in use if r.gate_group == g]
        ch = [machine[r.file]["pair_choice"] for r in grp]
        answered = [(r, c) for r, c in zip(grp, ch) if c != "abstain"]
        sp = [r.speaker for r, _ in answered]
        est = metrics.rate_ci([c == r.pair[2] for r, c in answered], sp, _rs(sp, strata, B, seed)) if answered else None
        out["criteria"].append(crit(cid, f"정확(보류 뺀 답, 언어재활사 판단 기준) — {name}", f"{name} 화자", est, unit="%",
                                    short=_short({g: len({r.speaker for r in grp})}, {g: plan[g]}),
                                    reason=None if answered else "답한 문항 없음"))
        gs = [r.speaker for r in grp]
        ab = metrics.rate_ci([c == "abstain" for c in ch], gs, _rs(gs, strata, B, seed)) if grp else None
        out["criteria"].append(crit(f"P3-{g}", f"보류 비율 — {name}", f"{name} 화자", ab, unit="%",
                                    short=_short({g: len(set(gs))}, {g: plan[g]}), reason=None if grp else "녹음 없음"))
    return out


# ------------------------------------------------------------------------------------------- 바람 세기
def eval_airflow(rows: list[Row], machine: dict[str, dict], human: dict, B: int = prereg.BOOTSTRAP,
                 seed: int = prereg.SEED) -> dict:
    out: dict = {"id": "airflow", "name": "바람 세기", "criteria": [], "reported": {}}
    vr = [r for r in rows if r.task == "vot" and r.vot_ref is not None and machine.get(r.file, {}).get("vot_est_ms") is not None]
    if not vr:
        out["criteria"].append(crit("A1", "VOT 오차 중앙값", "—", None,
                                    reason="손 표시 VOT와 추정기 출력(vot_est_ms) 짝 없음 — 자리만 마련(인터페이스)"))
    else:
        sp = [r.speaker for r in vr]
        strata = {r.speaker: r.gate_group for r in vr}
        est = metrics.median_abs_error_ci([float(machine[r.file]["vot_est_ms"]) for r in vr], [r.vot_ref for r in vr], sp,
                                          _rs(sp, strata, B, seed))
        short = None
        if len(vr) < prereg.VOT_MIN_TOKENS or len(set(sp)) < prereg.VOT_MIN_SPEAKERS:
            short = f"표본 부족: {len(vr)}토큰·{len(set(sp))}명 (계획 {prereg.VOT_MIN_TOKENS}토큰, ≥{prereg.VOT_MIN_SPEAKERS}명)"
        out["criteria"].append(crit("A1", "VOT 오차 중앙값(손 표시 대비)", "손 표시 토큰", est, unit="ms", short=short))
    h = (human or {}).get("airflow_usefulness")
    out["criteria"].append({"id": "A2", "label": "유용성(사람 평가)", "population": "사용자", "op": "", "threshold": None,
                            "unit": "", "verdict": h if h in ("pass", "fail") else "undetermined",
                            "reason": None if h in ("pass", "fail") else "사람 평가 결과 미입력(--human-checks)"})
    return out


# ------------------------------------------------------------------------------------------- 전체
def harness_hash() -> dict[str, str]:
    files = sorted(GATE_DIR.glob("*.py")) + [GATE_DIR.parent / "src" / "liplab_scorer" / "calibration.py"]
    return {f.name: hashlib.sha256(f.read_bytes()).hexdigest()[:16] for f in files}


def evaluate(rows: list[Row], scores: dict[str, dict], machine: dict[str, dict], split: dict | None = None,
             human: dict | None = None, B: int = prereg.BOOTSTRAP, seed: int = prereg.SEED) -> tuple[dict, C.Isotonic | None, dict | None]:
    """→ (verdict dict, fitted table or None, calibration report or None). Raises calibrate.LeakError."""
    for r in rows:
        if r.task == "sentence" and r.key not in scores:
            raise ValueError("unscored sentence rows remain (run with --scorer)")
        s = scores.get(r.key)
        if s and s["status"] == "abstain" and s.get("abstain") not in prereg.SIGNAL_ABSTAINS | prereg.MODEL_ABSTAINS:
            raise ValueError(f"unexpected abstain reason {s.get('abstain')!r} in the cache (rescore that row)")
    split = split or calibrate.make_split([r for r in rows if r.task == "sentence"])
    cal_set, test_set = calibrate.check_split(split, [r for r in rows if r.task == "sentence"])
    split = {**split, "calibration": sorted(cal_set), "test": sorted(test_set)}  # IDs as compared (strip + casefold)
    table, cal_report = None, None
    if calibrate.labelled(rows, scores, set(split["calibration"])):
        table, cal_report = calibrate.fit([r for r in rows if r.task == "sentence"], scores, split, rs_seed=seed, B=B)
    result_rows = [
        eval_sentence(rows, scores, split, table or C.PLACEHOLDER, B, seed),
        eval_chips(rows, scores, B, seed),
        eval_pair(rows, machine, B, seed),
        eval_airflow(rows, machine, human or {}, B, seed),
    ]
    for row in result_rows:
        row["verdict"] = combine(row["criteria"])
        fb, setting = prereg.FALLBACK[row["id"]]
        row["fallback"] = fb
        row["appSetting"] = None if row["verdict"] == "pass" else setting
    return {"rows": result_rows, "split": split}, table, cal_report


def fmt(v: float | None, unit: str) -> str:
    if v is None or (isinstance(v, float) and not math.isfinite(v)):
        return "—"
    if unit == "%":
        return f"{v * 100:.1f}%"
    if unit == "%p":
        return f"{v * 100:+.1f}%p"
    if unit == "ms":
        return f"{v:.1f}ms"
    if unit == "개":
        return f"{v:.2f}개"
    return f"{v:.3f}"


def thr_text(c: dict) -> str:
    op, t, u = c.get("op"), c.get("threshold"), c.get("unit", "")
    if not op:
        return "—"
    if op == "within":
        return f"±{fmt(t, u).lstrip('+')} 안(구간 전체)"
    side = "하한" if op == ">=" else "상한"
    return f"{side} {'≥' if op == '>=' else '≤'} {fmt(t, u)}"


def report_md(v: dict) -> str:
    L: list[str] = []
    title = "D-GOP 출시 관문 판정" + (f" — {DRY}" if v["dryRun"] else "")
    L += [f"# {title}", ""]
    if v["dryRun"]:
        L += [f"> **{DRY}.** {v.get('dryRunWhy', '')}", ""]
    i = v["inputs"]
    L += [f"- 생성: {v['generatedAt']} · 사전등록 `docs/03-ml/dgop-gate-prereg.md` · 분석 코드 해시는 verdict.json `harnessHash`",
          f"- 입력: 녹음 행 {i['recordedRows']}개(화자 {i['speakers']}명: 일반 {i['speakersByGroup'].get('general', 0)}·"
          f"청각장애 {i['speakersByGroup'].get('hi', 0)}), 다른 문장 짝 {i['mismatchPairs']}개 자동 생성, "
          f"manifest sha256 `{i['manifestSha256'][:12]}`",
          f"- 구간: 화자 군집 부트스트랩 {v['settings']['bootstrap']}회(집단 안에서 화자를 다시 뽑음), 양측 "
          f"{int(prereg.CI_LEVEL * 100)}% 백분위 구간. '≥' 기준은 하한, '≤' 기준은 상한으로 판정",
          ""]
    if v.get("deviations"):
        L += ["**사전등록과 다른 설정(사후 표시):** " + "; ".join(v["deviations"]), ""]
    cal = v.get("calibration") or {}
    if cal.get("version"):
        eb, ea = cal.get("eceBefore") or {}, cal.get("eceAfter") or {}
        L += [f"**보정표** `{cal['version']}` — 보정 화자 {cal['nCalSpeakers']}명({cal['nCalRows']}녹음)으로 적합, "
              f"시험 화자 ECE {fmt(eb.get('value'), '')} → {fmt(ea.get('value'), '')} "
              f"[{fmt((ea.get('ci') or [None])[0], '')}, {fmt((ea.get('ci') or [None, None])[1], '')}]. "
              f"파일: `{cal.get('path', '')}`" + (" (관문 통과 전에는 채점기에 걸지 않는다)" if not v["dryRun"] else
                                                  " (드라이런: 채점기에 걸지 않는다)"), ""]
    else:
        L += ["**보정표:** 만들지 않음(" + cal.get("reason", "SLP 받아들임 라벨 없음") + "). 채점기는 임시 항등표를 쓴다.", ""]
    L += ["## 요약", "", "| 관문 | 판정 | 미달·판정 불가일 때 앱 |", "|---|---|---|"]
    for row in v["rows"]:
        L.append(f"| {row['name']} | **{WORD[row['verdict']]}** | {row['fallback'] if row['verdict'] != 'pass' else '—'} |")
    L.append("")
    for row in v["rows"]:
        L += [f"## {row['name']} — {WORD[row['verdict']]}", ""]
        L += ["| 기준 | 대상 | 값 [95% 구간] | 판정 기준 | 판정 | 비고 |", "|---|---|---|---|---|---|"]
        for c in row["criteria"]:
            e = c.get("estimate") or {}
            ci = e.get("ci") or [None, None]
            val = f"{fmt(e.get('value'), c['unit'])} [{fmt(ci[0], c['unit'])}, {fmt(ci[1], c['unit'])}]" if e else "—"
            n = f" (n={e.get('n')}, 화자 {e.get('nSpeakers')})" if e else ""
            note = "; ".join(x for x in (c.get("reason"), c.get("note")) if x)
            L.append(f"| {c['id']} {c['label']} | {c['population']} | {val}{n} | {thr_text(c)} | {WORD[c['verdict']]} | {note} |")
        L.append("")
        if row["verdict"] != "pass":
            L += [f"→ 앱: **{row['fallback']}** (`{row['appSetting']}`)", ""]
        rep = row.get("reported") or {}
        if row["id"] == "sentence":
            ab = rep.get("abstain")
            if ab:
                o = ab["overall"]
                L += [f"- 보류(맞게 읽은 실제 녹음): {fmt(o['value'], '%')} [{fmt(o['ci'][0], '%')}, {fmt(o['ci'][1], '%')}], "
                      f"이유 {ab['reasons']}; " + ", ".join(f"{k} {fmt(x, '%')}" for k, x in ab["by"].items())]
            aby = {k: d for k, d in rep.get("aucBy", {}).items() if d.get("value") is not None}
            if aby:
                L.append("- 집단·조건·기기별 AUC(보고만): " + ", ".join(
                    f"{k} {fmt(d['value'], '')} [{fmt(d['ci'][0], '')}, {fmt(d['ci'][1], '')}] (화자 {d['nSpeakers']})"
                    for k, d in aby.items()))
            dh = rep.get("differentSentenceHigh")
            if dh:
                L.append(f"- 다른 문장(보류 포함 전체)이 '높음'으로 나온 비율: {fmt(dh['value'], '%')} "
                         f"[{fmt(dh['ci'][0], '%')}, {fmt(dh['ci'][1], '%')}] (n={dh['n']})")
            so = rep.get("aucScoredOnly") or {}
            if so.get("value") is not None:
                L.append(f"- 민감도: 보류를 뺀 AUC {fmt(so['value'], '')} [{fmt(so['ci'][0], '')}, {fmt(so['ci'][1], '')}]")
            lm = rep.get("lowRateMatchesOnly")
            if lm:
                L.append(f"- 민감도: '맞게 읽음'을 read_text_matches만으로 정의한 '낮음' 비율 {fmt(lm['value'], '%')} "
                         f"[{fmt(lm['ci'][0], '%')}, {fmt(lm['ci'][1], '%')}]")
            if rep.get("bandsOfCorrectReads"):
                L.append(f"- 맞게 읽은 녹음의 칸 분포: {rep['bandsOfCorrectReads']}")
            L.append("")
        if row["id"] == "chips":
            if row.get("validatedSounds"):
                L.append("- 두 기준을 넘은 소리: " + ", ".join(row["validatedSounds"])
                         + (" — 관문 통과 시 이 소리만 색, 나머지 회색" if row["verdict"] == "pass" else " — 관문 미달이라 모두 회색"))
            if rep.get("slpKappa"):
                k = rep["slpKappa"]
                L.append(f"- 언어재활사 두 명 사이 가중 카파 {fmt(k['value'], '')} [{fmt(k['ci'][0], '')}, {fmt(k['ci'][1], '')}], "
                         f"엇갈려 뺀 토큰 {fmt(rep.get('slpDisagreeShare'), '%')}")
            ps = rep.get("perSound") or []
            if ps:
                L += ["", "| 소리 | 오류/맞음 토큰 | 화자 | AUC [구간] | 거짓 '확인 필요' [구간] | 판정 |", "|---|---|---|---|---|---|"]
                for d in ps:
                    a, f = d.get("auc") or {}, d.get("falseFlag") or {}
                    L.append(f"| {d['sound']} | {d['nError']}/{d['nOk']} | {d['nSpeakers']} | "
                             + (f"{fmt(a['value'], '')} [{fmt(a['ci'][0], '')}, {fmt(a['ci'][1], '')}]" if a else "—") + " | "
                             + (f"{fmt(f['value'], '%')} [{fmt(f['ci'][0], '%')}, {fmt(f['ci'][1], '%')}]" if f else "—")
                             + f" | {WORD[d['verdict']]}{' (' + d['reason'] + ')' if d.get('reason') else ''} |")
            L.append("")
    L += ["## 읽는 법", "",
          "- '통과'는 관문에 대한 말이다. 학습자 화면의 문구는 여전히 '참고 점수'이고, 맞고 틀림을 판정하지 않는다.",
          "- '미달'은 구간의 판정 쪽 끝이 기준을 넘지 못했다는 뜻이다. 점추정이 기준 위여도 미달일 수 있다. 같은 자료로 기준이나 "
          "분석을 바꿔 다시 판정하지 않는다. 다음 판정은 새 화자·새 사전등록으로 한다(07 §5 규칙 6).",
          "- '판정 불가'는 계획한 표본(화자의 80%)이나 자료가 모자란 경우다. 앱은 미달과 같이 대체 동작을 유지한다.", ""]
    return "\n".join(L)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--manifest", required=True, type=Path)
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--audio-root", type=Path, help="folder the manifest's `file` paths are relative to")
    ap.add_argument("--scorer", help="e.g. http://127.0.0.1:8100 — scores rows missing from the cache")
    ap.add_argument("--scores", type=Path, help="scorer cache JSONL (default: <out>/scores.jsonl)")
    ap.add_argument("--machine", type=Path, nargs="*", default=[], help="pair_choice / vot_est_ms JSONL keyed by file")
    ap.add_argument("--split", type=Path, help="speaker split JSON (default: made with prereg.SEED)")
    ap.add_argument("--human-checks", type=Path, help='JSON, e.g. {"airflow_usefulness": "pass"}')
    ap.add_argument("--dry-run", action="store_true", help="stamp every output '드라이런 — 출시 판정 아님'")
    ap.add_argument("--bootstrap", type=int, default=prereg.BOOTSTRAP)
    ap.add_argument("--mismatch-per-recording", type=int, default=prereg.MISMATCH_PER_RECORDING)
    a = ap.parse_args(argv)
    sys.stdout.reconfigure(encoding="utf-8")

    try:
        recorded = read_manifest(a.manifest)
    except ManifestError as exc:
        print(exc, file=sys.stderr)
        return 2
    non_human = sorted({r.source for r in recorded if r.source != "human"})
    if non_human and not a.dry_run:
        print(f"manifest has {non_human} rows: rerun with --dry-run (a release verdict needs human recordings only)",
              file=sys.stderr)
        return 2
    rows = expand_mismatch(recorded, k=a.mismatch_per_recording)
    cache_path = a.scores or a.out / "scores.jsonl"
    try:
        if a.scorer:
            if not a.audio_root:
                print("--scorer needs --audio-root", file=sys.stderr)
                return 2
            check_audio([r for r in rows if r.task == "sentence"], a.audio_root)
            print(f"scoring missing rows via {a.scorer} (cache {cache_path}) …")
            scores = score_http(rows, a.audio_root, a.scorer, cache_path)
        else:
            scores = load_cache(cache_path)
    except (ManifestError, ScorerUnavailable) as exc:
        print(f"stopped: {exc}", file=sys.stderr)
        return 2
    missing = sum(1 for r in rows if r.task == "sentence" and r.key not in scores)
    if missing:
        print(f"stopped: {missing} sentence rows have no score in {cache_path}; add --scorer and --audio-root",
              file=sys.stderr)
        return 2
    machine = load_machine(a.machine)
    human = json.loads(a.human_checks.read_text(encoding="utf-8")) if a.human_checks else {}
    split = json.loads(a.split.read_text(encoding="utf-8")) if a.split else None
    try:
        result, table, cal_report = evaluate(rows, scores, machine, split, human, a.bootstrap)
    except calibrate.LeakError as exc:
        print(f"REFUSED (nothing written): speaker leak in the split — {exc}", file=sys.stderr)
        return 2

    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / "split.json").write_text(json.dumps(result["split"], indent=1), encoding="utf-8")
    cal: dict = {"reason": "SLP 받아들임 라벨이 있는 보정 화자 녹음 없음"}
    if table is not None:
        calibrate.write_table(table, cal_report, a.out / "calibration.json")
        cal = {k: cal_report[k] for k in ("version", "nCalRows", "nCalSpeakers", "nTestRows", "nTestSpeakers")}
        cal.update({"eceBefore": cal_report.get("eceBefore"), "eceAfter": cal_report.get("eceAfter"),
                    "path": str(a.out / "calibration.json")})
    deviations = []
    if a.bootstrap != prereg.BOOTSTRAP:
        deviations.append(f"부트스트랩 {a.bootstrap}회(등록 {prereg.BOOTSTRAP})")
    if a.mismatch_per_recording != prereg.MISMATCH_PER_RECORDING:
        deviations.append(f"다른 문장 짝 {a.mismatch_per_recording}개(등록 {prereg.MISMATCH_PER_RECORDING})")
    if a.split:
        deviations.append(f"화자 분할 파일 지정 {a.split.name}")
    spk_groups = Counter(g for _, g in {(r.speaker, r.gate_group) for r in recorded})
    verdict = {
        "harness": "liplab-dgop-gate/1", "generatedAt": dt.datetime.now().isoformat(timespec="seconds"),
        "dryRun": bool(a.dry_run), "label": DRY if a.dry_run else None,
        "dryRunWhy": ("입력에 사람 녹음이 아닌 행이 있다: " + ", ".join(non_human)) if non_human else
                     ("--dry-run으로 실행" if a.dry_run else None),
        "inputs": {"manifestSha256": sha256_file(a.manifest), "recordedRows": len(recorded),
                   "mismatchPairs": len(rows) - len(recorded), "speakers": len({r.speaker for r in recorded}),
                   "speakersByGroup": dict(spk_groups), "sources": sorted({r.source for r in recorded})},
        "settings": {"seed": prereg.SEED, "bootstrap": a.bootstrap, "ciLevel": prereg.CI_LEVEL,
                     "calFraction": prereg.CAL_FRACTION, "mismatchPerRecording": a.mismatch_per_recording},
        "deviations": deviations, "harnessHash": harness_hash(), "calibration": cal,
        "rows": result["rows"],
    }
    (a.out / "verdict.json").write_text(json.dumps(verdict, ensure_ascii=False, indent=1), encoding="utf-8")
    (a.out / "report.md").write_text(report_md(verdict), encoding="utf-8")
    print(("[" + DRY + "] ") * bool(a.dry_run) + " · ".join(f"{r['name']}: {WORD[r['verdict']]}" for r in result["rows"]))
    print(f"→ {a.out / 'report.md'}, {a.out / 'verdict.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
