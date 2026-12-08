import { createStore } from './store';
import { trackOf, type SessionLog, type TrialLog } from './practice';
import { LESSON_CLASS, LESSON_IDS, type LessonId } from '../lips/content';
import { looksSame, targetClass, type LipClass } from '../lips/visemes';

/**
 * Lipreading progress, read from the same local practice log as listening (`unit: 'lips:<lesson>'`). Listening
 * mastery never sees these sessions (practice.ts `listeningOnly`) and this file never reads listening ones.
 *
 * How a lips trial is read (fields of the shared TrialLog, so the API sync needs no new shape):
 * - `hinted: true` = the sound was played with the mouth (audio-visual). It is practice, not evidence of reading the
 *   lips alone, so it never makes a lesson 'familiar'.
 * - A trial whose options include a look-alike of the answer (ㅁ/ㅂ/ㅍ, ㄱ/ㅋ/ㅎ/ㅇ, ㅅ/ㅈ/ㅊ, ㅔ/ㅐ, visemes.ts) is a
 *   teaching moment: it is never scored, right or wrong.
 * - `retest: true` = a missed item shown again; it counts for the session report, not for accuracy.
 *
 * Imported only by lazy routes (the lips screens and PracticeHome), never by Home/AppShell/App, so it stays out of the entry chunk.
 */

export type LipTrial = {
  at: number;
  answer: string;
  picked: string;
  options: string[];
  correct: boolean;
  /** no other option looks like the answer */
  scored: boolean;
  /** lips only, no sound */
  visual: boolean;
  retest: boolean;
  cls: LipClass | null;
};

export function readTrial(t: TrialLog): LipTrial {
  const scored = !t.options.some((o) => looksSame(o, t.answer));
  return { at: t.at, answer: t.answer, picked: t.picked, options: t.options, correct: t.picked === t.answer, scored, visual: !t.hinted, retest: t.retest, cls: targetClass(t.answer, t.options) };
}

export const lipsOnly = (sessions: SessionLog[]) => sessions.filter((s) => trackOf(s) === 'lips');
export const lessonOf = (s: Pick<SessionLog, 'unit'>) => s.unit.replace(/^lips:/, '');

export type Tally = { n: number; k: number; acc: number | null };
const tally = (ts: LipTrial[]): Tally => {
  const k = ts.filter((t) => t.correct).length;
  return { n: ts.length, k, acc: ts.length ? k / ts.length : null };
};

/** Accuracy per look class: scored first tries, all modes. */
export function classTally(sessions: SessionLog[]): Record<LipClass, Tally> {
  const by = new Map<LipClass, LipTrial[]>();
  for (const s of lipsOnly(sessions)) {
    for (const t of s.trials.map(readTrial)) {
      if (!t.scored || t.retest || !t.cls) continue;
      by.set(t.cls, [...(by.get(t.cls) ?? []), t]);
    }
  }
  const out = {} as Record<LipClass, Tally>;
  for (const c of ['lips', 'teeth', 'tongue', 'hidden', 'round', 'spread', 'open'] as LipClass[]) out[c] = tally(by.get(c) ?? []);
  return out;
}

export type LessonState = 'new' | 'seen' | 'practising' | 'familiar';
export type LessonProgress = {
  state: LessonState;
  /** practice sessions for this lesson */
  sessions: number;
  /** scored first tries (all modes) */
  n: number;
  k: number;
  acc: number | null;
  /** lips-only scored first tries: what 'familiar' is decided on */
  visual: Tally & { recentAcc: number | null; sessions: number };
  lastAt: number | null;
};

/** 'familiar' = enough lips-only evidence over more than one sitting, and the recent run mostly right. */
export const FAMILIAR = { minTrials: 8, minSessions: 2, recent: 8, recentAcc: 0.8 } as const;

export function lessonProgress(sessions: SessionLog[], lesson: string, playedAt: number | null = null): LessonProgress {
  const mine = lipsOnly(sessions).filter((s) => lessonOf(s) === lesson).sort((a, b) => a.startedAt - b.startedAt);
  const first = mine.flatMap((s) => s.trials.map((t) => ({ t: readTrial(t), sid: s.id }))).filter((x) => x.t.scored && !x.t.retest);
  const all = tally(first.map((x) => x.t));
  const vis = first.filter((x) => x.t.visual).sort((a, b) => a.t.at - b.t.at);
  const recent = vis.slice(-FAMILIAR.recent).map((x) => x.t);
  const visual = { ...tally(vis.map((x) => x.t)), recentAcc: recent.length ? recent.filter((t) => t.correct).length / recent.length : null, sessions: new Set(vis.map((x) => x.sid)).size };
  const familiar = visual.n >= FAMILIAR.minTrials && visual.sessions >= FAMILIAR.minSessions && (visual.recentAcc ?? 0) >= FAMILIAR.recentAcc;
  const state: LessonState = familiar ? 'familiar' : mine.length ? 'practising' : playedAt ? 'seen' : 'new';
  return { state, sessions: mine.length, ...all, visual, lastAt: mine.length ? mine[mine.length - 1]!.endedAt : null };
}

export function lipsProgress(sessions: SessionLog[], played: Record<string, number>): Record<LessonId, LessonProgress> {
  const out = {} as Record<LessonId, LessonProgress>;
  for (const id of LESSON_IDS) out[id] = lessonProgress(sessions, id, played[id] ?? null);
  return out;
}

export const STATE_LABEL: Record<LessonState, string> = { new: '처음', seen: '봤어요', practising: '연습 중', familiar: '익숙해요' };

// ── One session's report (the completion panel) ──────────────────────────────────────────────

export type LipReport = {
  /** scored first tries */
  scored: number;
  correct: number;
  /** look-alike sets met this session (each once): what the lips cannot tell apart */
  alike: { options: string[]; answer: string; picked: string }[];
  /** scored first-try misses: answer seen as picked */
  confused: { answer: string; picked: string; n: number }[];
  retests: number;
  retestOk: number;
  /** per look class, scored first tries */
  byClass: { cls: LipClass; n: number; k: number }[];
};

export function lipReport(log: Pick<SessionLog, 'trials'>): LipReport {
  const ts = log.trials.map(readTrial);
  const first = ts.filter((t) => !t.retest);
  const scored = first.filter((t) => t.scored);
  const seen = new Set<string>();
  const alike = first
    .filter((t) => !t.scored)
    .filter((t) => {
      const k = [...t.options].sort().join('·');
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((t) => ({ options: t.options, answer: t.answer, picked: t.picked }));
  const pairs = new Map<string, number>();
  for (const t of scored) if (!t.correct) pairs.set(`${t.answer}\u0000${t.picked}`, (pairs.get(`${t.answer}\u0000${t.picked}`) ?? 0) + 1);
  const confused = [...pairs].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ answer: k.split('\u0000')[0]!, picked: k.split('\u0000')[1]!, n }));
  const cls = new Map<LipClass, { n: number; k: number }>();
  for (const t of scored) {
    if (!t.cls) continue;
    const c = cls.get(t.cls) ?? { n: 0, k: 0 };
    c.n++;
    if (t.correct) c.k++;
    cls.set(t.cls, c);
  }
  const retests = ts.filter((t) => t.retest);
  return {
    scored: scored.length,
    correct: scored.filter((t) => t.correct).length,
    alike,
    confused,
    retests: retests.length,
    retestOk: retests.filter((t) => t.correct).length,
    byClass: [...cls].map(([c, v]) => ({ cls: c, ...v })).sort((a, b) => b.n - a.n),
  };
}

export type NextStep =
  | { kind: 'slower' }
  | { kind: 'again' }
  | { kind: 'lesson'; lesson: LessonId }
  | { kind: 'listen' };

/**
 * One next step after a session, in this order: most scored items missed → the same lesson again at 0.5×; the lesson
 * is familiar → the next lesson that isn't (or listening practice when all are); look-alikes dominated a lesson whose
 * sounds the lips can't separate → listening practice; otherwise the same lesson again on another day.
 */
export function nextLipStep(lesson: LessonId, report: LipReport, progress: Record<LessonId, LessonProgress>): NextStep {
  if (report.scored >= 3 && report.correct / report.scored < 0.6) return { kind: 'slower' };
  if (progress[lesson]?.state === 'familiar') {
    const i = LESSON_IDS.indexOf(lesson);
    const next = [...LESSON_IDS.slice(i + 1), ...LESSON_IDS.slice(0, i)].find((id) => progress[id]?.state !== 'familiar');
    return next ? { kind: 'lesson', lesson: next } : { kind: 'listen' };
  }
  if (report.alike.length >= 2 && ['lips', 'teeth', 'hidden'].includes(LESSON_CLASS[lesson])) return { kind: 'listen' };
  return { kind: 'again' };
}

// ── Lessons the learner has watched (local only: a viewing is not a practice log entry) ─────

type LipsState = { played: Record<string, number> };
export const lipsStore = createStore<LipsState>('liplab.lips.v1', { played: {} });
export const useLipsPlayed = () => lipsStore.use((s) => s.played);
export const lipsActions = {
  /** the learner pressed play in a lesson: the lesson counts as 'seen' from now on */
  played(lesson: string, at = Date.now()) {
    if (lipsStore.get().played[lesson]) return;
    lipsStore.set((s) => ({ played: { ...s.played, [lesson]: at } }));
  },
};
