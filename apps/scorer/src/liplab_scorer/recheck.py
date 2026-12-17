"""'다시 들어 볼 소리' 신호 (결정 0030). 점수·칸·보류와 별개이고, 점수 숫자를 내지 않는다.

방법(docs/03-eval/speaking-phoneme-errors-2026-12-14.md): 목표 글의 자모 토큰 열 y와, 자리 i의 토큰을 같은 종류(첫소리·모음·받침)의
다른 소리 a로 바꾼 열 y(i→a)의 CTC 로그우도 차 LLR = log P(y(i→a)) − log P(y)를 정렬기·채점기 두 확률로 구한다. 맞게 읽었으면 대개 음수,
대안 소리를 냈으면 그 자리에서 양수다. 후보(i, a)마다 14개 값(LLR, 비슷한 소리 여부, 종류, 개발 문장에서 구한 소리 짝별 표준화 값,
같은 자리 대안 사이 상대 위치 등)에 로지스틱 판정기를 걸고(recheck_params.json), 가장 높은 후보가 **엄격한 문턱**을 넘을 때만 그 글자 하나를 낸다.
문턱은 개발 문장에서 맞게 읽은 말 거짓 표시 2%로 정했다(정밀도 우선: 놓치는 것이 많아도 된다).

합성 음성 시험(시험 문장·1차 세트) 수치는 위 문서. 사람·청각장애 화자에서는 재지 않았다. 켜기: LIPLAB_SCORER_RECHECK(기본 1, 0이면 끔).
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
class Params:
    version: str
    tau: float
    mu: np.ndarray
    sd: np.ndarray
    p: np.ndarray
    null: dict[tuple[str, str], tuple[float, float, float, float]]


def load_params(path: Path | None = None) -> Params | None:
    try:
        d = json.loads((path or PARAMS_PATH).read_text(encoding="utf-8"))
        null = {tuple(k.split("|", 1)): tuple(v) for k, v in d["null"].items()}
        return Params(d["version"], float(d["tau"]), np.array(d["mu"], np.float32), np.array(d["sd"], np.float32), np.array(d["p"], np.float64), null)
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


def candidate_scores(aligner_lp: torch.Tensor, scorer_lp: torch.Tensor, tokens: list[str], params: Params) -> tuple[np.ndarray, list[tuple[int, str]]]:
    """→ (후보별 판정 점수(로짓), [(토큰 자리, 대안 토큰)])"""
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
        return np.zeros(0), []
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
    return z, [(m[0], m[2]) for m in meta]


def recheck(aligner_lp: torch.Tensor, scorer_lp: torch.Tensor, tokens: list[str], text: str, phones: list[dict], params: Params) -> list[dict]:
    """점수 없이 '다시 들어 볼 소리' 후보(최대 MAX_OUT개): {"syllable": 글자 순서(0부터), "token": "o:ㅂ", "alt": "o:ㅁ", "t0", "t1"}.
    alt: 그 자리에서 목표 소리 대신 더 잘 맞은 소리(같은 종류). 화면은 '앱에는 ㅂ이 ㅁ처럼 들렸어요'로만 쓴다(점수·확률 없음).
    phones: score_log_probs 가 낸 소리별 구간(채점 가능한 토큰 순서). 문턱을 못 넘으면 빈 목록."""
    z, cand = candidate_scores(aligner_lp, scorer_lp, tokens, params)
    if not len(z) or float(z.max()) <= params.tau:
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


__all__ = ["Params", "load_params", "recheck", "candidate_scores", "enabled", "MIN_SNR_DB"]
