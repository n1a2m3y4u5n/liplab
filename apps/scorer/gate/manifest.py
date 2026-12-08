"""Gate manifest: one CSV row per (recording, target text). UTF-8 (BOM allowed), header row, comma separated.

Required columns
  file               WAV path relative to --audio-root (16 kHz mono 16-bit, as the app uploads it). Never in the repo.
  speaker_id         pseudonymous ID (no names). Compared after strip + casefold, so 'S01' and 's01 ' are one speaker.
  group              general | ci (cochlear implant) | ha (hearing aid). ci + ha form the 'hi' (청각장애) gate group.
  onset              pre | post (language onset of the hearing loss); empty for general
  device             device model label, e.g. galaxy-a35, iphone-se3 (plan: 8 kinds)
  condition          quiet | noise
  target_text        the sentence/word shown on screen (what the scorer is asked to score against)
  read_text_matches  true | false — the recording is a reading of target_text (false: a real misreading)
Optional columns
  task               sentence (default) | pair | vot — which gate row the recording feeds
  source             human (default) | tts | synthetic. Anything but human forces --dry-run.
  slp1_intel, slp2_intel     0–100 intelligibility of target_text in this recording, two SLPs, blind (prereg §6)
  slp1_accept, slp2_accept   1 | 0 — "목표 문장을 알아들을 수 있게 읽었다" (the calibration target, prereg §5)
  sounds_r1, sounds_r2       per-sound labels, one per *scorable jamo* of target_text in scorer order, space
                             separated: 0 맞음 · 1 왜곡 · 2 대치/생략 · - 평가 안 함.
                             `python -m gate.manifest tokens "문장"` prints the order to label.
  pair_target, pair_foil     task=pair: the minimal pair ('바', '파'); target is what the screen asked for
  pair_heard                 task=pair: SLP consensus of what was produced: target | foil | other
  vot_ref_ms                 task=vot: hand-marked voice onset time (ms)

Machine outputs never go in the manifest. Sentence scores come from the scorer (cached as JSONL, see run_gate);
pair choices (`pair_choice`: target|foil|abstain) and VOT estimates (`vot_est_ms`) come from their own components as
JSONL lines keyed by `file` (--machine).

Synthetic 'different sentence' pairs: each correctly read sentence recording is also scored against
prereg.MISMATCH_PER_RECORDING other target texts of the manifest (seeded). They carry no SLP labels.
"""
from __future__ import annotations

import csv
import hashlib
import io
import sys
import wave
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from . import prereg

REQUIRED = ("file", "speaker_id", "group", "onset", "device", "condition", "target_text", "read_text_matches")
OPTIONAL = ("task", "source", "slp1_intel", "slp2_intel", "slp1_accept", "slp2_accept", "sounds_r1", "sounds_r2",
            "pair_target", "pair_foil", "pair_heard", "vot_ref_ms")
GROUPS = ("general", "ci", "ha")
TASKS = ("sentence", "pair", "vot")
TRUE, FALSE = {"true", "1", "yes", "y", "t"}, {"false", "0", "no", "n", "f"}


class ManifestError(ValueError):
    def __init__(self, problems: list[str]):
        super().__init__(f"{len(problems)} problem(s) in the manifest:\n  " + "\n  ".join(problems[:40]))
        self.problems = problems


@dataclass
class Row:
    file: str
    speaker: str
    group: str
    onset: str
    device: str
    condition: str
    text: str
    matches: bool
    task: str = "sentence"
    source: str = "human"
    intel: tuple[float | None, float | None] = (None, None)
    accept: tuple[float | None, float | None] = (None, None)
    sounds: tuple[list[int | None] | None, list[int | None] | None] = (None, None)
    pair: tuple[str, str, str] | None = None
    vot_ref: float | None = None
    synthetic_pair: bool = False   # made by expand_mismatch, not recorded
    line: int = 0
    machine: dict = field(default_factory=dict)

    @property
    def hi(self) -> bool:
        return self.group in ("ci", "ha")

    @property
    def gate_group(self) -> str:
        return "hi" if self.hi else "general"

    @property
    def key(self) -> str:
        """Cache key of the scorer result for this (recording, target text) pair."""
        return hashlib.sha1(f"{self.file}\x00{self.text}".encode("utf-8")).hexdigest()[:16]

    def accept_mean(self) -> float | None:
        v = [a for a in self.accept if a is not None]
        return float(np.mean(v)) if v else None

    def intel_pair(self) -> tuple[float, float] | None:
        a, b = self.intel
        return (a, b) if a is not None and b is not None else None


def norm_id(s: str) -> str:
    return (s or "").strip().casefold()


def scorable_tokens(text: str) -> list[str]:
    from liplab_scorer import jamo

    return [t for t in jamo.text_to_tokens(text) if jamo.is_scorable(t)]


def _bool(v: str, where: str, problems: list[str]) -> bool:
    s = (v or "").strip().lower()
    if s in TRUE:
        return True
    if s in FALSE:
        return False
    problems.append(f"{where}: expected true/false, got {v!r}")
    return False


def _num(v: str | None, where: str, problems: list[str], lo: float, hi: float) -> float | None:
    s = (v or "").strip()
    if not s:
        return None
    try:
        x = float(s)
    except ValueError:
        problems.append(f"{where}: not a number {v!r}")
        return None
    if not lo <= x <= hi:
        problems.append(f"{where}: {x} outside {lo}–{hi}")
        return None
    return x


def _sounds(v: str | None, n_expected: int, where: str, problems: list[str]) -> list[int | None] | None:
    s = (v or "").strip()
    if not s:
        return None
    out: list[int | None] = []
    for tok in s.split():
        if tok == "-":
            out.append(None)
        elif tok in ("0", "1", "2"):
            out.append(int(tok))
        else:
            problems.append(f"{where}: sound label {tok!r} is not 0/1/2/-")
            return None
    if len(out) != n_expected:
        problems.append(f"{where}: {len(out)} sound labels for {n_expected} scorable jamo "
                        f"(see `python -m gate.manifest tokens`)")
        return None
    return out


def read_manifest(path: str | Path) -> list[Row]:
    text = Path(path).read_text(encoding="utf-8-sig")
    reader = csv.DictReader(io.StringIO(text))
    cols = [c.strip() for c in (reader.fieldnames or [])]
    problems: list[str] = [f"missing column {c!r}" for c in REQUIRED if c not in cols]
    unknown = [c for c in cols if c not in REQUIRED + OPTIONAL]
    if unknown:
        problems.append(f"unknown column(s) {unknown} (typo?)")
    if problems:
        raise ManifestError(problems)
    rows: list[Row] = []
    for n, raw in enumerate(reader, start=2):
        r = {k.strip(): (v or "").strip() for k, v in raw.items() if k}
        where = f"line {n}"
        group = r["group"].lower()
        if group not in GROUPS:
            problems.append(f"{where}: group {r['group']!r} not in {GROUPS}")
        onset = r["onset"].lower()
        if group in ("ci", "ha") and onset not in ("pre", "post"):
            problems.append(f"{where}: onset must be pre/post for group {group}")
        if group == "general" and onset:
            problems.append(f"{where}: onset is only for ci/ha")
        cond = r["condition"].lower()
        if cond not in prereg.PLAN_CONDITIONS:
            problems.append(f"{where}: condition {r['condition']!r} not in {prereg.PLAN_CONDITIONS}")
        task = (r.get("task") or "sentence").lower()
        if task not in TASKS:
            problems.append(f"{where}: task {task!r} not in {TASKS}")
        source = (r.get("source") or "human").lower()
        if source not in ("human", "tts", "synthetic"):
            problems.append(f"{where}: source {source!r} not human/tts/synthetic")
        for c in ("file", "speaker_id", "device", "target_text"):
            if not r[c]:
                problems.append(f"{where}: empty {c}")
        row = Row(file=r["file"].replace("\\", "/"), speaker=norm_id(r["speaker_id"]), group=group, onset=onset,
                  device=r["device"].lower(), condition=cond, text=r["target_text"],
                  matches=_bool(r["read_text_matches"], where, problems), task=task, source=source, line=n)
        row.intel = (_num(r.get("slp1_intel"), where, problems, 0, 100), _num(r.get("slp2_intel"), where, problems, 0, 100))
        row.accept = (_num(r.get("slp1_accept"), where, problems, 0, 1), _num(r.get("slp2_accept"), where, problems, 0, 1))
        for a in row.accept:
            if a is not None and a not in (0.0, 1.0):
                problems.append(f"{where}: slp accept must be 0 or 1")
        if (r.get("sounds_r1") or r.get("sounds_r2")) and task == "sentence":
            n_tok = len(scorable_tokens(row.text))
            row.sounds = (_sounds(r.get("sounds_r1"), n_tok, where + " sounds_r1", problems),
                          _sounds(r.get("sounds_r2"), n_tok, where + " sounds_r2", problems))
        if task == "pair":
            heard = (r.get("pair_heard") or "").lower()
            if not r.get("pair_target") or not r.get("pair_foil"):
                problems.append(f"{where}: task=pair needs pair_target and pair_foil")
            if heard and heard not in ("target", "foil", "other"):
                problems.append(f"{where}: pair_heard must be target/foil/other")
            row.pair = (r.get("pair_target", ""), r.get("pair_foil", ""), heard)
        if task == "vot":
            row.vot_ref = _num(r.get("vot_ref_ms"), where, problems, -200, 400)
        rows.append(row)
    # one speaker = one group/onset; one file = one speaker
    seen: dict[str, tuple[str, str]] = {}
    owner: dict[str, str] = {}
    for row in rows:
        g = seen.setdefault(row.speaker, (row.group, row.onset))
        if g != (row.group, row.onset):
            problems.append(f"line {row.line}: speaker {row.speaker} has group/onset {g} elsewhere")
        o = owner.setdefault(row.file, row.speaker)
        if o != row.speaker:
            problems.append(f"line {row.line}: file {row.file} also belongs to speaker {o}")
    if problems:
        raise ManifestError(problems)
    return rows


def check_audio(rows: list[Row], audio_root: Path) -> None:
    """Every file exists and is 16 kHz mono 16-bit PCM (headers only). Stops before scoring instead of letting the
    scorer turn a format problem into 'bad_audio' abstains."""
    problems = []
    for f in sorted({r.file for r in rows}):
        p = audio_root / f
        if not p.is_file():
            problems.append(f"{f}: not found under {audio_root}")
            continue
        try:
            with wave.open(str(p), "rb") as w:
                fmt = (w.getframerate(), w.getnchannels(), w.getsampwidth())
        except (wave.Error, EOFError) as exc:
            problems.append(f"{f}: not a PCM WAV ({exc})")
            continue
        if fmt != (16000, 1, 2):
            problems.append(f"{f}: {fmt[0]} Hz, {fmt[1]} ch, {8 * fmt[2]} bit — need 16000 Hz mono 16-bit")
    if problems:
        raise ManifestError(problems)


def expand_mismatch(rows: list[Row], k: int = prereg.MISMATCH_PER_RECORDING, seed: int = prereg.SEED) -> list[Row]:
    """Add k 'different sentence' pairs per correctly read sentence recording (target texts drawn from the manifest's
    other sentences, seeded). Deterministic for a given manifest."""
    if k <= 0:
        return list(rows)
    rng = np.random.default_rng(seed)
    pool = sorted({r.text for r in rows if r.task == "sentence"})
    out = list(rows)
    for r in rows:
        if r.task != "sentence" or not r.matches or r.synthetic_pair:
            continue
        others = [t for t in pool if t != r.text]
        if not others:
            continue
        for t in rng.choice(others, size=min(k, len(others)), replace=False):
            out.append(Row(file=r.file, speaker=r.speaker, group=r.group, onset=r.onset, device=r.device,
                           condition=r.condition, text=str(t), matches=False, task="sentence", source=r.source,
                           synthetic_pair=True, line=r.line))
    return out


def sha256_file(path: str | Path) -> str:
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def main(argv: list[str] | None = None) -> None:
    """python -m gate.manifest tokens "문장"     → the scorable jamo order for sounds_r1/sounds_r2
       python -m gate.manifest check m.csv [--audio-root D:\\gate\\audio]"""
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) >= 2 and args[0] == "tokens":
        toks = scorable_tokens(" ".join(args[1:]))
        sys.stdout.reconfigure(encoding="utf-8")
        print(f"{len(toks)} scorable jamo:")
        print(" ".join(f"{i + 1}:{t}" for i, t in enumerate(toks)))
        return
    if len(args) >= 2 and args[0] == "check":
        rows = read_manifest(args[1])
        if "--audio-root" in args:
            check_audio(rows, Path(args[args.index("--audio-root") + 1]))
        spk = {r.speaker: r.gate_group for r in rows}
        print(f"ok: {len(rows)} rows, {len(spk)} speakers "
              f"(general {sum(g == 'general' for g in spk.values())}, hi {sum(g == 'hi' for g in spk.values())})")
        return
    print(main.__doc__)


if __name__ == "__main__":
    main()
