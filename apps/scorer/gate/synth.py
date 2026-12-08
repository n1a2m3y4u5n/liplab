"""Synthetic gate data with a known structure — for tests, the precision simulation and the harness dry run.
NOT human data: every row has source=synthetic, which forces run_gate into dry-run mode.

    .venv/Scripts/python -m gate.synth --out var/gate/synth   → manifest.csv, scores.jsonl, machine.jsonl

Model (display-score points; chosen so the old 608/538 numbers are roughly reproduced, model card §3):
- speaker effect a ~ N(0, 1); clip quality q = mu_group + sd_group·a + clip noise (−6 in noise)
- matched reading: display = q + machine error; different sentence: 75 % 'mismatch' abstain, else N(42, 12)
- signal abstain per recording (2 % quiet, 10 % noise) applies to every pair made from that recording
- SLP accept ~ Bernoulli(sigmoid((q − 62)/5)) per rater; intelligibility = 100·sigmoid((q − 60)/9) + rater noise
- per-jamo errors (general 3 %, hi 10 %), chips Beta(9,1.6) correct / Beta(3,3) distorted / Beta(2,5) substituted
- pair check: produced = target 97 % (general) / 85 % (hi); machine abstains 15 %, else right 95 % / 88 %
- VOT: estimate = hand mark + N(0, 9 ms), 5 % outliers N(0, 40 ms)
"""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

import numpy as np

from . import prereg
from .manifest import Row, expand_mismatch, scorable_tokens

SENTENCES = ["안녕하세요.", "천천히 말해 주세요.", "다시 한번 말해 주시겠어요?", "글로 써 주실 수 있나요?",
             "오늘 날씨가 좋네요.", "도와주셔서 고맙습니다.", "예약하고 왔어요.", "머리가 아파요.", "어제부터 열이 났어요.",
             "이 약은 언제 먹어요?", "진료비는 어디서 내요?", "이거 얼마예요?", "물 좀 주세요.", "카드로 계산할게요.",
             "포장해 주세요.", "메뉴판 좀 보여 주세요."]
DEVICES = ["iphone-se3", "iphone-12", "iphone-15", "galaxy-a35", "galaxy-s23", "galaxy-a15", "pixel-7a", "android-old"]
PAIRS = [("바", "파"), ("다", "타"), ("가", "카"), ("자", "차"), ("불", "풀"), ("달", "탈"), ("굴", "꿀"), ("방", "빵")]


def _sig(x):
    return 1 / (1 + np.exp(-x))


def generate(n_general: int = 30, n_hi: int = 20, quiet: int = 24, noisy: int = 12, sound_labelled: int = 10,
             seed: int = 1, mu: tuple[float, float] = (86.0, 76.0), sd_spk: tuple[float, float] = (4.0, 9.0),
             sd_clip: float = 7.0, sd_machine: float = 5.0, pair_speakers: tuple[int, int] = (20, 15),
             pair_items: int = 40, vot_speakers: int = 20, vot_per_speaker: int = 10,
             mismatch_k: int = prereg.MISMATCH_PER_RECORDING, p_mismatch_abstain: float = 0.75,
             mismatch_mu: float = 42.0, mismatch_sd: float = 12.0, sd_spk_machine: float = 0.0,
             p_content_abstain: tuple[float, float] = (0.03, 0.08), spk_df: float = 0.0) -> tuple[list[Row], dict[str, dict], dict[str, dict]]:
    """→ (rows incl. synthetic different-sentence pairs, scorer cache by key, machine outputs by file).
    spk_df > 2: speaker effects from a unit-variance t distribution (a few very hard-to-score speakers, as in 608 where
    one speaker held 23 of 40 low correct reads); 0 = normal.
    sd_spk_machine: speaker-level scorer bias (display points) shared by that speaker's matched *and* different-sentence
    scores — how much worse the model hears some voices; it is what makes speakers differ in separability."""
    rng = np.random.default_rng(seed)
    rows: list[Row] = []
    scores: dict[str, dict] = {}
    machine: dict[str, dict] = {}
    speakers = [(f"g{i:02d}", "general", "") for i in range(n_general)]
    speakers += [(f"h{i:02d}", "ci" if i % 2 == 0 else "ha", "pre" if i % 4 < 2 else "post") for i in range(n_hi)]
    signal_abstain: dict[str, str | None] = {}
    bias: dict[str, float] = {}
    tok_cache = {s: scorable_tokens(s) for s in SENTENCES}
    for k, (spk, group, onset) in enumerate(speakers):
        hi = group != "general"
        a = rng.standard_t(spk_df) / np.sqrt(spk_df / (spk_df - 2)) if spk_df > 2 else rng.standard_normal()
        bias[spk] = sd_spk_machine * rng.standard_normal()
        device = DEVICES[k % len(DEVICES)]
        texts = rng.choice(SENTENCES, size=quiet + noisy, replace=True)
        for j, text in enumerate(texts):
            cond = "quiet" if j < quiet else "noise"
            q = mu[hi] + sd_spk[hi] * a + sd_clip * rng.standard_normal() - (6.0 if cond == "noise" else 0.0)
            f = f"synth/{spk}/{j:03d}.wav"
            r = Row(file=f, speaker=spk, group=group, onset=onset, device=device, condition=cond, text=str(text),
                    matches=True, source="synthetic")
            p_acc = _sig((q - 62) / 5)
            r.accept = (float(rng.random() < p_acc), float(rng.random() < p_acc))
            intel = 100 * _sig((q - 60) / 9)
            r.intel = tuple(float(np.clip(intel + 7 * rng.standard_normal(), 0, 100)) for _ in range(2))
            sig = None
            if rng.random() < (0.10 if cond == "noise" else 0.02):
                sig = "low_snr" if cond == "noise" else "too_short"
            signal_abstain[f] = sig
            toks = tok_cache[str(text)]
            p_err = (0.10 + (0.05 if a < -1 else 0.0)) if hi else 0.03
            truth = np.where(rng.random(len(toks)) < p_err, rng.integers(1, 3, len(toks)), 0)
            chips = np.where(truth == 0, rng.beta(9, 1.6, len(toks)),
                             np.where(truth == 1, rng.beta(3, 3, len(toks)), rng.beta(2, 5, len(toks))))
            if j < sound_labelled and cond == "quiet":
                r2 = truth.copy()
                flip = rng.random(len(toks)) < 0.10
                r2[flip] = np.clip(r2[flip] + rng.choice([-1, 1], flip.sum()), 0, 2)
                r.sounds = ([int(v) for v in truth], [int(v) for v in r2])
            rows.append(r)
            if sig:
                scores[r.key] = {"key": r.key, "status": "abstain", "abstain": sig}
            elif rng.random() < p_content_abstain[hi]:
                scores[r.key] = {"key": r.key, "status": "abstain", "abstain": "mismatch"}
            else:
                d = float(np.clip(round(q + bias[spk] + sd_machine * rng.standard_normal(), 1), 0, 99.9))
                scores[r.key] = {"key": r.key, "status": "scored", "display": d,
                                 "phones": [{"token": t, "chip": round(float(c), 4)} for t, c in zip(toks, chips)]}
        # pair check
        n_pair_spk = pair_speakers[hi]
        idx_in_group = int(spk[1:])
        if idx_in_group < n_pair_spk:
            for j in range(pair_items):
                tgt, foil = PAIRS[j % len(PAIRS)]
                f = f"synth/{spk}/pair{j:03d}.wav"
                u = rng.random()
                heard = "target" if u < (0.85 if hi else 0.97) else ("foil" if u < (0.97 if hi else 1.0) else "other")
                r = Row(file=f, speaker=spk, group=group, onset=onset, device=device, condition="quiet", text=tgt,
                        matches=True, task="pair", source="synthetic", pair=(tgt, foil, heard))
                rows.append(r)
                if rng.random() < 0.15:
                    choice = "abstain"
                else:
                    right = rng.random() < (0.88 if hi else 0.95)
                    other = {"target": "foil", "foil": "target"}.get(heard, "target")
                    choice = heard if (right and heard != "other") else other
                machine[f] = {"pair_choice": choice}
        if k < vot_speakers:
            for j in range(vot_per_speaker):
                f = f"synth/{spk}/vot{j:03d}.wav"
                ref = float(rng.uniform(10, 90))
                err = rng.normal(0, 40) if rng.random() < 0.05 else rng.normal(0, 9)
                r = Row(file=f, speaker=spk, group=group, onset=onset, device=device, condition="quiet", text="파",
                        matches=True, task="vot", source="synthetic", vot_ref=round(ref, 1))
                rows.append(r)
                machine[f] = {"vot_est_ms": round(ref + float(err), 1)}
    expanded = expand_mismatch(rows, k=mismatch_k)  # prereg.SEED: run_gate re-creates exactly these pairs from the CSV
    for r in expanded[len(rows):]:
        sig = signal_abstain.get(r.file)
        if sig:
            scores[r.key] = {"key": r.key, "status": "abstain", "abstain": sig}
        elif rng.random() < p_mismatch_abstain:
            scores[r.key] = {"key": r.key, "status": "abstain", "abstain": "mismatch"}
        else:
            d = float(np.clip(round(mismatch_mu + bias[r.speaker] + mismatch_sd * rng.standard_normal(), 1), 0, 99.9))
            toks = scorable_tokens(r.text)
            scores[r.key] = {"key": r.key, "status": "scored", "display": d,
                             "phones": [{"token": t, "chip": round(float(rng.beta(2, 4)), 4)} for t in toks]}
    return expanded, scores, machine


def write(out: Path, rows: list[Row], scores: dict[str, dict], machine: dict[str, dict]) -> None:
    """manifest.csv (recorded rows only — run_gate re-creates the different-sentence pairs), scores.jsonl, machine.jsonl."""
    out.mkdir(parents=True, exist_ok=True)
    cols = ["file", "speaker_id", "group", "onset", "device", "condition", "target_text", "read_text_matches", "task",
            "source", "slp1_intel", "slp2_intel", "slp1_accept", "slp2_accept", "sounds_r1", "sounds_r2",
            "pair_target", "pair_foil", "pair_heard", "vot_ref_ms"]
    fmt = lambda v: "" if v is None else (f"{v:.1f}" if isinstance(v, float) else str(v))  # noqa: E731
    lab = lambda s: "" if s is None else " ".join("-" if v is None else str(v) for v in s)  # noqa: E731
    with (out / "manifest.csv").open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(cols)
        for r in rows:
            if r.synthetic_pair:
                continue
            p = r.pair or ("", "", "")
            w.writerow([r.file, r.speaker, r.group, r.onset, r.device, r.condition, r.text, str(r.matches).lower(),
                        r.task, r.source, fmt(r.intel[0]), fmt(r.intel[1]),
                        "" if r.accept[0] is None else int(r.accept[0]), "" if r.accept[1] is None else int(r.accept[1]),
                        lab(r.sounds[0]), lab(r.sounds[1]), p[0], p[1], p[2], fmt(r.vot_ref)])
    with (out / "scores.jsonl").open("w", encoding="utf-8") as fh:
        for v in scores.values():
            fh.write(json.dumps(v, ensure_ascii=False) + "\n")
    with (out / "machine.jsonl").open("w", encoding="utf-8") as fh:
        for f, v in machine.items():
            fh.write(json.dumps({"file": f, **v}, ensure_ascii=False) + "\n")


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=Path("var/gate/synth"))
    ap.add_argument("--seed", type=int, default=1)
    a = ap.parse_args(argv)
    rows, scores, machine = generate(seed=a.seed)
    write(a.out, rows, scores, machine)
    print(f"synthetic gate set → {a.out} ({sum(not r.synthetic_pair for r in rows)} recorded rows)")


if __name__ == "__main__":
    main()
