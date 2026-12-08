import { HOLD_START, ewmaEstimate, ewmaUpdate, holdStep, isMastered, type Hold } from '@liplab/engine';
import { PHONEMES } from '../data/phonemes';
import { createStore } from './store';

/**
 * Local practice log: the single source of truth for Home, Done and (later) Records until the API sync lands.
 * Same shape the outbox will send to POST /training/attempts (05-architecture §4). Nothing here is invented:
 * a learner who hasn't practised sees empty states, never sample numbers.
 */
export type Voice = 'f1' | 'm1' | 'f2' | 'm2' | 'm3';
export type TrialLog = {
  at: number; // epoch ms
  contrast: string; // e.g. 'ㅅ·ㅈ·ㅊ'
  options: string[];
  answer: string;
  picked: string;
  correct: boolean;
  retest: boolean; // sound-only retest of an earlier miss
  hinted: boolean;
  ms: number;
  voice: Voice;
  /** speech-to-noise ratio in dB when the item was mixed with noise; absent in quiet */
  snr?: number;
};
export type Effort = 1 | 2 | 3 | 4 | 5;
export type SessionLog = {
  id: string;
  /** listening: the ladder step id ('s-j-ch'); lipreading: 'lips:<lesson>'; listening units: 'l4:w1'; see `trackOf` */
  unit: string;
  title: string; // what was practised, for lists ('첫소리 ㅅ · ㅈ · ㅊ 구별')
  focus: string; // short label of the sounds in focus ('ㅅ·ㅈ·ㅊ')
  startedAt: number;
  endedAt: number;
  trials: TrialLog[];
  effort: Effort | null;
};
type PracticeState = { sessions: SessionLog[] };

export const practiceStore = createStore<PracticeState>('liplab.practice.v1', { sessions: [] });
export const usePractice = practiceStore.use;

export const practiceActions = {
  record(log: SessionLog) {
    practiceStore.set((s) => ({ sessions: [...s.sessions.filter((x) => x.id !== log.id), log] }));
  },
  setEffort(id: string, effort: Effort) {
    practiceStore.set((s) => ({ sessions: s.sessions.map((x) => (x.id === id ? { ...x, effort } : x)) }));
  },
};

/** Which practice track a log belongs to. Lipreading answers say nothing about what a person hears. */
export type Track = 'listen' | 'lips' | 'unit';
/** 'unit' = the listening units L4–L7 ('l4:w1', state/units): their own progress, kept out of sound-by-sound mastery */
export const trackOf = (log: Pick<SessionLog, 'unit'>): Track => (log.unit.startsWith('lips') ? 'lips' : /^l\d:/.test(log.unit) ? 'unit' : 'listen');
export const listeningOnly = <T extends Pick<SessionLog, 'unit'>>(sessions: T[]): T[] => sessions.filter((s) => trackOf(s) === 'listen');

// ── Hangul → the phoneme a contrast tests ────────────────────────────────────────────────
const INITIALS = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const MEDIALS = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const FINALS = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const BY_LABEL = new Map(PHONEMES.map((p) => [p.label, p.id]));
/** Tense consonants have no spot of their own on the map; they're drawn at their plain partner's place. */
const TENSE_TO_PLAIN: Record<string, string> = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' };
const mapId = (label: string) => BY_LABEL.get(label) ?? BY_LABEL.get(TENSE_TO_PLAIN[label] ?? '') ?? null;

function split(word: string): { ini: string; med: string; fin: string } | null {
  const c = word.charCodeAt(0) - 0xac00;
  if (c < 0 || c > 11171) return null;
  return { ini: INITIALS[Math.floor(c / 588)]!, med: MEDIALS[Math.floor((c % 588) / 28)]!, fin: FINALS[c % 28]! };
}

/**
 * The phoneme a trial tests: the first jamo position (first syllable) where the options differ — initial
 * consonant for 사/자/차, vowel for 아/이/우, final for 산/살/삼/상 — mapped to the sound-map id.
 * Syllable-count sets (배/배추) test no single phoneme and return null.
 */
export function targetPhoneme(answer: string, options: string[]): string | null {
  const parts = options.map(split);
  const a = split(answer);
  if (!a || parts.some((p) => !p)) return null;
  for (const k of ['ini', 'med', 'fin'] as const) {
    if (new Set(parts.map((p) => p![k])).size > 1) return a[k] ? mapId(a[k]) : null;
  }
  return null;
}

/** Where the options differ and which jamo the answer has there — for feedback copy ('첫소리 ㅅ', '받침 ㅁ'). */
export function contrastPoint(answer: string, options: string[]): { pos: '첫소리' | '모음' | '받침' | '음절 수'; jamo: string } | null {
  const parts = options.map(split);
  const a = split(answer);
  if (!a || parts.some((p) => !p)) return null;
  if (new Set(options.map((o) => o.length)).size > 1) return { pos: '음절 수', jamo: `${answer.length}음절` };
  const NAME = { ini: '첫소리', med: '모음', fin: '받침' } as const;
  for (const k of ['ini', 'med', 'fin'] as const) {
    if (new Set(parts.map((p) => p![k])).size > 1) return a[k] ? { pos: NAME[k], jamo: a[k] } : null;
  }
  return null;
}

/** `shaky`: familiar, but the last session was below the rule ('다시 다지는 중'); one more such session drops it. */
export type PhonemeMastery = { state: 'familiar' | 'practicing' | 'new'; acc: number; trials: number; shaky?: true };

/**
 * Per-phoneme *listening* mastery from first-try trials: bias-corrected EWMA + talker rule (engine `isMastered`).
 * Lipreading sessions are ignored — seeing ㅂ is not hearing it.
 */
export function phonemeMastery(sessions: SessionLog[]): Record<string, PhonemeMastery> {
  const acc = new Map<string, { raw: number; n: number; talkers: Set<string>; retests: boolean[]; hinted: boolean }>();
  const hold = new Map<string, Hold>();
  // session by session (stable by start), so the rule is checked where a learner would see it: at each session's end
  const ordered = listeningOnly(sessions).map((s, i) => [s, i] as const).sort((a, b) => a[0].startedAt - b[0].startedAt || a[1] - b[1]);
  for (const [s] of ordered) {
    const touched = new Set<string>();
    for (const t of [...s.trials].sort((a, b) => a.at - b.at)) {
      const id = targetPhoneme(t.answer, t.options);
      if (!id) continue;
      const m = acc.get(id) ?? { raw: 0, n: 0, talkers: new Set<string>(), retests: [], hinted: false };
      if (t.retest) {
        m.retests.push(t.correct);
      } else {
        const u = ewmaUpdate(m.raw, m.n, t.correct && !t.hinted ? 1 : 0);
        m.raw = u.raw;
        m.n = u.n;
        m.talkers.add(t.voice);
        m.hinted ||= t.hinted;
      }
      acc.set(id, m);
      touched.add(id);
    }
    for (const id of touched) {
      const m = acc.get(id)!;
      hold.set(id, holdStep(hold.get(id) ?? HOLD_START, isMastered(m.raw, m.n, [...m.talkers], m.retests, m.hinted)));
    }
  }
  const out: Record<string, PhonemeMastery> = {};
  for (const [id, m] of acc) {
    const est = ewmaEstimate(m.raw, m.n);
    if (est === null) continue;
    const h = hold.get(id) ?? HOLD_START;
    out[id] = { state: h.familiar ? 'familiar' : 'practicing', acc: est / 100, trials: m.n, ...(h.familiar && h.shaky > 0 ? { shaky: true as const } : {}) };
  }
  return out;
}

// ── Calendar ──────────────────────────────────────────────────────────────────────────────
const DAY = 86_400_000;
export const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
/** Monday 00:00 of the week containing `now`. */
export function weekStart(now: number): number {
  const d = new Date(startOfDay(now));
  const dow = (d.getDay() + 6) % 7; // Mon = 0
  return d.getTime() - dow * DAY;
}

export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'] as const;
export type WeekDay = { label: (typeof WEEKDAYS)[number]; minutes: number | null; today: boolean; before?: true };

/**
 * Minutes practised per day this week (Mon..Sun). `null` = a day still ahead, or (with `since`) a day before the
 * learner started: blank like the days ahead, never a rest day.
 */
export function thisWeek(sessions: SessionLog[], now: number, since?: number): WeekDay[] {
  const mon = weekStart(now);
  const today = Math.floor((startOfDay(now) - mon) / DAY);
  const first = since === undefined ? -Infinity : startOfDay(since);
  return WEEKDAYS.map((label, i) => {
    const from = mon + i * DAY;
    const to = from + DAY;
    if (i > today) return { label, minutes: null, today: false };
    if (from < first) return { label, minutes: null, today: false, before: true };
    const that = sessions.filter((s) => s.startedAt >= from && s.startedAt < to);
    const ms = that.reduce((a, s) => a + Math.max(0, s.endedAt - s.startedAt), 0);
    // any finished session makes it a practice day, even a short one (rounds up to 1 minute)
    return { label, minutes: that.length ? Math.max(1, Math.round(ms / 60_000)) : 0, today: i === today };
  });
}

// ── Per-session summary (Done screen, recent list) ────────────────────────────────────────
export type Summary = {
  items: number; // first presentations
  correctFirst: number;
  retests: number;
  retestOk: number;
  /** most frequent first-try confusion this session: what was played vs what was picked */
  confusion: { answer: string; picked: string; n: number } | null;
  /** phonemes this session touched, sound-map ids */
  phonemes: string[];
  /** first tries on the day's contrast only (warm-up and close excluded); equals items/correctFirst without a focus */
  focusItems: number;
  focusCorrect: number;
};

/** Sound-map ids of a focus label like 'ㅅ·ㅈ·ㅊ' (tense consonants count with their plain pair, as in mastery). */
export function focusIds(focus: string): Set<string> {
  return new Set(focus.split('·').map((x) => mapId(x.trim())).filter((x): x is string => !!x));
}

/** One session in numbers, all first tries (one parameter on purpose: it is used as `.map(summarize)`). */
export const summarize = (log: Pick<SessionLog, 'trials'>): Summary => summarizeFor(log);

/**
 * One session in numbers. With `focus` (the step's label, e.g. 'ㅅ·ㅈ·ㅊ') the focus counts and the confusion
 * look at that contrast first: a ㅅ·ㅈ·ㅊ day is not summed up by its ㅗ/ㅜ warm-up (critique r2 P1-3).
 */
export function summarizeFor(log: Pick<SessionLog, 'trials'>, focus?: string): Summary {
  const first = log.trials.filter((t) => !t.retest);
  const retests = log.trials.filter((t) => t.retest);
  const ids = focus ? focusIds(focus) : null;
  const inFocus = (t: TrialLog) => !ids || ids.has(targetPhoneme(t.answer, t.options) ?? '');
  const focusFirst = ids && ids.size ? first.filter(inFocus) : first;
  const topPair = (ts: TrialLog[]) => {
    const pairs = new Map<string, number>();
    for (const t of ts) {
      if (t.correct) continue;
      const k = `${t.answer}\u0000${t.picked}`;
      pairs.set(k, (pairs.get(k) ?? 0) + 1);
    }
    return [...pairs].sort((a, b) => b[1] - a[1])[0];
  };
  const top = topPair(focusFirst) ?? topPair(first);
  const phonemes = [...new Set(log.trials.map((t) => targetPhoneme(t.answer, t.options)).filter((x): x is string => !!x))];
  return {
    items: first.length,
    correctFirst: first.filter((t) => t.correct).length,
    retests: retests.length,
    retestOk: retests.filter((t) => t.correct).length,
    confusion: top ? { answer: top[0].split('\u0000')[0]!, picked: top[0].split('\u0000')[1]!, n: top[1] } : null,
    phonemes,
    focusItems: focusFirst.length,
    focusCorrect: focusFirst.filter((t) => t.correct).length,
  };
}

/** Relative day label for lists: 오늘, 어제, 그저께, then M월 D일. */
export function dayLabel(t: number, now: number): string {
  const diff = Math.round((startOfDay(now) - startOfDay(t)) / DAY);
  if (diff === 0) return '오늘';
  if (diff === 1) return '어제';
  if (diff === 2) return '그저께';
  const d = new Date(t);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
