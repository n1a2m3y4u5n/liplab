import { useSyncExternalStore } from 'react';
import { HOLD_START, ewmaEstimate, ewmaUpdate, holdStep, isMastered, type Hold } from '@liplab/engine';
import { PHONEMES } from '../data/phonemes';
import { unsureOf } from '../session/unsure';
import { accountLearners, authStore, type AuthState } from './auth';
import { createStore } from './store';

/**
 * Local practice log: the single source of truth for Home, Done and (later) Records until the API sync lands.
 * Same shape the outbox will send to POST /training/attempts (05-architecture §4). Nothing here is invented:
 * a learner who hasn't practised sees empty states, never sample numbers.
 */
export type Voice = 'f1' | 'm1' | 'f2' | 'm2' | 'm3';
/** A trial's talker in the log: a clip voice, or 'synth' for a sound made on the device (L0, L1 Ling-6). The API takes
 *  the same list (practice/schemas.py). */
export type LogVoice = Voice | 'synth';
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
  voice: LogVoice;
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
  /**
   * Device-only, never sent (sync.ts `toWire` lists the wire fields): the learner (server id) this session belongs to.
   * Set when it is recorded while signed in, restored from that learner's backup, or adopted at the person's say-so.
   * Absent = practised on this device without an account.
   */
  learnerId?: string;
  /** Device-only: made without an account and the person chose to keep it on this device only (never offered again). */
  local?: true;
};
/**
 * `hidden`: learners whose records stay on this device but out of sight while nobody is signed in as them (signed out
 * with 이 기기에서 지우기 while some records were not backed up yet; they go up at that learner's next sign-in).
 * `owned`: the log has owner tags (set on every write; before it, `adoptLegacy` runs once).
 */
type PracticeState = { sessions: SessionLog[]; hidden?: string[]; owned?: 1 };

const PRACTICE_KEY = 'liplab.practice.v1';
/** sync.ts bookkeeping (per learner: synced / conflicts / rejected ids); read here only by the one-time migration. */
export const SYNC_KEY = 'liplab.sync.v1';
const log = createStore<PracticeState>(PRACTICE_KEY, { sessions: [] });
const write = (fn: (s: PracticeState) => Partial<PracticeState>) => log.set((s) => ({ ...fn(s), owned: 1 }));

// ── who sees which records (H1/M4 of docs/security/review-2026-12-09.md) ─────────────────────────────────────────────
/** The learner the device practises as while signed in; null when signed out (or an account with no learner). */
export const viewerOf = (a: Pick<AuthState, 'signedIn' | 'learnerId'>): string | null => (a.signedIn && a.learnerId ? a.learnerId : null);

/**
 * Signed in as L: records made without an account plus L's own. Signed out: records made without an account plus any
 * learner's records left on the device, except learners in `hidden`. Another account's records never show while
 * signed in, and are never uploaded to it (sync.ts sends only `learnerId === L`).
 */
export function visibleTo(s: Pick<SessionLog, 'learnerId'>, viewer: string | null, hidden: readonly string[] = []): boolean {
  if (!s.learnerId) return true;
  return viewer ? s.learnerId === viewer : !hidden.includes(s.learnerId);
}

const NONE: readonly string[] = [];
let memo: { src: PracticeState; viewer: string | null; out: PracticeState } | null = null;
/** What screens see; the same object while nothing relevant changed (useSyncExternalStore needs stable snapshots). */
function view(): PracticeState {
  const st = log.get();
  const viewer = viewerOf(authStore.get());
  if (memo && memo.src === st && memo.viewer === viewer) return memo.out;
  const hidden = st.hidden ?? NONE;
  const out = st.sessions.every((s) => visibleTo(s, viewer, hidden)) ? st : { ...st, sessions: st.sessions.filter((s) => visibleTo(s, viewer, hidden)) };
  memo = { src: st, viewer, out };
  return out;
}
const subscribeView = (f: () => void) => {
  const a = log.subscribe(f);
  const b = authStore.subscribe(f);
  return () => {
    a();
    b();
  };
};
const EMPTY: PracticeState = { sessions: [] };

/** The practice log as the current viewer may see it (every screen). Writes go through `practiceActions`. */
export const practiceStore = {
  get: view,
  subscribe: subscribeView,
  use: <S,>(sel: (s: PracticeState) => S): S => useSyncExternalStore(subscribeView, () => sel(view()), () => sel(EMPTY)),
};
export const usePractice = practiceStore.use;

/** The whole device log, every owner: only the backup outbox and sign-out (sync.ts) work on it. */
export const practiceLog = { get: log.get, subscribe: log.subscribe, set: write };

export const practiceActions = {
  /** Tags the session with the learner the device practises as (screens never pass an owner). */
  record(entry: SessionLog) {
    const owner = viewerOf(authStore.get());
    const tagged: SessionLog = { ...entry };
    delete tagged.learnerId;
    delete tagged.local;
    if (owner) tagged.learnerId = owner;
    write((s) => ({ sessions: [...s.sessions.filter((x) => x.id !== entry.id), tagged] }));
  },
  setEffort(id: string, effort: Effort) {
    write((s) => ({ sessions: s.sessions.map((x) => (x.id === id ? { ...x, effort } : x)) }));
  },
};

/**
 * One-time migration of a log written before owner tags (runs at load, before any screen or the outbox reads it).
 * Each untagged session goes to the learner whose sync bookkeeping lists it (the current learner wins a tie: the old
 * outbox sent the same session to whoever signed in). Signed in now: the rest go to the current learner, which is
 * where the old outbox would have sent them. Signed out: the rest stay records without an account.
 */
export function adoptLegacy(): void {
  const st = log.get();
  if (st.owned || !st.sessions.some((s) => !s.learnerId)) return;
  type Book = { synced?: string[]; conflicts?: string[]; rejected?: string[] };
  let book: Record<string, Book> = {};
  try {
    book = (JSON.parse(localStorage.getItem(SYNC_KEY) ?? '{}') as { learners?: Record<string, Book> }).learners ?? {};
  } catch {
    /* unreadable bookkeeping: nothing to recover */
  }
  const viewer = viewerOf(authStore.get());
  const ownerOf = new Map<string, string>();
  for (const [learner, b] of Object.entries(book)) {
    for (const id of [...(b.synced ?? []), ...(b.conflicts ?? []), ...(b.rejected ?? [])]) {
      if (!ownerOf.has(id) || learner === viewer) ownerOf.set(id, learner);
    }
  }
  write((s) => ({
    sessions: s.sessions.map((x) => {
      if (x.learnerId) return x;
      const owner = ownerOf.get(x.id) ?? viewer;
      return owner ? { ...x, learnerId: owner } : x;
    }),
  }));
}
adoptLegacy();

/** Signing in again shows the account's records that were waiting out of sight; from then on a sign-out that nobody
 * asked for (401, expiry) leaves them visible, as before. */
function unhide(a: AuthState): void {
  const hidden = log.get().hidden;
  if (!a.signedIn || !hidden?.length) return;
  const mine = new Set(accountLearners(a));
  if (hidden.some((x) => mine.has(x))) write((s) => ({ hidden: (s.hidden ?? []).filter((x) => !mine.has(x)) }));
}
unhide(authStore.get());
authStore.subscribe(() => unhide(authStore.get()));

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

/**
 * `shaky`: familiar, but the last session was below the rule ('다시 다지는 중'); one more such session drops it.
 * `talkers`: voices heard on first tries (the rule needs two), for '익숙해지기까지 남은 것' copy.
 */
export type PhonemeMastery = { state: 'familiar' | 'practicing' | 'new'; acc: number; trials: number; shaky?: true; talkers?: number };

/**
 * 한 연습의 답을 시간 순으로: 고른 답(trials)과 '모르겠어요'(session/unsure, 이 기기에만). '모르겠어요'는 첫 시도로 읽고
 * `credit`은 보기 수 분의 1(2지 0.5, 3지 0.33)이다. 찍었을 때의 기댓값과 같아서, 85% 기준의 뜻이 그대로이고 찍는 것보다
 * 손해도 아니다(언어재활사 3차 채점 1번: 확실할 때만 고르고 나머지를 넘기면 우연 수준 짝도 '익숙해요'가 붙었다).
 */
export type Attempt = TrialLog & { unsure?: true; credit: number };
export function attemptsOf(s: SessionLog): Attempt[] {
  const picked: Attempt[] = s.trials.map((t) => ({ ...t, credit: t.correct && !t.hinted ? 1 : 0 }));
  const unsure: Attempt[] = unsureOf(s).map((u) => ({
    at: u.at, contrast: u.contrast, options: u.options, answer: u.answer, picked: '', correct: false, retest: false, hinted: false, ms: 0,
    voice: u.voice, ...(u.snr !== undefined ? { snr: u.snr } : {}), unsure: true as const, credit: 1 / Math.max(2, u.options.length),
  }));
  return (unsure.length ? [...picked, ...unsure] : picked).sort((a, b) => a.at - b.at);
}

/**
 * Per-phoneme *listening* mastery from first-try trials: bias-corrected EWMA + talker rule (engine `isMastered`).
 * Lipreading sessions are ignored — seeing ㅂ is not hearing it. '모르겠어요' counts as a first try worth 1/options
 * (`attemptsOf`): in the 8-item minimum and in the estimate.
 */
export function phonemeMastery(sessions: SessionLog[]): Record<string, PhonemeMastery> {
  return masteryBy(sessions, targetPhoneme);
}

/**
 * The mastery rule of `phonemeMastery`, counted under any key: `keyOf` names what an answer is evidence for
 * (null = nothing). session/plan `stepMastery` uses it per sound *and* lesson ('manner:s'), so ㅅ learned against ㄷ
 * is not taken as ㅅ learned against ㅊ (언어재활사 3차 채점 3번).
 */
export function masteryBy(sessions: SessionLog[], keyOf: (answer: string, options: string[]) => string | null): Record<string, PhonemeMastery> {
  const acc = new Map<string, { raw: number; n: number; talkers: Set<string>; retests: boolean[]; hinted: boolean }>();
  const hold = new Map<string, Hold>();
  // session by session (stable by start), so the rule is checked where a learner would see it: at each session's end
  const ordered = listeningOnly(sessions).map((s, i) => [s, i] as const).sort((a, b) => a[0].startedAt - b[0].startedAt || a[1] - b[1]);
  for (const [s] of ordered) {
    const touched = new Set<string>();
    for (const t of attemptsOf(s)) {
      const id = keyOf(t.answer, t.options);
      if (!id) continue;
      const m = acc.get(id) ?? { raw: 0, n: 0, talkers: new Set<string>(), retests: [], hinted: false };
      if (t.retest) {
        m.retests.push(t.correct);
      } else {
        const u = ewmaUpdate(m.raw, m.n, t.credit);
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
    out[id] = { state: h.familiar ? 'familiar' : 'practicing', acc: est / 100, trials: m.n, ...(h.familiar && h.shaky > 0 ? { shaky: true as const } : {}), talkers: m.talkers.size };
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
  /** first presentations, '모르겠어요' included (session/unsure): the same count the Done screen shows */
  items: number;
  correctFirst: number;
  /** '모르겠어요' among `items` (no answer picked: never a confusion) */
  unsure: number;
  retests: number;
  retestOk: number;
  /** most frequent first-try confusion this session: what was played vs what was picked */
  confusion: { answer: string; picked: string; n: number } | null;
  /** phonemes this session touched, sound-map ids */
  phonemes: string[];
  /** first tries on the day's contrast only (warm-up and close excluded); equals items/correctFirst without a focus */
  focusItems: number;
  focusCorrect: number;
  /** '모르겠어요' among `focusItems` */
  focusUnsure: number;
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
  const ids = focus ? focusIds(focus) : null;
  return summarizeBy(log, ids && ids.size ? (answer, options) => ids.has(targetPhoneme(answer, options) ?? '') : null);
}

/**
 * One session in numbers, with the day's contrast picked by `inFocus` (null: everything is the day's contrast).
 * '모르겠어요'(session/unsure) is a first presentation with no answer: in `items` and `focusItems`, never right, never a
 * confusion — so Records and 나 divide by the same number as the Done screen (언어재활사 3차 채점 1번).
 */
export function summarizeBy(log: Pick<SessionLog, 'trials'>, inFocus: ((answer: string, options: string[]) => boolean) | null): Summary {
  const first = log.trials.filter((t) => !t.retest);
  const retests = log.trials.filter((t) => t.retest);
  const unsure = unsureOf(log as SessionLog);
  const focusFirst = inFocus ? first.filter((t) => inFocus(t.answer, t.options)) : first;
  const focusUnsure = inFocus ? unsure.filter((u) => inFocus(u.answer, u.options)).length : unsure.length;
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
  const phonemes = [...new Set([...log.trials, ...unsure].map((t) => targetPhoneme(t.answer, t.options)).filter((x): x is string => !!x))];
  return {
    items: first.length + unsure.length,
    correctFirst: first.filter((t) => t.correct).length,
    unsure: unsure.length,
    retests: retests.length,
    retestOk: retests.filter((t) => t.correct).length,
    confusion: top ? { answer: top[0].split('\u0000')[0]!, picked: top[0].split('\u0000')[1]!, n: top[1] } : null,
    phonemes,
    focusItems: focusFirst.length + focusUnsure,
    focusCorrect: focusFirst.filter((t) => t.correct).length,
    focusUnsure,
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
