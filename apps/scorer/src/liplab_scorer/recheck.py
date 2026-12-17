"""'다시 들어 볼 소리' 신호 (결정 0030). 점수·칸·보류와 별개이고, 점수 숫자를 내지 않는다.

방법(docs/03-eval/speaking-phoneme-errors-2026-12-14.md): 목표 글의 자모 토큰 열 y와, 자리 i의 토큰을 같은 종류(첫소리·모음·받침)의
다른 소리 a로 바꾼 열 y(i→a)의 CTC 로그우도 차 LLR = log P(y(i→a)) − log P(y)를 정렬기·채점기 두 확률로 구한다. 맞게 읽었으면 대개 음수,
대안 소리를 냈으면 그 자리에서 양수다. 후보(i, a)마다 14개 값(LLR, 비슷한 소리 여부, 종류, 개발 문장에서 구한 소리 짝별 표준화 값,
같은 자리 대안 사이 상대 위치 등)에 로지스틱 판정기를 걸고(recheck_params.json), 가장 높은 후보가 **엄격한 문턱**을 넘을 때만 그 글자 하나를 낸다.
문턱은 개발 문장에서 맞게 읽은 말 거짓 표시 2%로 정했다(정밀도 우선: 놓치는 것이 많아도 된다).

합성 음성 시험(시험 문장·1차 세트) 수치는 위 문서. 사람·청각장애 화자에서는 재지 않았다. 켜기: LIPLAB_SCORER_RECHECK(기본 1, 0이면 끔).

v1(SCORER, 2026-12-17, docs/03-eval/scorer-recall-2026-12-17.md): 문장별 합성 기준표(recheck_refs.json)에 있는 문장이면, 같은 문장을
합성 목소리 여럿이 맞게 읽었을 때의 후보별 LLR 평균·표준편차로 표준화한 값 + 위 로지스틱 점수를 더하고, 발화 안 자리별 최댓값의
중앙값을 빼서(소리 전체가 흐린 녹음 보정) 표 자체 문턱과 견준다. 표에 없는 문장은 위 v0 그대로다. 응답 모양은 같다.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as Fn

from . import jamo

PARAMS_PATH = Path(__file__).with_name("recheck_params.json")
REFS_PATH = Path(__file__).with_name("recheck_refs.json")
MIN_SNR_DB = 25.0  # 소음 속에서는 거짓 표시가 늘어(합성 babble 20 dB에서 2~3배) 내지 않는다
MAX_OUT = 1


def _near(groups: str) -> dict[str, set[str]]:
    out: dict[str, set[str]] = {}
    for g in groups.split():
        for a in g:
            for b in g:
                if a != b:
                    out.setdefault(a, set()).add(b)
    return out


ONSET_NEAR = _near("ㄱㄲㅋ ㄷㄸㅌ ㅂㅃㅍ ㅈㅉㅊ ㅅㅆ ㄴㄹ ㄴㅁ ㄱㄷㅂ ㄲㄸㅃ ㅋㅌㅍ ㅅㅎ ㅅㅈㅊ")
NUC_NEAR = _near("ㅏㅓ ㅏㅗ ㅓㅗ ㅗㅜ ㅜㅡ ㅓㅡ ㅡㅣ ㅣㅔ ㅐㅔ ㅏㅐ ㅓㅔ ㅑㅕ ㅛㅠ ㅕㅛ ㅑㅛ ㅜㅠ ㅗㅛ ㅏㅑ ㅓㅕ ㅗㅓ ㅜㅓ ㅣㅡ")
CODA_NEAR = _near("ㄱㄷㅂ ㄴㅁㅇ ㄴㄹ ㄱㅇ ㄷㄴ ㅂㅁ")
_POOL = {"o": jamo.ONSETS, "n": jamo.NUCLEI, "c": jamo.CODAS}
_NEAR = {"o": ONSET_NEAR, "n": NUC_NEAR, "c": CODA_NEAR}


@dataclass(frozen=True)
class Refs:
    """문장별 합성 기준표(v1). sentences: 토큰 열 키 → (mA, sA, mS, sS) 후보 순서 배열.
    tau_mid: 글자를 짚을 만큼은 아니어도 이보다 크면 띠를 mid 까지로(BAND 12-17, Zeroth 개발 사람 낭독 95% 분위)."""
    version: str
    tau: float
    c: float
    beta: float
    lam: float
    q: float
    sentences: dict[str, tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]]
    tau_mid: float | None = None
    v2: "RefsV2 | None" = None


@dataclass(frozen=True)
class RefsV2:
    """SCORER3: 세 번째 모델(w2v-BERT) LLR 을 더한 판정. z = w_old·(정렬기 z + 채점기 z) + w_new·새 모델 z + beta·v0.
    sentences: 토큰 열 키 → (mN, sN). 문턱 tau·tau_mid 는 v2 점수 기준(개발 세트로만 정함)."""
    tau: float
    tau_mid: float | None
    w_old: float
    w_new: float
    beta: float
    sentences: dict[str, tuple[np.ndarray, np.ndarray]]


@dataclass(frozen=True)
class Params:
    version: str
    tau: float
    mu: np.ndarray
    sd: np.ndarray
    p: np.ndarray
    null: dict[tuple[str, str], tuple[float, float, float, float]]
    refs: Refs | None = None


def sentence_key(tokens: list[str]) -> str:
    return " ".join(tokens)


def load_refs(path: Path | None = None) -> Refs | None:
    try:
        d = json.loads((path or REFS_PATH).read_text(encoding="utf-8"))
        sents = {k: tuple(np.array(v[f], np.float32) for f in ("mA", "sA", "mS", "sS")) for k, v in d["sentences"].items()}
        v2 = None
        if d.get("v2"):
            e = d["v2"]
            v2 = RefsV2(float(e["tau"]), float(e["tau_mid"]) if e.get("tau_mid") is not None else None, float(e["w_old"]),
                        float(e["w_new"]), float(e["beta"]),
                        {k: (np.array(v["mN"], np.float32), np.array(v["sN"], np.float32)) for k, v in d["sentences"].items() if "mN" in v})
        return Refs(d["version"], float(d["tau"]), float(d["c"]), float(d["beta"]), float(d["lam"]), float(d["q"]), sents,
                    float(d["tau_mid"]) if d.get("tau_mid") is not None else None, v2)
    except (OSError, ValueError, KeyError):
        return None


def load_params(path: Path | None = None, refs_path: Path | None = None) -> Params | None:
    try:
        d = json.loads((path or PARAMS_PATH).read_text(encoding="utf-8"))
        null = {tuple(k.split("|", 1)): tuple(v) for k, v in d["null"].items()}
        refs = load_refs(refs_path)
        version = d["version"] + (f"+{refs.version}" if refs else "") + ("+v2" if refs and refs.v2 else "")
        return Params(version, float(d["tau"]), np.array(d["mu"], np.float32), np.array(d["sd"], np.float32), np.array(d["p"], np.float64), null, refs)
    except (OSError, ValueError, KeyError):
        return None


def _loglik(lp: torch.Tensor, seqs: list[list[int]]) -> np.ndarray:
    T = lp.shape[0]
    n = len(seqs)
    width = max(len(s) for s in seqs)
    tg = torch.zeros(n, width, dtype=torch.long)
    for i, s in enumerate(seqs):
        tg[i, : len(s)] = torch.tensor(s)
    il = torch.full((n,), T, dtype=torch.long)
    tl = torch.tensor([len(s) for s in seqs])
    with torch.inference_mode():
        loss = Fn.ctc_loss(lp[:, None, :].expand(T, n, -1), tg, il, tl, blank=0, reduction="none", zero_infinity=False)
    return -loss.numpy()


def candidate_scores(aligner_lp: torch.Tensor, scorer_lp: torch.Tensor, tokens: list[str], params: Params,
                     new_lp: torch.Tensor | None = None) -> tuple[np.ndarray, list[tuple[int, str]]]:
    """→ (후보별 판정 점수, [(토큰 자리, 대안 토큰)]). 문장 기준표가 있으면 v1 점수(문턱 refs.tau), 없으면 v0 로짓(문턱 params.tau)."""
    z, cand, _, _ = _scores(aligner_lp, scorer_lp, tokens, params, new_lp)
    return z, cand


def _scores(aligner_lp: torch.Tensor, scorer_lp: torch.Tensor, tokens: list[str], params: Params,
            new_lp: torch.Tensor | None = None) -> tuple[np.ndarray, list[tuple[int, str]], float, float | None]:
    """→ (z, 후보, 문턱, 띠 상한 문턱 또는 None). 기준표 문장이면 v1, 새 모델 lp 와 v2 기준이 있으면 v2."""
    base = [jamo.VOCAB[t] for t in tokens]
    seqs = [base]
    meta: list[tuple[int, str, str, bool]] = []
    for i, tk in enumerate(tokens):
        if not jamo.is_scorable(tk):
            continue
        kind, j = tk.split(":")
        near = _NEAR[kind].get(j, set())
        for a in _POOL[kind]:
            if a == j:
                continue
            q = list(base)
            q[i] = jamo.VOCAB[f"{kind}:{a}"]
            seqs.append(q)
            meta.append((i, tk, f"{kind}:{a}", a in near))
    if not meta:
        return np.zeros(0), [], params.tau, None
    la_all = _loglik(aligner_lp.float(), seqs)
    ls_all = _loglik(scorer_lp.float(), seqs)
    la = (la_all[1:] - la_all[0]).astype(np.float32)
    ls = (ls_all[1:] - ls_all[0]).astype(np.float32)
    n = len(meta)
    pos = np.array([m[0] for m in meta])
    F = np.zeros((n, 14), np.float32)
    F[:, 0] = la / 10
    F[:, 1] = ls / 10
    F[:, 2] = [1.0 if m[3] else 0.0 for m in meta]
    for k, m in enumerate(meta):
        F[k, 3 + "onc".index(m[1][0])] = 1.0
        s = params.null.get((m[1], m[2]))
        if s:
            F[k, 6] = (ls[k] - s[0]) / s[1]
            F[k, 7] = (la[k] - s[2]) / s[3]
    for p in set(pos.tolist()):
        idx = np.nonzero(pos == p)[0]
        for w, col in ((ls, 8), (la, 9)):
            v = w[idx]
            F[idx, col] = (v - v.max()) / 10
            F[idx, col + 2] = 1.0 / (1.0 + np.exp(-v).sum())
    F[:, 12] = aligner_lp.shape[0] / 300
    F[:, 13] = len(set(pos.tolist())) / 30
    z = ((F - params.mu) / params.sd) @ params.p[:-1] + params.p[-1]
    cand = [(m[0], m[2]) for m in meta]
    rf = params.refs
    st = rf.sentences.get(sentence_key(tokens)) if rf else None
    if st is None or len(st[0]) != n:
        return z, cand, params.tau, None
    mA, sA, mS, sS = st
    old = (la - mA) / (sA + rf.c) + (ls - mS) / (sS + rf.c)
    tau, tau_mid = rf.tau, rf.tau_mid
    ns = rf.v2.sentences.get(sentence_key(tokens)) if (rf.v2 is not None and new_lp is not None) else None
    if ns is not None and len(ns[0]) == n:
        ln_all = _loglik(new_lp.float(), seqs)
        ln = (ln_all[1:] - ln_all[0]).astype(np.float32)
        v = rf.v2
        z1 = v.w_old * old + v.w_new * (ln - ns[0]) / (ns[1] + rf.c) + v.beta * z
        tau, tau_mid = v.tau, v.tau_mid
    else:
        z1 = old + rf.beta * z
    pm = np.array([z1[pos == p].max() for p in sorted(set(pos.tolist()))])
    return z1 - rf.lam * float(np.quantile(pm, rf.q)), cand, tau, tau_mid


def scan(aligner_lp: torch.Tensor, scorer_lp: torch.Tensor, tokens: list[str], text: str, phones: list[dict], params: Params,
         new_lp: torch.Tensor | None = None) -> tuple[list[dict], bool]:
    """→ (recheck 목록, 띠 상한 신호). 상한 신호: 기준표 문장에서 최댓값이 tau_mid 를 넘음(글자는 안 짚어도 '아주 가까워요'는 아님)."""
    z, cand, tau, tau_mid = _scores(aligner_lp, scorer_lp, tokens, params, new_lp)
    near = bool(tau_mid is not None and len(z) and float(z.max()) > tau_mid)
    return _pick(z, cand, tau, tokens, text, phones), near


def recheck(aligner_lp: torch.Tensor, scorer_lp: torch.Tensor, tokens: list[str], text: str, phones: list[dict], params: Params) -> list[dict]:
    """점수 없이 '다시 들어 볼 소리' 후보(최대 MAX_OUT개): {"syllable": 글자 순서(0부터), "token": "o:ㅂ", "alt": "o:ㅁ", "t0", "t1"}.
    alt: 그 자리에서 목표 소리 대신 더 잘 맞은 소리(같은 종류). 화면은 '앱에는 ㅂ이 ㅁ처럼 들렸어요'로만 쓴다(점수·확률 없음).
    phones: score_log_probs 가 낸 소리별 구간(채점 가능한 토큰 순서). 문턱을 못 넘으면 빈 목록."""
    z, cand, tau, _ = _scores(aligner_lp, scorer_lp, tokens, params)
    return _pick(z, cand, tau, tokens, text, phones)


def _pick(z, cand, tau, tokens, text, phones) -> list[dict]:
    if not len(z) or float(z.max()) <= tau:
        return []
    i, alt = cand[int(z.argmax())]
    syl = jamo.token_syllable_index(text)
    if i >= len(syl) or syl[i] < 0:
        return []
    scorable_before = sum(1 for t in tokens[:i] if jamo.is_scorable(t))
    ph = phones[scorable_before] if scorable_before < len(phones) else None
    return [{"syllable": syl[i], "token": tokens[i], "alt": alt, "t0": ph["t0"] if ph else None, "t1": ph["t1"] if ph else None}][:MAX_OUT]


def enabled() -> bool:
    import os

    return os.environ.get("LIPLAB_SCORER_RECHECK", "1").strip().lower() not in ("0", "false", "off", "no")


__all__ = ["Params", "Refs", "RefsV2", "load_params", "load_refs", "sentence_key", "recheck", "scan", "candidate_scores", "enabled", "MIN_SNR_DB"]
