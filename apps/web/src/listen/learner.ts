import { listeningOnly, phonemeMastery, targetPhoneme, trackOf, type SessionLog, type TrialLog } from '../state/practice';
import { pausedAtOf, unsureOf } from '../session/unsure';

/**
 * Learner model: how likely this learner is to get an item right on the first try, read from the device-only practice
 * log (docs/03-ml/learner-model.md). Decks use it to keep first tries in a target band (desirable difficulty) and to
 * avoid runs of hard cards. It never touches mastery ('familiar' stays the engine's fixed rule, mirrored by the API).
 *
 * Model: an additive logistic model with guessing,
 *   P(right) = c + (1 − c) · σ(Σ effects + offset),   c = 1 / options,
 * where the effects are a hierarchy of keys an answer depends on: the learner overall ('g'), the contrast family
 * ('f:s-j-ch', 'f:l4:w1'), the sound tested ('p:s'), the item ('i:차|사자차', 'i:w1-05') and the talker ('v:f1').
 * Each effect is a Gaussian (mean, variance). Answers update the effects online, in log order, with one Laplace
 * (Newton) step per answer: the error is shared out in proportion to each effect's variance, so a new item borrows
 * from its family and the learner until it has its own evidence (shrinkage). Variance grows with the days since an
 * effect last moved (drift), so after a break the model re-learns faster. Predictions are corrected for the
 * remaining uncertainty (probit approximation), which keeps them calibrated on a short log.
 *
 * Pure and deterministic: the same log gives the same numbers (no clock, no randomness; `draw` takes a seeded rng).
 */

// ── The model ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** One level of the hierarchy: prior spread (logits), variance added per day without evidence, prior mean. */
export type Level = { sd: number; drift: number; mean?: number };

export const LEVELS: Readonly<Record<string, Level>> = {
  g: { sd: 1.0, drift: 0.002, mean: 0.8 }, // the learner overall; 0.8 ≈ an item at the start point is in the band
  f: { sd: 0.7, drift: 0.01 }, // a contrast family: a ladder step, or a unit step
  p: { sd: 0.5, drift: 0.01 }, // the sound a contrast tests
  i: { sd: 0.4, drift: 0.004 }, // one item
  v: { sd: 0.25, drift: 0 }, // a talker
};

/** One answer as the model reads it. */
export type Obs = {
  at: number;
  /** the effects this answer depends on, e.g. ['g', 'f:s-j-ch', 'p:ch', 'i:차|사자차', 'v:f1'] */
  keys: readonly string[];
  correct: boolean;
  /** chance of a right answer by guessing (1 / options) */
  guess: number;
  /** the known part of the logit: noise level, help before the answer, a prior from outside (audibility) */
  offset?: number;
  /** evidence weight: 1 for a sound-only first try, less for a retest or a hinted answer */
  weight?: number;
};

/** An effect's mean and variance, when it last moved, and its level (kept here so a hot loop doesn't parse keys). */
type Effect = { m: number; v: number; t: number; lv: Level };
export type Learner = {
  effects: Map<string, Effect>;
  levels: Readonly<Record<string, Level>>;
  /** prior mean for a key, when it depends on the key (a family's place on the ladder) */
  mean: (key: string) => number | undefined;
  /** answers read */
  n: number;
  /** time of the last answer read (predictions default to it, so they don't depend on the clock) */
  last: number;
};

const DAY = 86_400_000;
const PI8 = Math.PI / 8;
const sigmoid = (x: number) => (x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x)));
const levelOf = (l: Learner, key: string): Level => {
  const i = key.indexOf(':');
  return l.levels[i < 0 ? key : key.slice(0, i)] ?? LEVELS.i!;
};

export function newLearner(o: { levels?: Readonly<Record<string, Level>>; mean?: (key: string) => number | undefined } = {}): Learner {
  return { effects: new Map(), levels: o.levels ?? LEVELS, mean: o.mean ?? (() => undefined), n: 0, last: 0 };
}

/** The effect as it stands at `at`: its prior when unseen, its variance grown by the days since it last moved. */
function look(l: Learner, key: string, at: number): Effect {
  const lv = levelOf(l, key);
  const cap = lv.sd * lv.sd;
  const e = l.effects.get(key);
  if (!e) return { m: l.mean(key) ?? lv.mean ?? 0, v: cap, t: at, lv };
  const days = Math.max(0, at - e.t) / DAY;
  return { m: e.m, v: Math.min(cap, e.v + lv.drift * days), t: at, lv };
}

/** P(right) from a mean logit and its variance, with guessing. */
const pOf = (z: number, V: number, guess: number) => guess + (1 - guess) * sigmoid(z / Math.sqrt(1 + PI8 * V));

/** Read one answer. Returns the prediction made just before it (for calibration checks). */
export function observe(l: Learner, o: Obs): number {
  const es: Effect[] = [];
  let z = o.offset ?? 0;
  let V = 0;
  for (const key of o.keys) {
    let e = l.effects.get(key);
    if (e) {
      if (o.at > e.t && e.lv.drift > 0) e.v = Math.min(e.lv.sd * e.lv.sd, e.v + (e.lv.drift * (o.at - e.t)) / DAY);
    } else {
      e = look(l, key, o.at);
      l.effects.set(key, e);
    }
    e.t = o.at;
    es.push(e);
    z += e.m;
    V += e.v;
  }
  const c = Math.min(0.95, Math.max(0, o.guess));
  const before = pOf(z, V, c);
  const s = sigmoid(z);
  const p = Math.min(1 - 1e-6, Math.max(1e-6, c + (1 - c) * s));
  const dp = (1 - c) * s * (1 - s);
  const w = o.weight ?? 1;
  const g = (w * ((o.correct ? 1 : 0) - p) * dp) / (p * (1 - p)); // score of the logit
  const info = (w * dp * dp) / (p * (1 - p)); // Fisher information of the logit
  const k = 1 / (1 + info * V);
  for (const e of es) {
    e.m += e.v * g * k;
    e.v = Math.max(1e-4, e.v - e.v * e.v * info * k);
  }
  l.n += 1;
  l.last = Math.max(l.last, o.at);
  return before;
}

/** P(right on a first try) for an answer that depends on `keys`. */
export function predict(l: Learner, keys: readonly string[], guess: number, offset = 0, at = l.last): number {
  let z = offset;
  let V = 0;
  for (const k of keys) {
    const e = look(l, k, at);
    z += e.m;
    V += e.v;
  }
  return pOf(z, V, Math.min(0.95, Math.max(0, guess)));
}

/** Read a whole log (already in time order). */
export function fit(obs: readonly Obs[], o: Parameters<typeof newLearner>[0] = {}): Learner {
  const l = newLearner(o);
  for (const x of obs) observe(l, x);
  return l;
}

// ── What the log says, as answers ─────────────────────────────────────────────────────────────────────────────────
/**
 * A per-item prior from outside the log, as a logit offset added to every prediction and answer of the item:
 * negative = harder for this learner (e.g. a sound that is hard to hear on their audiogram), 0 = no opinion.
 * The audibility model (hearing/audibility.ts, not built yet) plugs in here.
 */
export type ItemPrior = (answer: string, options: readonly string[]) => number;
export type UnitPrior = (itemId: string) => number;

/** Logit per dB of speech-to-noise ratio away from the quiet-ish start (+15 dB core, +10 dB units). */
export const SNR_SLOPE = 0.08;
/** Logit help from hearing the comparison before a retest, or a hint before answering. */
export const RETEST_HELP = 0.4;
export const HINT_HELP = 0.6;
/** Weight of a retest or hinted answer (the engine's 0.5 for a sound-only retest, 05-architecture §5.1). */
export const HELPED_WEIGHT = 0.5;
/**
 * '모르겠어요'(session/unsure)의 무게: 맞히지 못한 답으로 읽되 오답의 절반. 듣고도 구별하지 못했으니 지금은 어려운
 * 문항이라는 뜻이지만, 찍지 않았으니 오답만큼 강한 증거는 아니다.
 */
export const UNSURE_WEIGHT = 0.5;
/**
 * 연습 중 '잠깐 쉬어 갈까요?'(session/pause)를 보고도 이어 한 뒤의 오답·모르겠어요의 무게(곱): 지친 탓일 수 있어 절반만
 * 믿는다(학습과학 3차 채점 8번). 맞힌 답은 그대로 센다.
 */
export const TIRED_WEIGHT = 0.5;

const helped = (t: Pick<TrialLog, 'retest' | 'hinted'>) => (t.retest ? RETEST_HELP : 0) + (t.hinted ? HINT_HELP : 0);
const weightOf = (t: Pick<TrialLog, 'retest' | 'hinted'>) => (t.retest || t.hinted ? HELPED_WEIGHT : 1);
/** Stable sort by a number, skipped when the list is already in order (the usual case: the log is appended to). */
function ordered<T>(xs: readonly T[], at: (x: T) => number): readonly T[] {
  let sorted = true;
  for (let i = 1; i < xs.length && sorted; i++) sorted = at(xs[i - 1]!) <= at(xs[i]!);
  return sorted ? xs : xs.map((x, i) => [x, i] as const).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map((x) => x[0]);
}
const byAt = (ts: readonly TrialLog[]) => ordered(ts, (t) => t.at);

/**
 * The model reads at most this many recent answers (about 250 ten-minute sessions): older evidence has long since been
 * outweighed, and the cap keeps a deck under 5 ms on a years-long log.
 */
export const MAX_ANSWERS = 6000;
/** Sessions in start order, from the oldest one still inside the last MAX_ANSWERS answers. */
function recent<T extends Pick<SessionLog, 'startedAt' | 'trials'>>(xs: readonly T[]): readonly T[] {
  const all = ordered(xs, (s) => s.startedAt);
  let i = all.length;
  let n = 0;
  while (i > 0 && (n === 0 || n + all[i - 1]!.trials.length <= MAX_ANSWERS)) n += all[--i]!.trials.length;
  return i === 0 ? all : all.slice(i);
}

/** A ladder as the model needs it (session/plan LADDER). */
export type Ladder = readonly { id: string; sets: readonly (readonly string[])[] }[];
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** The ladder step an option set belongs to: the step that has exactly this set, else one whose set contains it. */
export function familyIn(ladder: Ladder, options: readonly string[]): string {
  for (const s of ladder) if (s.sets.some((set) => sameSet(set, options))) return s.id;
  for (const s of ladder) if (s.sets.some((set) => options.every((o) => set.includes(o)))) return s.id;
  return 'other';
}

/** Core items: one played syllable among an option set. */
export const coreItemKey = (answer: string, options: readonly string[]) => `${answer}|${[...options].sort().join('')}`;
export function coreKeys(answer: string, options: readonly string[], family: string, voice?: string): string[] {
  const keys = ['g', `f:${family}`, `p:${targetPhoneme(answer, [...options]) ?? `${family}.${answer.length}`}`, `i:${coreItemKey(answer, options)}`];
  if (voice && voice !== 'synth') keys.push(`v:${voice}`);
  return keys;
}

/** Prior means of the ladder families: easier steps (lower on the ladder, 02-learning-design §4.1) start higher. */
export const ladderMean = (ladder: Ladder) => {
  const at = new Map(ladder.map((s, i) => [`f:${s.id}`, 0.25 * ((ladder.length - 1) / 2 - i)]));
  return (key: string) => at.get(key);
};

/** The listening log as answers for the model (lipreading and unit sessions are left out, as in mastery). */
export function coreObs(sessions: SessionLog[], ladder: Ladder, prior?: ItemPrior): Obs[] {
  const out: Obs[] = [];
  // an item comes back many times: its keys, guess and prior are worked out once (looked up without building strings)
  type Seen = { options: readonly string[]; voice: string; keys: string[]; guess: number; prior: number };
  const seen = new Map<string, Seen[]>();
  for (const s of recent(listeningOnly(sessions))) {
    const paused = pausedAtOf(s);
    const unsure = unsureOf(s).map((u): TrialLog & { unsure: true } => ({
      at: u.at, contrast: u.contrast, options: u.options, answer: u.answer, picked: '', correct: false, retest: false, hinted: false, ms: 0, voice: u.voice,
      ...(u.snr !== undefined ? { snr: u.snr } : {}), unsure: true,
    }));
    for (const t of byAt(unsure.length ? [...s.trials, ...unsure] : s.trials) as readonly (TrialLog & { unsure?: true })[]) {
      if (t.options.length < 2) continue;
      let list = seen.get(t.answer);
      if (!list) seen.set(t.answer, (list = []));
      let it = list.find((x) => x.voice === t.voice && sameSet(x.options, t.options));
      if (!it) {
        it = { options: t.options, voice: t.voice, keys: coreKeys(t.answer, t.options, familyIn(ladder, t.options), t.voice), guess: 1 / t.options.length, prior: prior?.(t.answer, t.options) ?? 0 };
        list.push(it);
      }
      const offset = (t.snr === undefined ? 0 : SNR_SLOPE * (t.snr - 15)) + helped(t) + it.prior;
      const tired = paused !== null && t.at >= paused && !t.correct ? TIRED_WEIGHT : 1;
      out.push({ at: t.at, keys: it.keys, correct: t.correct, guess: it.guess, offset, weight: (t.unsure ? UNSURE_WEIGHT : weightOf(t)) * tired });
    }
  }
  return out;
}

export const fitCore = (sessions: SessionLog[], ladder: Ladder, prior?: ItemPrior) => fit(coreObs(sessions, ladder, prior), { mean: ladderMean(ladder) });

/** Unit items (L0–L7): a trial is one decision of an item ('w1-05', or 's12.2' for a sentence's second keyword). */
export const unitKeys = (family: string, itemId: string, voice?: string) => {
  const keys = ['g', `f:${family}`, `i:${itemId}`];
  if (voice && voice !== 'synth') keys.push(`v:${voice}`);
  return keys;
};

/** The unit sessions (track 'unit', tags like 'l4:w1') as answers for the model. */
export function unitObs(sessions: SessionLog[], prior?: UnitPrior): Obs[] {
  const out: Obs[] = [];
  const seen = new Map<string, { keys: string[]; prior: number }>();
  for (const s of recent(sessions.filter((x) => trackOf(x) === 'unit'))) {
    for (const t of byAt(s.trials)) {
      if (t.options.length < 2) continue;
      const id = `${s.unit}|${t.contrast}|${t.voice}`;
      let it = seen.get(id);
      if (!it) {
        const item = t.contrast.split('.')[0]!;
        it = { keys: unitKeys(s.unit, item, t.voice), prior: prior?.(item) ?? 0 };
        seen.set(id, it);
      }
      const offset = (t.snr === undefined ? 0 : SNR_SLOPE * (t.snr - 10)) + helped(t) + it.prior;
      out.push({ at: t.at, keys: it.keys, correct: t.correct, guess: 1 / t.options.length, offset, weight: weightOf(t) });
    }
  }
  return out;
}

export const fitUnits = (sessions: SessionLog[], prior?: UnitPrior) => fit(unitObs(sessions, prior));

// ── Choosing ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Where first tries should land (desirable difficulty: hard enough to learn from, easy enough to keep going). */
export const BAND = { lo: 0.7, hi: 0.85, target: 0.78 } as const;
/** A card under this is 'hard'; no more than MAX_HARD_RUN of them in a row. */
export const HARD_P = 0.6;
export const MAX_HARD_RUN = 2;

/**
 * Which decks use the model by default. The simulation (docs/03-ml/learner-model.md) decides each one: both passed
 * every pre-registered v2 gate on the confirmation seed (§9.3, §10). v1 had failed (§6), and the switch stays per deck.
 */
export const LEARNER_DEFAULT = { core: true, units: true } as const;

/** 0 at the target, lower further away; outside the band counts double. */
export function bandFit(p: number, target: number = BAND.target): number {
  const out = p < BAND.lo ? BAND.lo - p : p > BAND.hi ? p - BAND.hi : 0;
  return -Math.abs(p - target) - out;
}

/** `n` of `xs` without replacement, each draw weighted by exp(score / temp). Seeded `r` → the same draw every time. */
export function draw<T>(xs: readonly T[], score: (x: T) => number, n: number, r: () => number, temp = 0.08): T[] {
  const left = xs.map((x) => ({ x, s: score(x) }));
  const out: T[] = [];
  while (out.length < n && left.length) {
    const top = Math.max(...left.map((c) => c.s));
    const w = left.map((c) => Math.exp((c.s - top) / temp));
    let u = r() * w.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < w.length - 1 && u >= w[i]!) u -= w[i++]!;
    out.push(left.splice(i, 1)[0]!.x);
  }
  return out;
}

/**
 * Reorder so no more than `maxRun` hard cards come in a row and the deck opens with one that isn't hard. Otherwise the
 * order is kept (a seeded shuffle stays what it was). When there aren't enough easier cards, hard ones go last.
 */
export function easeRuns<T>(xs: readonly T[], p: (x: T) => number, maxRun = MAX_HARD_RUN, hard = HARD_P): T[] {
  const left = [...xs];
  const out: T[] = [];
  let run = 0;
  while (left.length) {
    const needEasy = run >= maxRun || out.length === 0;
    const i = needEasy ? left.findIndex((x) => p(x) >= hard) : 0;
    const x = left.splice(Math.max(0, i), 1)[0]!;
    run = p(x) < hard ? run + 1 : 0;
    out.push(x);
  }
  return out;
}

/**
 * After a first-try miss at `index`: when the next card was chosen by the model, the easiest model-chosen card of the
 * `window` after it takes its place (if clearly easier), so one miss is not followed by another hard card. Retests,
 * cards without a P (warm-up, review, close) and cards `same` as the missed one stay where they are. Deterministic.
 */
export function easeAfterMiss<T extends { p?: number; retest?: boolean }>(deck: T[], index: number, same: (x: T) => boolean = () => false, window = 3): T[] {
  const next = index + 1;
  const first = deck[next];
  if (!first || first.retest || first.p === undefined) return deck;
  let best = next;
  for (let j = next + 1; j < Math.min(deck.length, next + 1 + window); j++) {
    const x = deck[j]!;
    if (!x.retest && x.p !== undefined && !same(x) && x.p > deck[best]!.p! + 0.05) best = j;
  }
  if (best === next) return deck;
  const out = [...deck];
  [out[next], out[best]] = [out[best]!, out[next]!];
  return out;
}

// ── Core sessions (session/deck) ────────────────────────────────────────────────────────────────────────────────────
/**
 * One core card: its option set, the syllable played and the model's P (absent in the 'focus only' ablation).
 * `check`: an upkeep card for a sound that is already familiar; `voices` then lists the talkers that sound was heard
 * in least, so the deck can play it in one the learner has heard it in less (session/deck).
 */
export type CorePick = { set: string[]; answer: string; p?: number; check?: true; voices?: string[] };

/**
 * The core chooser's settings (tuned on the simulator's exploration seeds only, never on a confirmation seed).
 * `open`: lift for sounds not familiar yet; `repeat`: drop per earlier use in this deck; `keep`: upkeep cards per
 * familiar sound per session; `held`: lift for an upkeep card's least-heard items; `cover`: the same lift for the
 * other cards; `useP: false` drops the model and keeps the rest (the simulator's 'focus only' ablation, never used by
 * the app).
 */
export type CoreTune = { target: number; open: number; repeat: number; keep: number; held: number; cover: number; useP: boolean };
export const CORE_TUNE: CoreTune = { target: BAND.target, open: 0.15, repeat: 0.06, keep: 2, held: 0.1, cover: 0.1, useP: true };

/** Least-heard voices first (ties in PRACTICE order), from per-voice counts. */
const TALKERS = ['f1', 'm1', 'f2', 'm2'] as const;

/**
 * First tries per core item and per sound × talker, over the answers the model reads (the same recent window).
 * Only the answers in `answers` (today's step) are counted; an item's key and sound are worked out once.
 */
function coreTally(sessions: SessionLog[], answers: ReadonlySet<string>) {
  const item = new Map<string, number>();
  const talker = new Map<string, number>();
  const seen = new Map<string, { options: readonly string[]; key: string; id: string | null }[]>();
  for (const s of recent(listeningOnly(sessions))) {
    for (const t of s.trials) {
      if (t.retest || t.options.length < 2 || !answers.has(t.answer)) continue;
      let list = seen.get(t.answer);
      if (!list) seen.set(t.answer, (list = []));
      let it = list.find((x) => sameSet(x.options, t.options));
      if (!it) list.push((it = { options: t.options, key: coreItemKey(t.answer, t.options), id: targetPhoneme(t.answer, [...t.options]) }));
      item.set(it.key, (item.get(it.key) ?? 0) + 1);
      if (it.id) talker.set(`${it.id}|${t.voice}`, (talker.get(`${it.id}|${t.voice}`) ?? 0) + 1);
    }
  }
  return { item, talker };
}

/**
 * Chooses the core items of one session: each pick lands near the band, spreads over the step's items, prefers sounds
 * that are not familiar yet (the step moves on only when all are), never repeats the last answer when it can, and
 * never makes a third hard card in a row. Warm-up, review and close are left to the plan.
 *
 * Upkeep (v2, docs/03-ml/learner-model.md §9): leaning to the sounds not familiar yet would leave the familiar ones
 * unheard, and an unheard sound keeps its 'familiar' however lucky the run that earned it. So `keep` of the `slots`
 * core picks per familiar sound (at most half of them, spread evenly) check it again, on the items and talkers of that
 * sound the learner has heard least. A lucky 'familiar' then meets the engine's own hold rule like it would in a mixed
 * deck: one session below the rule marks it shaky, two drop it. Mastery itself is untouched.
 */
export function coreChooser(o: {
  sets: string[][];
  ladder: Ladder;
  history: SessionLog[];
  /** the step's sounds already familiar (session/plan `familiar`); worked out from the history when absent */
  familiar?: readonly string[];
  /** how many core picks the deck will ask for (session/deck); 0 or absent = no upkeep schedule */
  slots?: number;
  snr?: number;
  prior?: ItemPrior;
  tune?: Partial<CoreTune>;
}) {
  const tune = { ...CORE_TUNE, ...o.tune };
  const l = fitCore(o.history, o.ladder, o.prior);
  const familiar = new Set(o.familiar ?? Object.entries(phonemeMastery(o.history)).filter(([, m]) => m.state === 'familiar').map(([id]) => id));
  const offset = o.snr === undefined ? 0 : SNR_SLOPE * (o.snr - 15);
  const tally = coreTally(o.history, new Set(o.sets.flat()));
  const cands = o.sets.flatMap((set) => {
    const family = familyIn(o.ladder, set);
    return set.map((answer) => {
      const id = targetPhoneme(answer, set);
      const p = predict(l, coreKeys(answer, set, family), 1 / set.length, offset + (o.prior?.(answer, set) ?? 0));
      const key = coreItemKey(answer, set);
      return { set, answer, p, id, open: !id || !familiar.has(id), key, heard: tally.item.get(key) ?? 0 };
    });
  });
  // upkeep: the familiar sounds of the step, each `keep` times, on evenly spaced picks
  const checked = [...new Set(cands.filter((c) => c.id && !c.open).map((c) => c.id!))].sort();
  const slots = Math.max(0, o.slots ?? 0);
  const nCheck = Math.min(Math.floor(slots / 2), tune.keep * checked.length);
  const checkAt = new Set(Array.from({ length: nCheck }, (_, k) => Math.floor(((k + 0.5) * slots) / nCheck)));
  const most = new Map<string, number>();
  for (const c of cands) if (c.id) most.set(c.id, Math.max(most.get(c.id) ?? 0, c.heard));
  const fresh = (c: (typeof cands)[number]) => (c.id ? 1 - c.heard / Math.max(1, most.get(c.id)!) : 0);
  const used = new Map<string, number>();
  let hardRun = 0;
  let calls = 0;
  let turn = 0;
  return {
    next(last: string, r: () => number): CorePick {
      const check = checkAt.has(calls++) ? checked[turn++ % checked.length]! : null;
      const base = check ? cands.filter((c) => c.id === check) : cands;
      let pool = base.filter((c) => c.answer !== last);
      if (!pool.length) pool = base;
      if (tune.useP && hardRun >= MAX_HARD_RUN && pool.some((c) => c.p >= HARD_P)) pool = pool.filter((c) => c.p >= HARD_P);
      const score = (x: (typeof cands)[number]) =>
        (tune.useP ? bandFit(x.p, tune.target) : 0) + (check ? tune.held * fresh(x) : (x.open ? tune.open : 0) + tune.cover * fresh(x)) - tune.repeat * (used.get(x.key) ?? 0);
      const c = draw(pool, score, 1, r)[0]!;
      used.set(c.key, (used.get(c.key) ?? 0) + 1);
      hardRun = c.p < HARD_P ? hardRun + 1 : 0;
      const voices = check ? [...TALKERS].sort((a, b) => (tally.talker.get(`${check}|${a}`) ?? 0) - (tally.talker.get(`${check}|${b}`) ?? 0)) : undefined;
      return { set: [...c.set], answer: c.answer, ...(tune.useP ? { p: c.p } : {}), ...(check ? { check: true as const, voices } : {}) };
    },
  };
}
