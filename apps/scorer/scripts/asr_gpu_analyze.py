"""SPKREC2 분석: asr_gpu_eval.py 가 만든 JSONL 로 철자 CER·기대 문장 맞음 판정(오거부/오수락)·지연을 낸다.

  python asr_gpu_analyze.py var/turbo.jsonl [var/medium.jsonl ...] --json var/asr_gpu_summary.json

판정 점수 = 정규화 편집거리(두 글의 한글 음절만, 공백·문장부호 뺌, ÷ 긴 쪽 길이). 점수 ≤ τ 이면 '맞게 들림'.
  양성: 정답 문장을 기대로 줌 / 음성: 다른 문장(other)·한 소리만 다른 문장(pair)·마지막 낱말만 다른 문장(word)을 기대로 줌.
  오거부 = 양성인데 '다르게 들림', 오수락 = 음성인데 '맞게 들림'. 'τ 고르기'는 오거부와 음성 평균 오수락의 평균이 가장 작은 값.
"""
from __future__ import annotations

import argparse
import json
import random
import statistics as st
from pathlib import Path

NEG = ("other", "pair", "word")


def norm(s: str) -> str:
    return "".join(c for c in s if "가" <= c <= "힣")


def lev(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        for j, y in enumerate(b, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y))
        prev = cur
    return prev[-1]


def dist(a: str, b: str) -> float:
    a, b = norm(a), norm(b)
    return lev(a, b) / max(1, len(a), len(b))


def cer(hyp: str, ref: str) -> float:
    ref = norm(ref)
    return lev(norm(hyp), ref) / max(1, len(ref))


def pct(v: list[float], q: float) -> int:
    return int(sorted(v)[min(len(v) - 1, int(q * len(v)))]) if v else -1


def combo(rows: list[dict]) -> dict:
    """두 번 받아쓰기(기대 문장 없이 free, 기대 문장을 알려 주고 ip)의 거리로 3갈래 판정을 찾는다.
    match : d_ip ≤ a 이고 d_free ≤ b      differ : d_ip > c      그 사이 = unsure
    오판 = 양성이 differ 로 나옴(오거부) + 음성이 match 로 나옴(오수락). unsure 는 오판이 아니라 '다시 말해 볼까요'."""
    if "ip_true" not in rows[0]:
        return {}
    pos = [(dist(r["ip_true"], r["prompts"]["true"]), dist(r["free"], r["prompts"]["true"])) for r in rows]
    neg = {k: [(dist(r[f"ip_{k}"], r["prompts"][k]), dist(r["free"], r["prompts"][k])) for r in rows] for k in NEG}
    best = None
    for a in (0.0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3):
        for b in (0.2, 0.3, 0.4, 0.5, 0.6, 1.01):
            for c in (0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6):
                if c < a:
                    continue
                def cls(x):
                    return "match" if x[0] <= a and x[1] <= b else "differ" if x[0] > c else "unsure"
                pc = [cls(x) for x in pos]
                fr = pc.count("differ") / len(pc)
                pu = pc.count("unsure") / len(pc)
                fa, nu = {}, {}
                for k, v in neg.items():
                    nc = [cls(x) for x in v]
                    fa[k] = nc.count("match") / len(nc)
                    nu[k] = nc.count("unsure") / len(nc)
                err = max(fr, max(fa.values()))
                score = err + 0.2 * (pu + sum(nu.values()) / len(nu)) / 2
                if best is None or score < best[0]:
                    best = (score, a, b, c, fr, pu, fa, nu)
    _, a, b, c, fr, pu, fa, nu = best
    return {"a_ip_match_max": a, "b_free_match_max": b, "c_ip_differ_min": c, "falseReject": round(fr, 4), "positiveUnsure": round(pu, 4),
            "falseAccept": {k: round(v, 4) for k, v in fa.items()}, "negativeUnsure": {k: round(v, 4) for k, v in nu.items()}}


def summarize(rows: list[dict], label: str) -> dict:
    out: dict = {"label": label, "n": len(rows)}
    if not rows:
        return out
    out["cer"] = {}
    for mode in ("free", "ip_true", "hw_true", "ip_other", "hw_other", "ip_pair", "ip_word"):
        if mode in rows[0]:
            v = [cer(r[mode], r["text"]) for r in rows]
            out["cer"][mode] = {"mean": round(sum(v) / len(v), 4), "median": round(st.median(v), 4),
                                "exact": round(sum(x == 0 for x in v) / len(v), 4), "le15": round(sum(x <= 0.15 for x in v) / len(v), 4)}
    # 판정
    out["decision"] = {}
    for rule, key in (("free", "free"), ("initial_prompt", "ip"), ("hotwords", "hw")):
        if rule != "free" and f"{key}_true" not in rows[0]:
            continue

        def scores(kind: str) -> list[float]:
            if rule == "free":
                src = lambda r: r["free"]  # noqa: E731
            else:
                src = lambda r: r[f"{key}_{kind}"]  # noqa: E731
            exp = lambda r: r["prompts"][kind]  # noqa: E731
            return [dist(src(r), exp(r)) for r in rows]

        pos = scores("true")
        neg = {k: scores(k) for k in NEG}
        best = None
        grid = [i / 100 for i in range(0, 101, 2)]
        table = []
        for t in grid:
            fr = sum(s > t for s in pos) / len(pos)
            fa = {k: sum(s <= t for s in v) / len(v) for k, v in neg.items()}
            avg = (fr + sum(fa.values()) / len(fa)) / 2
            table.append((t, fr, fa, avg))
            if best is None or avg < best[3]:
                best = (t, fr, fa, avg)
        # '다른 문장'·'낱말 하나 다름' 오수락 5% 이하를 지키는 가장 느슨한 τ 에서의 오거부
        ok = [x for x in table if x[2]["other"] <= 0.05 and x[2]["word"] <= 0.05]
        loose = max(ok, key=lambda x: x[0]) if ok else None
        out["decision"][rule] = {
            "best": {"tau": best[0], "falseReject": round(best[1], 4), "falseAccept": {k: round(v, 4) for k, v in best[2].items()}},
            "atFA5": None if not loose else {"tau": loose[0], "falseReject": round(loose[1], 4), "falseAccept": {k: round(v, 4) for k, v in loose[2].items()}},
        }
    out["combo"] = combo(rows)
    # 후보 4개(정답 1 + 다른 문장 3) 중 고르기, 정답이 후보에 없을 때 거르기: 자유 받아쓰기 기준
    rng = random.Random(7)
    texts = [r["text"] for r in rows]
    top1 = ok_n = 0
    miss = []
    for r in rows:
        others = rng.sample([t for t in texts if t != r["text"]], 3)
        cands = [r["text"]] + others
        d = [dist(r["free"], c) for c in cands]
        top1 += d.index(min(d)) == 0
        ok_n += 1
        miss.append(min(dist(r["free"], c) for c in others))
    out["candidates4"] = {"top1": round(top1 / ok_n, 4), "noneOfThem": {f"accept@{t}": round(sum(m <= t for m in miss) / len(miss), 4) for t in (0.3, 0.4, 0.5)}}
    # 지연
    out["latencyMs"] = {}
    for mode in ("free", "ip_true", "hw_true"):
        if f"ms_{mode}" in rows[0]:
            v = [r[f"ms_{mode}"] for r in rows]
            out["latencyMs"][mode] = {"p50": pct(v, 0.5), "p95": pct(v, 0.95), "max": max(v)}
    return out


def multi(rows: list[dict], a: float = 0.2, b: float = 0.6, c: float = 0.5) -> dict:
    """후보 3개를 한 프롬프트로 준 시험: 정답이 후보에 있을 때(in) 고른 후보가 맞는지·판정, 정답이 없을 때(out) 오수락."""
    out: dict = {"n": len(rows)}
    for part, key, ck in (("truthInCandidates", "mp_in", "cands_in"), ("truthNotInCandidates", "mp_out", "cands_out")):
        right = wrong_match = unsure = differ = match_n = 0
        for r in rows:
            cands = r[ck]
            rowsd = sorted(((dist(r[key], c), dist(r["free"], c), i) for i, c in enumerate(cands)))
            dp, df, best = rowsd[0]
            v = "match" if dp <= a and df <= b else "differ" if dp > c else "unsure"
            if part == "truthInCandidates":
                truth = cands.index(r["text"])
                if v == "match":
                    match_n += 1
                    right += best == truth
                    wrong_match += best != truth
                elif v == "unsure":
                    unsure += 1
                else:
                    differ += 1
            else:
                if v == "match":
                    match_n += 1
                elif v == "unsure":
                    unsure += 1
                else:
                    differ += 1
        n = len(rows)
        out[part] = {"match": round(match_n / n, 4), "unsure": round(unsure / n, 4), "differ": round(differ / n, 4)}
        if part == "truthInCandidates":
            out[part].update({"matchedRightOne": round(right / n, 4), "matchedWrongOne": round(wrong_match / n, 4)})
    lat = [r["ms_mp_in"] for r in rows]
    out["latencyMsPrimed"] = {"p50": pct(lat, 0.5), "p95": pct(lat, 0.95)}
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--multi", default="", help="turbo_multi.jsonl 분석")
    ap.add_argument("files", nargs="*")
    ap.add_argument("--json", default="")
    a = ap.parse_args()
    if a.multi:
        rows = [json.loads(line) for line in Path(a.multi).read_text(encoding="utf-8").splitlines() if line.strip()]
        print(json.dumps({"all": multi(rows), "short4to6": multi([r for r in rows if r["syl"] <= 6])}, ensure_ascii=False))
        return
    res = {}
    for f in a.files:
        rows = [json.loads(line) for line in Path(f).read_text(encoding="utf-8").splitlines() if line.strip()]
        meta_p = Path(f + ".meta.json")
        meta = json.loads(meta_p.read_text(encoding="utf-8")) if meta_p.exists() else {}
        short = [r for r in rows if r["syl"] <= 6]
        res[Path(f).stem] = {"meta": meta, "all": summarize(rows, "all"), "short4to6": summarize(short, "short 4-6 syl")}
        print(Path(f).stem, json.dumps(meta))
        for part in ("all", "short4to6"):
            print(" ", json.dumps(res[Path(f).stem][part], ensure_ascii=False))
    if a.json:
        Path(a.json).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
