"""The Python engine reproduces packages/content/engine-vectors/*.json (the TypeScript engine must pass the same files)."""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

import pytest
from fsrs import Card, Rating

from liplab_api.config import REPO_ROOT
from liplab_api.modules.adaptive.engine import bands, elo, fatigue, ladder, mastery, select, staircase
from liplab_api.modules.adaptive.engine.review import grade
from liplab_api.modules.review.service import SCHEDULER

VEC = REPO_ROOT / "packages" / "content" / "engine-vectors"


def load(name: str) -> dict:
    return json.loads((VEC / f"{name}.json").read_text(encoding="utf-8"))


def close(a, b, tol: float = 1e-9) -> bool:
    if a is None or b is None:
        return a is b
    return abs(a - b) <= tol


def test_vector_files_exist() -> None:
    names = sorted(p.stem for p in Path(VEC).glob("*.json"))
    assert names == ["bands", "elo", "fatigue", "ladder", "mastery", "review", "selection", "staircase"]
    for n in names:
        doc = load(n)
        assert doc["engine"] == n and doc["engineVersion"] and doc["spec"]


def test_elo() -> None:
    v = load("elo")
    for c in v["predict"]:
        assert close(elo.predict(c["theta"], c["b"], c["c"]), c["expected"])
    for c in v["kFactor"]:
        params = elo.THETA_K if c["params"] == "theta" else elo.B_K
        assert close(elo.k_factor(c["n"], *params), c["expected"])
    for c in v["guessRate"]:
        assert close(elo.guess_rate(c["task"], c["options"]), c["expected"])
    for c in v["stepWeight"]:
        assert elo.step_weight(c["step"]) == c["expected"]
    for c in v["theta0"]:
        assert close(elo.theta0(c["bandTheta"], c["sameTaskThetas"]), c["expected"])
    for c in v["b0"]:
        assert elo.b0(c["difficulty"]) == c["expected"]
    for seq in v["sequences"]:
        st = seq["start"]
        theta, n, b, m = st["theta"], st["n"], st["b"], st["m"]
        for ev, exp in zip(seq["events"], seq["expected"], strict=True):
            u = elo.update(theta, n, b, m, ev["r"], ev["w"], seq["c"], seq["updateB"])
            theta, n, b, m = u.theta, u.n, u.b, u.m
            assert close(u.p, exp["p"]) and close(theta, exp["theta"]) and close(b, exp["b"]), seq["name"]
            assert (n, m) == (exp["n"], exp["m"])


def test_selection() -> None:
    v = load("selection")
    for c in v["pickScore"]:
        assert close(select.pick_score(c["p"], c["targetP"], c["weak"], c["reviewDue"], c["recent"]), c["expected"])
    for c in v["ranked"]:
        assert select.ranked([tuple(x) for x in c["scored"]]) == c["expected"]


def test_staircases() -> None:
    v = load("staircase")
    for seq in v["updown"]:
        s = staircase.UpDownState(level=seq["start"])
        for ok, exp in zip(seq["correct"], seq["expected"], strict=True):
            s = staircase.updown(s, ok, seq["lo"], seq["hi"])
            assert (s.level, s.streak, s.last_dir, s.reversals, s.trials) == (
                exp["level"], exp["streak"], exp["lastDir"], exp["reversals"], exp["trials"]), seq["name"]
    for seq in v["weightedSnr"]:
        s = staircase.SnrState(level=seq["start"])
        for prop, exp in zip(seq["proportions"], seq["expected"], strict=True):
            s = staircase.weighted_snr(s, prop)
            assert close(s.level, exp["level"]) and s.session_reversals == exp["sessionReversals"], seq["name"]
            assert close(staircase.snr_threshold(s), exp["threshold"])
            assert [round(x, 12) for x in s.reversal_levels] == exp["reversalLevels"]
    for c in v["sessionStart"]:
        assert staircase.snr_session_start(c["threshold"], c["fallback"], c["offsetDb"]) == c["expected"]
    for c in v["testStair"]:
        trials = [(s, ok) for s, ok in c["trials"]]
        assert staircase.test_next_snr(trials, c["nPractice"]) == c["expectedNext"], c["name"]
        assert staircase.test_srt(trials, c["nPractice"]) == c["expectedSrt"], c["name"]
    for seq in v["speed"]:
        s = staircase.SpeedState()
        for ok, exp in zip(seq["correct"], seq["expected"], strict=True):
            s = staircase.speed(s, ok)
            assert (s.index, staircase.RATES[s.index], len(s.window)) == (exp["index"], exp["rate"], exp["window"])


def test_ladder() -> None:
    v = load("ladder")
    for path in v["paths"]:
        s = ladder.ItemState()
        pol = ladder.HintPolicy(lips=path["policy"]["lips"], reveal_only=path["policy"]["revealOnly"])
        for ev, exp in zip(path["events"], path["expected"], strict=True):
            s = ladder.next_state(s, ladder.Event(ev["t"], ev.get("correct", False)), pol, path["sameViseme"])
            assert (s.step, s.credit, s.hinted, s.used_lips, s.replays) == (
                exp["step"], exp["credit"], exp["hinted"], exp["usedLips"], exp["replays"]), path["name"]
    for c in v["hintMode"]:
        assert ladder.hint_mode(c["estimate"], c["mastered"]) == c["expected"]
    for c in v["policyFor"]:
        pol, ui = ladder.policy_for(c["band"], c["lipsSetting"], c["estimate"], c["mastered"])
        assert {"lips": pol.lips, "revealOnly": pol.reveal_only, **ui} == c["expected"]


def test_mastery() -> None:
    v = load("mastery")
    for seq in v["sequences"]:
        raw, n = 0.0, 0
        for succ, exp in zip(seq["success"], seq["expected"], strict=True):
            raw, n = mastery.ewma_update(raw, n, succ)
            assert close(raw, exp["raw"]) and n == exp["n"] and close(mastery.ewma_estimate(raw, n), exp["estimate"])
    for c in v["isMastered"]:
        assert mastery.is_mastered(c["raw"], c["n"], c["talkers"], c["retests"], c["hinted"]) == c["expected"], c["name"]
    est, n = None, 0
    raw, k = 0.0, 0
    for succ, exp in zip(v["oldAppEquivalence"]["success"], v["oldAppEquivalence"]["expectedEstimates"], strict=True):
        est = mastery.old_app_update(est, n, succ)
        n += 1
        raw, k = mastery.ewma_update(raw, k, succ)
        assert close(est, exp) and close(mastery.ewma_estimate(raw, k), exp, 1e-6)  # both forms agree


def test_fatigue() -> None:
    v = load("fatigue")
    for c in v["cases"]:
        atts = [fatigue.FatigueAttempt(a["r"], a["p"], a["rtMs"], a["replays"]) for a in c["attempts"]]
        f = fatigue.fatigue(atts, c["elapsedS"], c["plannedS"])
        exp = c["expected"]
        assert (f.score, f.drop, f.slow, f.replay, f.long, f.suggest_stop) == (
            exp["score"], exp["drop"], exp["slow"], exp["replay"], exp["long"], exp["suggestStop"]), c["name"]
    for c in v["nextSessionAdjust"]:
        hist = [(x["effort"], x["accuracy"]) for x in c["history"]]
        assert fatigue.next_session_adjust(hist) == c["expected"]


def test_bands() -> None:
    v = load("bands")
    for c in v["cases"]:
        assert bands.estimate_band(c["profile"]) == c["expected"], c["name"]
    for k, start in v["bandStart"].items():
        assert bands.BAND_START[int(k)] == start


@pytest.mark.parametrize("name", ["again-then-goods", "lapse", "hard-path"])
def test_review(name: str) -> None:
    v = load("review")
    for c in v["grade"]:
        assert grade(c["correct"], c["replays"], c["rtMs"], c["medianRtMs"]) == c["expected"]
    seq = next(s for s in v["fsrsSequences"] if s["name"] == name)
    card = Card(card_id=0)
    for ev, exp in zip(seq["events"], seq["expected"], strict=True):
        card, _ = SCHEDULER.review_card(card, Rating(ev["rating"]), review_datetime=datetime.fromisoformat(ev["at"]))
        assert int(card.state) == exp["state"] and card.due.isoformat() == exp["due"]
        assert close(card.stability, exp["stability"], 1e-9) and close(card.difficulty, exp["difficulty"], 1e-9)
