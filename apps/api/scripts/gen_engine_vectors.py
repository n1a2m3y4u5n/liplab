"""Regenerate packages/content/engine-vectors/*.json from the Python engine.

Run only when engine behaviour changes on purpose (bump ENGINE_VERSION too):
    .venv/Scripts/python scripts/gen_engine_vectors.py
The TypeScript engine must pass the same files. tests/test_engine_vectors.py checks Python against them, and
tests/test_engine_anchors.py pins hand-computed values so the vectors are not only self-referential.
"""
from __future__ import annotations

import json
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "src"))

from fsrs import Card, Rating  # noqa: E402

from liplab_api import ENGINE_VERSION  # noqa: E402
from liplab_api.modules.adaptive.engine import bands, elo, fatigue, ladder, mastery, select, staircase  # noqa: E402
from liplab_api.modules.adaptive.engine.review import grade  # noqa: E402
from liplab_api.modules.review.service import SCHEDULER  # noqa: E402

OUT = HERE.parents[2] / "packages" / "content" / "engine-vectors"
TOL = 1e-9


def r(x: float | None) -> float | None:
    return None if x is None else round(x, 12)


def write(name: str, spec: str, description: str, body: dict) -> None:
    doc = {"engine": name, "engineVersion": ENGINE_VERSION, "spec": spec, "description": description, "tolerance": TOL, **body}
    (OUT / f"{name}.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")


# ---- elo -----------------------------------------------------------------------------------------------------------
def gen_elo() -> None:
    predict = [{"theta": t, "b": b, "c": c, "expected": r(elo.predict(t, b, c))}
               for t, b, c in [(0, 0, 1 / 3), (0, 0, 0.5), (1.2, -0.5, 0.25), (-2, 2.5, 1 / 3), (3, -3, 0.5), (0.4, 0.4, 1.0)]]
    kf = [{"n": n, "params": "theta", "expected": r(elo.k_factor(n, *elo.THETA_K))} for n in (0, 1, 10, 50, 150, 1000)]
    kf += [{"n": n, "params": "b", "expected": r(elo.k_factor(n, *elo.B_K))} for n in (0, 1, 10, 50, 1000, 5000)]
    sequences = []
    specs = [
        ("identify-3way-first-tries", "identify", 3, 0.0, 0, -0.5, 0, True, [(1, 1.0), (1, 1.0), (0, 1.0), (1, 1.0), (1, 1.0), (0, 1.0)]),
        ("ax-mixed-weights", "ax", 2, -1.0, 0, 0.5, 3, True, [(0, 1.0), (1, 0.5), (1, 0.0), (1, 1.0), (0, 0.5), (1, 1.0)]),
        ("transfer-item-never-moves-b", "identify", 4, 0.5, 12, 1.5, 40, False, [(1, 1.0), (0, 1.0), (1, 1.0)]),
        ("hint-steps-weight-zero", "identify", 2, 0.2, 5, 0.0, 9, True, [(0, 0.0), (0, 0.0), (1, 0.0)]),
    ]
    for name, task, n_opts, theta, n, b, m, upd_b, events in specs:
        c = elo.guess_rate(task, n_opts)
        exp = []
        for rr, w in events:
            u = elo.update(theta, n, b, m, rr, w, c, upd_b)
            theta, n, b, m = u.theta, u.n, u.b, u.m
            exp.append({"p": r(u.p), "theta": r(theta), "n": n, "b": r(b), "m": m})
        sequences.append({"name": name, "task": task, "options": n_opts, "c": r(c), "updateB": upd_b,
                          "start": {"theta": specs[[s[0] for s in specs].index(name)][3], "n": specs[[s[0] for s in specs].index(name)][4],
                                    "b": specs[[s[0] for s in specs].index(name)][5], "m": specs[[s[0] for s in specs].index(name)][6]},
                          "events": [{"r": rr, "w": w} for rr, w in events], "expected": exp})
    theta0 = [{"bandTheta": bt, "sameTaskThetas": o, "expected": r(elo.theta0(bt, o))}
              for bt, o in [(0.5, []), (-1.0, [0.2, -0.4]), (0.0, [1.0]), (-2.0, [-1.5, -2.5, 0.0])]]
    b0 = [{"difficulty": d, "expected": elo.b0(d)} for d in (1, 2, 3, 4, 5)]
    weights = [{"step": s, "expected": elo.step_weight(s)} for s in ("SOUND", "RETEST", "SOUND_TEXT", "SOUND_LIPS", "SLOW_LIPS", "REVEAL")]
    guess = [{"task": t, "options": o, "expected": r(elo.guess_rate(t, o))} for t, o in [("ax", 2), ("identify", 2), ("identify", 3), ("identify", 4)]]
    write("elo", "05-architecture §5.1", "P = c + (1-c)·σ(θ-b); θ += w·K(n)·(r-P); b -= w·K(m)·(r-P). n/m count updates with w > 0.",
          {"predict": predict, "kFactor": kf, "guessRate": guess, "stepWeight": weights, "theta0": theta0, "b0": b0, "sequences": sequences})


# ---- selection -----------------------------------------------------------------------------------------------------
def gen_select() -> None:
    scores = [{"p": p, "targetP": t, "weak": w, "reviewDue": rd, "recent": rc, "expected": r(select.pick_score(p, t, w, rd, rc))}
              for p, t, w, rd, rc in [(0.8, 0.8, False, False, False), (0.6, 0.8, True, False, False), (0.95, 0.8, False, True, True),
                                      (0.7, 0.75, True, True, False), (0.5, 0.85, False, False, True)]]
    ranked = [
        {"scored": [["a", -0.1], ["b", -0.05], ["c", -0.2], ["d", 0.0], ["e", -0.05]], "expected": select.ranked([("a", -0.1), ("b", -0.05), ("c", -0.2), ("d", 0.0), ("e", -0.05)])},
        {"scored": [["x", 0.1], ["y", 0.1]], "expected": select.ranked([("x", 0.1), ("y", 0.1)])},
    ]
    write("selection", "05-architecture §5.1 pick",
          "score = -|P-target| + 0.15·weak + 0.10·reviewDue - 0.20·seenInLast5; rank desc, ties by id asc; pick uniformly among the top 3 (RNG not part of the vectors).",
          {"weights": {"weak": select.W_WEAK, "review": select.W_REVIEW, "recent": select.W_RECENT, "topK": select.TOP_K,
                       "recentWindow": select.RECENT_WINDOW, "introBlock": select.INTRO_BLOCK},
           "pickScore": scores, "ranked": ranked})


# ---- staircases ----------------------------------------------------------------------------------------------------
def gen_staircase() -> None:
    updowns = []
    for name, lo, hi, start, resp in [
        ("choices-climb-and-fall", 2, 4, 3, [1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 1, 1, 1]),
        ("ax-level-floor", 1, 6, 1, [0, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1]),
        ("ax-level-ceiling", 1, 6, 5, [1] * 9 + [0]),
    ]:
        s = staircase.UpDownState(level=start)
        exp = []
        for x in resp:
            s = staircase.updown(s, bool(x), lo, hi)
            exp.append({"level": s.level, "streak": s.streak, "lastDir": s.last_dir, "reversals": s.reversals, "trials": s.trials})
        updowns.append({"name": name, "lo": lo, "hi": hi, "nDown": 3, "start": start, "correct": [bool(x) for x in resp], "expected": exp})
    snrs = []
    for name, start, props in [
        ("converge-from-plus10", 10.0, [1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1]),
        ("word-proportions", 15.0, [1.0, 0.75, 0.5, 0.25, 1.0, 1.0, 0.0, 0.8, 1.0, 1.0]),
        ("clamp-low", -8.0, [1, 1, 1, 1, 0, 1, 1]),
        ("clamp-high", 24.0, [0, 0, 1, 0]),
    ]:
        s = staircase.SnrState(level=start)
        exp = []
        for p in props:
            s = staircase.weighted_snr(s, float(p))
            exp.append({"level": r(s.level), "sessionReversals": s.session_reversals, "lastDir": s.last_dir, "trials": s.trials,
                        "reversalLevels": [r(x) for x in s.reversal_levels], "threshold": r(staircase.snr_threshold(s))})
        snrs.append({"name": name, "start": start, "proportions": [float(p) for p in props], "expected": exp})
    starts = [{"threshold": t, "fallback": f, "offsetDb": o, "expected": staircase.snr_session_start(t, f, o)}
              for t, f, o in [(None, 15.0, 0.0), (4.5, 10.0, 0.0), (4.5, 10.0, 2.0), (24.0, 10.0, 2.0), (-11.0, 10.0, 0.0)]]
    tests = []
    for name, trials, n_prac in [
        ("old-rule-20", [(10, 1), (6, 1), (2, 0), (6, 1), (2, 1), (0, 0), (2, 1), (0, 1), (-2, 0), (0, 0), (2, 1), (0, 1), (-2, 1),
                         (-4, 0), (-2, 0), (0, 1), (-2, 1), (-4, 0), (-2, 1), (-4, 0)], 0),
        ("practice-5-then-test", [(10, 1), (6, 1), (2, 0), (6, 1), (2, 1)] + [(-2, 0), (0, 1), (-2, None), (-2, 1), (-4, 0), (-2, 0),
                                  (0, 1), (-2, 1), (-4, 0), (-2, 1), (-4, 1), (-6, 0), (-4, 0), (-2, 1), (-4, 1), (-6, 0), (-4, 1),
                                  (-6, 0), (-4, 0), (-2, 1)], 5),
        ("too-short", [(10, 1), (6, 0)], 0),
    ]:
        tr = [(float(s), None if ok is None else bool(ok)) for s, ok in trials]
        tests.append({"name": name, "trials": [[s, ok] for s, ok in tr], "nPractice": n_prac,
                      "expectedNext": staircase.test_next_snr(tr, n_prac), "expectedSrt": staircase.test_srt(tr, n_prac)})
    speeds = []
    for name, resp in [("up-after-10-of-12", [1] * 9 + [0, 1, 1, 1]), ("not-yet", [1, 0] * 6), ("top-stays", [1] * 30)]:
        s = staircase.SpeedState()
        exp = []
        for x in resp:
            s = staircase.speed(s, bool(x))
            exp.append({"index": s.index, "rate": staircase.RATES[s.index], "window": len(s.window)})
        speeds.append({"name": name, "correct": [bool(x) for x in resp], "expected": exp})
    write("staircase", "05-architecture §5.2",
          "updown: 3-down-1-up on a discrete level (higher = harder). weightedSnr: ΔSNR = up·(1-s) - down·s; (down, up) = (1, 4) dB until 2 reversals this session, then (0.5, 2); range -10..25; threshold = mean of last 6 reversal levels once 4 exist, else mean of last 8 levels. testStair: old TEST_STAIR port. speed: 0.8/1.0/1.25, up after 10 of the last 12.",
          {"snrRange": [staircase.SNR_LO, staircase.SNR_HI], "rates": list(staircase.RATES), "updown": updowns, "weightedSnr": snrs,
           "sessionStart": starts, "testStair": tests, "speed": speeds})


# ---- ladder --------------------------------------------------------------------------------------------------------
def gen_ladder() -> None:
    A = lambda ok: {"t": "ANSWER", "correct": ok}  # noqa: E731
    H = {"t": "ASK_HINT"}
    R = {"t": "REPLAY"}
    paths = [
        ("first-try-correct", {"lips": True, "revealOnly": False}, False, [A(True)]),
        ("text-hint-then-retest-correct", {"lips": True, "revealOnly": False}, False, [A(False), A(True), A(True)]),
        ("text-hint-then-retest-miss", {"lips": True, "revealOnly": False}, False, [A(False), A(True), A(False)]),
        ("full-ladder-with-lips", {"lips": True, "revealOnly": False}, False, [A(False), A(False), A(False), A(False), A(True), A(True)]),
        ("lips-hint-solves", {"lips": True, "revealOnly": False}, False, [A(False), H, A(True), A(True)]),
        ("no-lips-policy-skips-lips", {"lips": False, "revealOnly": False}, False, [A(False), A(False), A(True), H]),
        ("same-viseme-skips-lips", {"lips": True, "revealOnly": False}, True, [A(False), A(False), A(True), A(True)]),
        ("mastered-reveal-only", {"lips": True, "revealOnly": True}, False, [A(False), A(True), A(True)]),
        ("ask-hint-first", {"lips": True, "revealOnly": False}, False, [H, R, R, A(True), A(True)]),
        ("replays-count", {"lips": True, "revealOnly": False}, False, [R, R, A(True), R, A(True)]),
    ]
    out = []
    for name, pol, same, events in paths:
        s = ladder.ItemState()
        policy = ladder.HintPolicy(lips=pol["lips"], reveal_only=pol["revealOnly"])
        exp = []
        for e in events:
            s = ladder.next_state(s, ladder.Event(e["t"], e.get("correct", False)), policy, same)
            exp.append({"step": s.step, "credit": s.credit, "hinted": s.hinted, "usedLips": s.used_lips, "replays": s.replays})
        out.append({"name": name, "policy": pol, "sameViseme": same, "events": events, "expected": exp})
    modes = [{"estimate": e, "mastered": m, "expected": ladder.hint_mode(e, m)}
             for e, m in [(None, False), (0.0, False), (59.99, False), (60.0, False), (84.99, False), (90.0, False), (90.0, True)]]
    policies = []
    for band, lips_setting in [(0, None), (1, None), (2, None), (3, False), (3, True), (4, None)]:
        pol, ui = ladder.policy_for(band, lips_setting, 70.0, False)
        policies.append({"band": band, "lipsSetting": lips_setting, "estimate": 70.0, "mastered": False,
                         "expected": {"lips": pol.lips, "revealOnly": pol.reveal_only, **ui}})
    write("ladder", "05-architecture §5.3",
          "Hint ladder. Steps SOUND→SOUND_TEXT→SOUND_LIPS→SLOW_LIPS→REVEAL→RETEST→DONE. Lip steps skipped if policy.lips is false or target and chosen share a viseme group. revealOnly jumps to REVEAL. Credit on DONE: 1.0 first try, 0.5 retest correct, 0 retest miss.",
          {"retestGap": ladder.RETEST_GAP, "paths": out, "hintMode": modes, "policyFor": policies})


# ---- mastery -------------------------------------------------------------------------------------------------------
def gen_mastery() -> None:
    seqs = []
    for name, succ in [("all-correct", [1] * 10), ("early-misses", [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]),
                       ("credits", [1, 0.5, 0, 1, 0.5, 1, 1, 0, 1, 1]), ("slipping", [1] * 12 + [0] * 4)]:
        raw, n, exp = 0.0, 0, []
        for s in succ:
            raw, n = mastery.ewma_update(raw, n, s)
            exp.append({"raw": r(raw), "n": n, "estimate": r(mastery.ewma_estimate(raw, n))})
        seqs.append({"name": name, "success": succ, "expected": exp})
    raw8 = 0.0
    for _ in range(8):
        raw8, _n = mastery.ewma_update(raw8, _, 1)
    cases = []
    for name, succ, talkers, retests, hinted in [
        ("mastered", [1] * 8, ["f1", "m1"], [], False),
        ("seven-items-too-few", [1] * 7, ["f1", "m1"], [], False),
        ("one-talker", [1] * 10, ["f1", "f1"], [], False),
        ("early-miss-still-mastered", [1, 1, 0, 1, 1, 1, 1, 1, 1, 1], ["f1", "m1"], [], False),
        ("below-85-recent-misses", [1, 1, 1, 1, 1, 1, 1, 0, 1, 0], ["f1", "m1"], [], False),
        ("hinted-3-of-5", [1] * 12, ["f1", "m1"], [1, 0, 1, 0, 1], True),
        ("hinted-4-of-5", [1] * 12, ["f1", "m1"], [0, 1, 1, 0, 1, 1], True),
        ("hinted-not-enough-retests", [1] * 12, ["f1", "m1"], [1, 1, 1], True),
    ]:
        raw, n = 0.0, 0
        for s in succ:
            raw, n = mastery.ewma_update(raw, n, s)
        cases.append({"name": name, "raw": r(raw), "n": n, "estimate": r(mastery.ewma_estimate(raw, n)), "talkers": talkers,
                      "retests": retests, "hinted": hinted, "expected": mastery.is_mastered(raw, n, talkers, retests, hinted)})
    old = []
    est, n = None, 0
    for s in [1, 0, 1, 1, 0.5, 1, 0, 1, 1, 1]:
        est = mastery.old_app_update(est, n, s)
        n += 1
        old.append(r(est))
    write("mastery", "05-architecture §5.4",
          "Bias-corrected EWMA (old app): E ← E + a(100·r − E), estimate = E / (1 − (1 − a)^n), a = 0.08. Mastered: estimate ≥ 85, n ≥ 8, ≥ 2 distinct talkers with a sound-only first-try correct, and if any hint was used, ≥ 4 correct in the last 5 retests.",
          {"alpha": mastery.ALPHA, "threshold": mastery.THRESHOLD, "minN": mastery.MIN_N, "sequences": seqs, "isMastered": cases,
           "oldAppEquivalence": {"success": [1, 0, 1, 1, 0.5, 1, 0, 1, 1, 1], "expectedEstimates": old}})


# ---- fatigue -------------------------------------------------------------------------------------------------------
def gen_fatigue() -> None:
    def att(rr, p, rt, rep):
        return {"r": rr, "p": p, "rtMs": rt, "replays": rep}

    fresh = [att(1, 0.8, 1500, 0)] * 6
    cases = [
        ("too-few-attempts", [att(0, 0.9, 5000, 3)] * 11, 100, 600),
        ("steady", fresh + [att(1, 0.8, 1600, 0)] * 6, 300, 600),
        ("small-dip-no-drop", fresh + [att(0, 0.8, 1500, 0)] * 2 + [att(1, 0.8, 1500, 0)] * 4, 300, 600),
        ("drop-only", fresh + [att(0, 0.8, 1500, 0)] * 3 + [att(1, 0.8, 1500, 0)] * 3, 300, 600),
        ("drop-and-slow", fresh + [att(0, 0.8, 2500, 0)] * 3 + [att(1, 0.8, 2400, 0)] * 3, 300, 600),
        ("slow-replay-long", fresh + [att(1, 0.8, 2300, 1)] * 6, 700, 600),
        ("all-signals", fresh + [att(0, 0.85, 4000, 2)] * 6, 900, 600),
        ("replay-floor", [att(1, 0.8, 1500, 0)] * 6 + [att(1, 0.8, 1500, 1)] * 6, 100, 600),
        ("null-rts", [att(1, 0.8, None, 0)] * 12, 100, 600),
    ]
    out = []
    for name, atts, elapsed, planned in cases:
        f = fatigue.fatigue([fatigue.FatigueAttempt(a["r"], a["p"], a["rtMs"], a["replays"]) for a in atts], elapsed, planned)
        out.append({"name": name, "attempts": atts, "elapsedS": elapsed, "plannedS": planned,
                    "expected": {"score": f.score, "drop": f.drop, "slow": f.slow, "replay": f.replay, "long": f.long, "suggestStop": f.suggest_stop}})
    adj = []
    for hist in [[], [(4, 0.7)], [(4, 0.7), (5, 0.6)], [(5, 0.6), (3, 0.8)], [(None, None), (2, 0.9)], [(2, 0.84)], [(4, 0.9), (4, 0.9), (2, 0.86)]]:
        adj.append({"history": [{"effort": e, "accuracy": a} for e, a in hist], "expected": fatigue.next_session_adjust(hist)})
    write("fatigue", "05-architecture §5.5",
          "first/last = first/latest 6 sound-only attempts (needs ≥ 12). drop = mean(r−P|last) < −0.20; slow = median(rt|last) > 1.5·median(rt|first) (null rts ignored); replay = mean(replays|last) ≥ 2·max(0.5, mean(replays|first)); long = elapsed > planned. F = 2·drop + slow + replay + long; suggest stop at F ≥ 3.",
          {"window": fatigue.WINDOW, "cases": out, "nextSessionAdjust": adj})


# ---- bands ---------------------------------------------------------------------------------------------------------
def gen_bands() -> None:
    def prof(comm=None, self_rating=None, detected=None, disc=None, words=None):
        return {"comm": comm, "selfRating": self_rating,
                "check": {"doneAt": None, "detected": detected, "discrimination": disc, "words": words, "dinSrt": None}}

    profiles = [
        ("empty-default-prior", prof()),
        ("sign-no-check", prof("sign")),
        ("text-detected-2", prof("text", 5, 2, 0.9, 0.9)),
        ("sign-detected-3-uses-check", prof("sign", 5, 3, 0.9, 0.9)),
        ("both-is-not-eyes-first", prof("both", None, None)),
        ("self-1", prof("speech", 1)), ("self-2", prof("speech", 2)), ("self-3", prof("speech", 3)),
        ("self-4", prof("speech", 4)), ("self-5", prof("speech", 5)),
        ("detected-2", prof("speech", 5, 2, 1.0, 1.0)),
        ("detected-3-disc-null", prof("speech", 5, 3, None, None)),
        ("disc-0.59", prof("speech", 5, 6, 0.59, 0.9)),
        ("disc-0.60-words-null", prof("speech", 5, 6, 0.6, None)),
        ("words-0.49", prof("speech", 5, 6, 0.8, 0.49)),
        ("words-0.50", prof("speech", 5, 6, 0.8, 0.5)),
        ("words-0.79", prof("speech", 5, 6, 0.8, 0.79)),
        ("words-0.80", prof("speech", 5, 6, 0.8, 0.8)),
        ("check-high-prior-low", prof("speech", 2, 6, 0.9, 0.95)),
        ("check-low-prior-high", prof("speech", 5, 4, 0.5, 0.9)),
        ("detected-0-speech", prof("speech", None, 0, None, None)),
    ]
    cases = [{"name": n, "profile": p, "expected": bands.estimate_band(p)} for n, p in profiles]
    write("bands", "02-learning-design §3 · apps/web/src/state/profile.ts estimateBand · 05-architecture §5.6",
          "estimateBand must match profile.ts exactly. bandStart maps 0..4 to the §5.6 start table (4→A, 3→A quiet until words mastered, 2→B, 1→C, 0→D).",
          {"cases": cases, "bandStart": {str(k): v for k, v in bands.BAND_START.items()}})


# ---- review --------------------------------------------------------------------------------------------------------
def gen_review() -> None:
    grades = [{"correct": c, "replays": rp, "rtMs": rt, "medianRtMs": med, "expected": grade(c, rp, rt, med)}
              for c, rp, rt, med in [(False, 0, 900, 1000), (True, 2, 900, 1000), (True, 1, 2001, 1000), (True, 1, 2000, 1000),
                                     (True, 0, 5000, None), (True, 0, None, 1000), (True, 0, 800, 1000)]]
    t0 = datetime(2026, 12, 1, 0, 0, tzinfo=UTC)
    sequences = []
    for name, steps in [
        ("again-then-goods", [(1, 0), (3, 0.01), (3, 1), (3, 4), (3, 15)]),
        ("lapse", [(1, 0), (3, 0.01), (3, 1), (3, 4), (1, 10), (3, 10.01), (2, 12)]),
        ("hard-path", [(1, 0), (2, 0.02), (2, 1), (3, 3)]),
    ]:
        card = Card(card_id=0)
        exp, events = [], []
        for rating, day in steps:
            at = t0 + timedelta(days=day)
            card, _ = SCHEDULER.review_card(card, Rating(rating), review_datetime=at)
            events.append({"rating": rating, "at": at.isoformat()})
            exp.append({"state": int(card.state), "step": card.step, "stability": r(card.stability), "difficulty": r(card.difficulty),
                        "due": card.due.isoformat()})
        sequences.append({"name": name, "events": events, "expected": exp})
    write("review", "05-architecture §5.7",
          "grade: first-try wrong → Again(1); correct with ≥ 2 replays or rt > 2× personal median → Hard(2); else Good(3). Schedules are py-fsrs 6 defaults with desired retention 0.9, maximum interval 60 days, fuzzing off, learning steps 1m/10m, relearning 10m.",
          {"scheduler": {"desiredRetention": 0.9, "maximumIntervalDays": 60, "fuzzing": False}, "grade": grades, "fsrsSequences": sequences})


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for fn in (gen_elo, gen_select, gen_staircase, gen_ladder, gen_mastery, gen_fatigue, gen_bands, gen_review):
        fn()
    print("wrote", ", ".join(sorted(p.name for p in OUT.glob("*.json"))))
