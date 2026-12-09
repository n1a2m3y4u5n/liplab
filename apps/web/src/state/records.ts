import { MIN_N, MIN_TALKERS, THRESHOLD } from '@liplab/engine';
import { PHONEMES } from '../data/phonemes';
import { addDays, daysBetween, mondayOf, startOfDay } from '../lib/dates';
import { LADDER, masteryIn, snrTrack, stepMastery, type Plan, type Step } from '../session/plan';
import {
  contrastPoint, listeningOnly, phonemeMastery, summarize, targetPhoneme, trackOf,
  type Effort, type SessionLog, type Summary, type Track, type TrialLog, type Voice,
} from './practice';
import type { CheckIn } from './reallife';

/**
 * Records: pure derivations from the on-device practice log (state/practice). Every number the records and
 * practice areas show comes from here or straight from the log, so a learner who hasn't practised sees empty
 * states, never sample data. Nothing is stored: each screen derives what it needs from `SessionLog[]` + `now`.
 *
 * Two tracks share the log (state/practice `trackOf`): the calendar, minutes, totals and session rows count all
 * practice (lipreading is practice too); everything about hearing a sound — per-sound accuracy, talkers,
 * confusions, noise, the ladder — reads the listening track only, because seeing a sound is not hearing it.
 */

/** Three short days a week is enough (02-learning-design §5). Same goal as Home's week strip. */
export const WEEKLY_GOAL = 3;
/** When a sound counts as familiar: the engine's rule (@liplab/engine `isMastered`), shown in words on screen. */
export const MASTERY_RULE = { threshold: THRESHOLD / 100, minItems: MIN_N, minTalkers: MIN_TALKERS } as const;

export const VOICES: Voice[] = ['f1', 'm1', 'f2', 'm2', 'm3'];
export const VOICE_LABEL: Record<Voice, string> = { f1: '여성 1', m1: '남성 1', f2: '여성 2', m2: '남성 2', m3: '남성 3' };
export const VOICE_SHORT: Record<Voice, string> = { f1: '여1', m1: '남1', f2: '여2', m2: '남2', m3: '남3' };

const first = (s: SessionLog) => s.trials.filter((t) => !t.retest);
const byStart = (a: SessionLog, b: SessionLog) => a.startedAt - b.startedAt;
/** Home's rule (state/practice `thisWeek`): any finished session makes a practice day, rounded up to 1 minute. */
const minutesOf = (logs: SessionLog[]) =>
  logs.length ? Math.max(1, Math.round(logs.reduce((a, s) => a + Math.max(0, s.endedAt - s.startedAt), 0) / 60_000)) : 0;

// ── Calendar ──────────────────────────────────────────────────────────────────────────────
/** done = practised · rest = a day off since starting · before = before the first session · future = still ahead */
export type DayState = 'done' | 'rest' | 'before' | 'future';
/** `min` is null for days that can't hold practice yet (before the first session, or still ahead). */
export type Day = { idx: number; date: Date; min: number | null; state: DayState };
export type Week = { w: number; start: Date; days: Day[]; minutes: number; practiced: number };
export type Calendar = {
  /** Monday of the first week shown; every `idx` counts days from here */
  start: Date;
  todayIdx: number;
  days: Day[];
  weeks: Week[];
  /** day of the first session ever (may be before `start`), null before any practice */
  first: Date | null;
};

/**
 * Monday-start weeks from the week of the first session to this week, at most `maxWeeks` (the latest ones).
 * Before any practice it is just this week. Minutes per day follow Home's rule exactly.
 */
export function calendar(sessions: SessionLog[], now: number, maxWeeks = 8): Calendar {
  const today = startOfDay(now);
  const thisMon = mondayOf(now);
  const past = sessions.filter((s) => s.startedAt <= now);
  const firstAt = past.length ? Math.min(...past.map((s) => s.startedAt)) : null;
  const firstDay = firstAt === null ? null : startOfDay(firstAt);
  const span = firstDay ? Math.floor(daysBetween(mondayOf(firstDay), thisMon) / 7) + 1 : 1;
  const n = Math.max(1, Math.min(maxWeeks, span));
  const start = addDays(thisMon, -(n - 1) * 7);
  const todayIdx = daysBetween(start, today);
  const byDay = new Map<number, SessionLog[]>();
  for (const s of past) {
    const i = daysBetween(start, s.startedAt);
    if (i < 0 || i > todayIdx) continue;
    byDay.set(i, [...(byDay.get(i) ?? []), s]);
  }
  const days: Day[] = Array.from({ length: n * 7 }, (_, idx) => {
    const date = addDays(start, idx);
    if (idx > todayIdx) return { idx, date, min: null, state: 'future' };
    if (!firstDay || date < firstDay) return { idx, date, min: null, state: 'before' };
    const min = minutesOf(byDay.get(idx) ?? []);
    return { idx, date, min, state: min ? 'done' : 'rest' };
  });
  const weeks: Week[] = Array.from({ length: n }, (_, w) => {
    const ds = days.slice(w * 7, w * 7 + 7);
    return { w, start: ds[0]!.date, days: ds, minutes: ds.reduce((a, d) => a + (d.min ?? 0), 0), practiced: ds.filter((d) => (d.min ?? 0) > 0).length };
  });
  return { start, todayIdx, days, weeks, first: firstDay };
}

/** Day index of a moment inside the calendar, or null when it falls outside the weeks shown. */
export function dayIndex(cal: Calendar, t: number | Date): number | null {
  const i = daysBetween(cal.start, t);
  return i >= 0 && i < cal.days.length ? i : null;
}

// ── Per-session rows ──────────────────────────────────────────────────────────────────────
export type SessionRow = {
  id: string;
  /** listening or lipreading (`trackOf`): lists label lipreading as 입모양 */
  track: Track;
  unit: string;
  title: string;
  focus: string;
  startedAt: number;
  endedAt: number;
  date: Date;
  /** day index in the calendar, null when the session is older than the weeks shown */
  idx: number | null;
  minutes: number;
  items: number;
  firstCorrect: number;
  retests: number;
  retestOk: number;
  effort: Effort | null;
  /** first-try items played in noise */
  noisy: number;
  /** speech-to-noise ratio of the first and last noisy item, and the hardest one reached (dB) */
  snr: { from: number; to: number; low: number } | null;
  phonemes: string[];
  confusion: Summary['confusion'];
};

/** One row per finished session, oldest first. */
export function sessionRows(sessions: SessionLog[], cal?: Calendar | null): SessionRow[] {
  return [...sessions].sort(byStart).map((s) => {
    const sum = summarize(s);
    const noisy = first(s).filter((t) => t.snr !== undefined);
    const levels = noisy.map((t) => t.snr!);
    return {
      id: s.id, track: trackOf(s), unit: s.unit, title: s.title, focus: s.focus, startedAt: s.startedAt, endedAt: s.endedAt,
      date: startOfDay(s.startedAt),
      idx: cal ? dayIndex(cal, s.startedAt) : null,
      minutes: Math.max(1, Math.round(Math.max(0, s.endedAt - s.startedAt) / 60_000)),
      items: sum.items, firstCorrect: sum.correctFirst, retests: sum.retests, retestOk: sum.retestOk,
      effort: s.effort,
      noisy: noisy.length,
      snr: levels.length ? { from: levels[0]!, to: levels[levels.length - 1]!, low: Math.min(...levels) } : null,
      phonemes: sum.phonemes,
      confusion: sum.confusion,
    };
  });
}

/** Mean of the last `last` effort ratings (1–5), null when none were given. */
export function effortMean(rows: Pick<SessionRow, 'effort'>[], last = 5): { mean: number; n: number } | null {
  const rated = rows.filter((r) => r.effort !== null).slice(-last);
  return rated.length ? { mean: rated.reduce((a, r) => a + r.effort!, 0) / rated.length, n: rated.length } : null;
}

// ── Totals ────────────────────────────────────────────────────────────────────────────────
export type Totals = {
  sessions: number;
  /** distinct days with practice */
  days: number;
  /** sum of per-day minutes (Home's rule), so this week's part matches Home exactly */
  minutes: number;
  /** first-try items on both tracks (as in Home's recent list) */
  items: number;
  firstCorrect: number;
  retests: number;
  retestOk: number;
  /** listening sessions only */
  listenSessions: number;
  /** sounds with at least one first-try listening item */
  heard: number;
  familiar: number;
  firstAt: number | null;
  lastAt: number | null;
};

export function totals(sessions: SessionLog[]): Totals {
  const byDay = new Map<number, SessionLog[]>();
  for (const s of sessions) {
    const k = startOfDay(s.startedAt).getTime();
    byDay.set(k, [...(byDay.get(k) ?? []), s]);
  }
  const sums = sessions.map((s) => summarize(s));
  const m = phonemeMastery(sessions);
  return {
    sessions: sessions.length,
    days: byDay.size,
    minutes: [...byDay.values()].reduce((a, ss) => a + minutesOf(ss), 0),
    items: sums.reduce((a, s) => a + s.items, 0),
    firstCorrect: sums.reduce((a, s) => a + s.correctFirst, 0),
    retests: sums.reduce((a, s) => a + s.retests, 0),
    retestOk: sums.reduce((a, s) => a + s.retestOk, 0),
    listenSessions: listeningOnly(sessions).length,
    heard: Object.keys(m).length,
    familiar: Object.values(m).filter((x) => x.state === 'familiar').length,
    firstAt: sessions.length ? Math.min(...sessions.map((s) => s.startedAt)) : null,
    lastAt: sessions.length ? Math.max(...sessions.map((s) => s.endedAt)) : null,
  };
}

// ── Sounds (sound-map phonemes) ───────────────────────────────────────────────────────────
const BY_LABEL = new Map(PHONEMES.map((p) => [p.label, p.id]));
const LABEL_OF = new Map(PHONEMES.map((p) => [p.id, p.label]));
const TENSE_TO_PLAIN: Record<string, string> = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' };
/** sound-map id of a jamo; tense consonants sit at their plain partner's spot (same rule as state/practice) */
export const jamoId = (jamo: string): string | null => BY_LABEL.get(jamo) ?? BY_LABEL.get(TENSE_TO_PLAIN[jamo] ?? '') ?? null;
export const labelOf = (id: string) => LABEL_OF.get(id) ?? id;

export type TalkerStat = { voice: Voice; n: number; k: number };
export type PhonemeStat = {
  id: string;
  /** first-try items (same count the mastery rule uses) */
  n: number;
  /** first-try items answered right */
  k: number;
  /** recent-weighted first-try accuracy 0..1 (engine EWMA, bias-corrected) — what the familiar rule reads */
  est: number;
  state: 'familiar' | 'practicing';
  /** voices heard on first tries, in VOICES order */
  talkers: TalkerStat[];
  /** sound-only retests after a miss */
  retests: { n: number; k: number };
  firstAt: number;
  lastAt: number;
  /** end of the session after which the sound first counted as familiar */
  familiarAt: number | null;
};

/** Per-sound record. Sounds never heard are absent (the map draws them as 아직). State = `phonemeMastery`. */
export function phonemeStats(sessions: SessionLog[]): Record<string, PhonemeStat> {
  const sorted = listeningOnly(sessions).sort(byStart);
  const mastery = phonemeMastery(sorted);
  // replay the log session by session to find when each sound first became familiar
  const familiarAt = new Map<string, number>();
  for (let i = 0; i < sorted.length; i++) {
    const m = phonemeMastery(sorted.slice(0, i + 1));
    for (const [id, x] of Object.entries(m)) if (x.state === 'familiar' && !familiarAt.has(id)) familiarAt.set(id, sorted[i]!.endedAt);
  }
  const acc = new Map<string, { n: number; k: number; talk: Map<Voice, TalkerStat>; rn: number; rk: number; firstAt: number; lastAt: number }>();
  for (const t of sorted.flatMap((s) => s.trials)) {
    const id = targetPhoneme(t.answer, t.options);
    if (!id) continue;
    const a = acc.get(id) ?? { n: 0, k: 0, talk: new Map(), rn: 0, rk: 0, firstAt: t.at, lastAt: t.at };
    if (t.retest) {
      a.rn++;
      a.rk += t.correct ? 1 : 0;
    } else {
      a.n++;
      a.k += t.correct ? 1 : 0;
      const v = a.talk.get(t.voice) ?? { voice: t.voice, n: 0, k: 0 };
      v.n++;
      v.k += t.correct ? 1 : 0;
      a.talk.set(t.voice, v);
    }
    a.firstAt = Math.min(a.firstAt, t.at);
    a.lastAt = Math.max(a.lastAt, t.at);
    acc.set(id, a);
  }
  const out: Record<string, PhonemeStat> = {};
  for (const [id, m] of Object.entries(mastery)) {
    const a = acc.get(id);
    if (!a || m.state === 'new') continue;
    out[id] = {
      id, n: a.n, k: a.k, est: m.acc, state: m.state,
      talkers: VOICES.filter((v) => a.talk.has(v)).map((v) => a.talk.get(v)!),
      retests: { n: a.rn, k: a.rk },
      firstAt: a.firstAt, lastAt: a.lastAt,
      familiarAt: familiarAt.get(id) ?? null,
    };
  }
  return out;
}

/** First-try listening items per voice, all sounds together (in VOICES order, voices never heard left out). */
export function voiceStats(sessions: SessionLog[]): TalkerStat[] {
  const by = new Map<Voice, TalkerStat>();
  for (const s of listeningOnly(sessions)) {
    for (const t of first(s)) {
      if (t.voice === 'synth') continue; // device-made sounds have no talker (and live in unit sessions anyway)
      const v = by.get(t.voice) ?? { voice: t.voice, n: 0, k: 0 };
      v.n++;
      v.k += t.correct ? 1 : 0;
      by.set(t.voice, v);
    }
  }
  return VOICES.filter((v) => by.has(v)).map((v) => by.get(v)!);
}

export type WeekPoint = { w: number; n: number; k: number; acc: number };

/** First-try listening accuracy per sound per calendar week (weeks with no items are left out). */
export function phonemeWeekly(sessions: SessionLog[], cal: Calendar): Record<string, WeekPoint[]> {
  const cells = new Map<string, Map<number, { n: number; k: number }>>();
  for (const s of listeningOnly(sessions)) {
    for (const t of first(s)) {
      const i = dayIndex(cal, t.at);
      const id = targetPhoneme(t.answer, t.options);
      if (i === null || !id) continue;
      const w = Math.floor(i / 7);
      const row = cells.get(id) ?? new Map<number, { n: number; k: number }>();
      const c = row.get(w) ?? { n: 0, k: 0 };
      c.n++;
      c.k += t.correct ? 1 : 0;
      row.set(w, c);
      cells.set(id, row);
    }
  }
  const out: Record<string, WeekPoint[]> = {};
  for (const [id, row] of cells) out[id] = [...row].sort((a, b) => a[0] - b[0]).map(([w, c]) => ({ w, n: c.n, k: c.k, acc: c.k / c.n }));
  return out;
}

// ── Confusions ────────────────────────────────────────────────────────────────────────────
export type Confusion = {
  key: string;
  pos: '첫소리' | '모음' | '받침';
  /** the jamo played more often in these misses */
  a: string;
  b: string;
  /** a played, b picked */
  ab: number;
  /** b played, a picked */
  ba: number;
  n: number;
  /** sound-map ids of a and b (tense consonants at their plain partner) */
  ids: [string | null, string | null];
};

/**
 * First-try misses as jamo pairs at the point where the options differ (`contrastPoint` on the answer and on
 * what was picked): '사' heard as '자' is ㅅ↔ㅈ at 첫소리. Syllable-count sets (배/배추) test no jamo and are skipped.
 */
export function confusions(sessions: SessionLog[]): Confusion[] {
  const pairs = new Map<string, { pos: Confusion['pos']; x: string; y: string; xy: number; yx: number }>();
  for (const s of listeningOnly(sessions)) {
    for (const t of first(s)) {
      if (t.correct) continue;
      const pa = contrastPoint(t.answer, t.options);
      const pp = contrastPoint(t.picked, t.options);
      if (!pa || !pp || pa.pos === '음절 수' || pp.pos !== pa.pos || pa.jamo === pp.jamo) continue;
      const [x, y] = [pa.jamo, pp.jamo].sort();
      const key = `${pa.pos}:${x}/${y}`;
      const c = pairs.get(key) ?? { pos: pa.pos, x: x!, y: y!, xy: 0, yx: 0 };
      if (pa.jamo === x) c.xy++;
      else c.yx++;
      pairs.set(key, c);
    }
  }
  return [...pairs.entries()]
    .map(([key, c]) => {
      const flip = c.yx > c.xy;
      const a = flip ? c.y : c.x;
      const b = flip ? c.x : c.y;
      return { key, pos: c.pos, a, b, ab: flip ? c.yx : c.xy, ba: flip ? c.xy : c.yx, n: c.xy + c.yx, ids: [jamoId(a), jamoId(b)] as [string | null, string | null] };
    })
    .sort((p, q) => q.n - p.n || p.key.localeCompare(q.key));
}

/** The sounds one sound was mixed up with, from the pair list (partner jamo, its map id, count). */
export function confusionsWith(list: Confusion[], id: string): { jamo: string; id: string | null; n: number; pos: Confusion['pos'] }[] {
  const out: { jamo: string; id: string | null; n: number; pos: Confusion['pos'] }[] = [];
  for (const c of list) {
    if (c.ids[0] === id && c.ids[1] !== id) out.push({ jamo: c.b, id: c.ids[1], n: c.n, pos: c.pos });
    else if (c.ids[1] === id && c.ids[0] !== id) out.push({ jamo: c.a, id: c.ids[0], n: c.n, pos: c.pos });
    else if (c.ids[0] === id && c.ids[1] === id) out.push({ jamo: c.a === labelOf(id) ? c.b : c.a, id, n: c.n, pos: c.pos });
  }
  return out.sort((p, q) => q.n - p.n);
}

// ── Noise (band 4) ────────────────────────────────────────────────────────────────────────
export type SnrPoint = { id: string; at: number; idx: number | null; from: number; to: number; low: number; n: number; k: number };

/** Each session's noisy first-try items, plus the engine's current threshold estimate (session/plan `snrTrack`). */
export function snrHistory(sessions: SessionLog[], cal?: Calendar | null): { points: SnrPoint[]; threshold: number | null; start: number } {
  const points: SnrPoint[] = [];
  for (const s of listeningOnly(sessions).sort(byStart)) {
    const noisy = first(s).filter((t) => t.snr !== undefined);
    if (!noisy.length) continue;
    const lv = noisy.map((t) => t.snr!);
    points.push({
      id: s.id, at: s.startedAt, idx: cal ? dayIndex(cal, s.startedAt) : null,
      from: lv[0]!, to: lv[lv.length - 1]!, low: Math.min(...lv), n: noisy.length, k: noisy.filter((t) => t.correct).length,
    });
  }
  const track = snrTrack(sessions);
  return { points, threshold: track.threshold, start: track.start };
}

// ── Practice beside real life ─────────────────────────────────────────────────────────────
export type LifeWeek = { w: number; start: Date; n: number; k: number; checkins: CheckIn[] };

/**
 * Listening first-try accuracy and the learner's own real-life check-ins (state/reallife), week by week over the
 * same calendar. Side by side only: the app never combines them or claims one caused the other.
 */
export function practiceAndLife(sessions: SessionLog[], entries: CheckIn[], cal: Calendar): { weeks: LifeWeek[]; outside: number } {
  const weeks: LifeWeek[] = cal.weeks.map((wk) => ({ w: wk.w, start: wk.start, n: 0, k: 0, checkins: [] }));
  for (const s of listeningOnly(sessions)) {
    const i = dayIndex(cal, s.startedAt);
    if (i === null) continue;
    const wk = weeks[Math.floor(i / 7)]!;
    const f = first(s);
    wk.n += f.length;
    wk.k += f.filter((t) => t.correct).length;
  }
  let outside = 0;
  for (const e of entries) {
    const i = dayIndex(cal, new Date(e.at));
    if (i === null) outside++;
    else weeks[Math.floor(i / 7)]!.checkins.push(e);
  }
  return { weeks, outside };
}

// ── Practice path (the steps the session really plays) ────────────────────────────────────
/** Sound-map ids a ladder step tests (syllable-count sets test none). */
export function stepPhonemes(step: Step): string[] {
  return [...new Set(step.sets.flatMap((set) => set.map((a) => targetPhoneme(a, set))).filter((x): x is string => !!x))];
}
/** First ladder step that practises a sound, or -1 when no step plays it yet. */
export const stepOf = (id: string) => LADDER.findIndex((s) => stepPhonemes(s).includes(id));

export type StepState = 'familiar' | 'current' | 'skipped' | 'ahead';
export type StepStat = {
  step: Step;
  index: number;
  phonemes: string[];
  /** how many of the step's sounds are familiar now */
  familiar: number;
  /** current = today's plan · familiar = every sound familiar · skipped = below the start point · ahead = not yet */
  state: StepState;
  sessions: number;
  items: number;
  firstCorrect: number;
  lastAt: number | null;
};

/**
 * Each ladder step with what the log says about it. `plan.stepIndex` is where today's session is; `entry` is
 * where the learner's start point entered the ladder (todayPlan for the same band with no history).
 */
export function ladderStats(sessions: SessionLog[], plan: Pick<Plan, 'stepIndex'>, entry: number): StepStat[] {
  // 익숙해짐은 소리 + 수업 단위로 센다(session/plan stepMastery, 연습 화면·마침 화면과 같은 규칙).
  // 소리 하나로 세면 다른 수업에서 익힌 ㅅ가 이 수업에서도 익숙한 것으로 잡혀 학습 탭 숫자가 앞서 나갔다.
  const sm = stepMastery(sessions);
  return LADDER.map((step, index) => {
    const ids = stepPhonemes(step);
    const m = masteryIn(step.id, sm);
    const familiar = ids.filter((id) => m[id]?.state === 'familiar').length;
    const logs = sessions.filter((s) => s.unit === step.id);
    const sums = logs.map((s) => summarize(s));
    const state: StepState = index === plan.stepIndex ? 'current' : familiar === ids.length ? 'familiar' : index < entry ? 'skipped' : 'ahead';
    return {
      step, index, phonemes: ids, familiar, state,
      sessions: logs.length,
      items: sums.reduce((a, s) => a + s.items, 0),
      firstCorrect: sums.reduce((a, s) => a + s.correctFirst, 0),
      lastAt: logs.length ? Math.max(...logs.map((s) => s.endedAt)) : null,
    };
  });
}

// ── Curriculum units (what lies ahead) ────────────────────────────────────────────────────
/** Ladder steps whose option sets contain every example of a curriculum contrast (so today's practice plays it). */
export function coveringSteps(examples: string[]): number[] {
  if (examples.length < 2) return [];
  return LADDER.flatMap((step, i) => (step.sets.some((set) => examples.every((e) => set.includes(e))) ? [i] : []));
}

export type ContrastRecord = { n: number; k: number; voices: Voice[]; days: number; recent: boolean[]; lastAt: number | null };

/**
 * First-try items where all of a contrast's examples were among the options and one of them was played —
 * e.g. 사/자 counts items from the 사/자 and the 사/자/차 sets.
 */
export function contrastRecord(sessions: SessionLog[], examples: string[]): ContrastRecord {
  const ts: TrialLog[] = [];
  for (const s of listeningOnly(sessions)) {
    for (const t of first(s)) if (examples.includes(t.answer) && examples.every((e) => t.options.includes(e))) ts.push(t);
  }
  ts.sort((a, b) => a.at - b.at);
  return {
    n: ts.length,
    k: ts.filter((t) => t.correct).length,
    voices: VOICES.filter((v) => ts.some((t) => t.voice === v)),
    days: new Set(ts.map((t) => startOfDay(t.at).getTime())).size,
    recent: ts.slice(-16).map((t) => t.correct),
    lastAt: ts.length ? ts[ts.length - 1]!.at : null,
  };
}
