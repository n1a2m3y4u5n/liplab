import { api } from '../lib/api';
import { fromIso } from '../lib/dates';
import { authStore, onSignedOut } from './auth';
import { startOfDay, weekStart, type SessionLog } from './practice';
import { createStore } from './store';

/**
 * Homework (apps/api modules/homework, decision 0010 addendum). A teacher or guardian with an approved link gives a
 * target from the curriculum, a number of times a week and a date range; the learner sees it, can decline or hide it,
 * and does it like any other practice. Progress is counted on the server from the synced practice log; on this device
 * the same rule also counts the local log, so a session shows up before it has synced.
 *
 * Kept small on purpose: Home (entry chunk) imports it. Titles and links come from `homeworkTargets.ts` (curriculum).
 */
export type HomeworkState = 'upcoming' | 'open' | 'ended' | 'declined';
export type Progress = { thisWeek: number; total: number; lastAt: number | null };
type Base = {
  id: string;
  target: string;
  focus: string | null;
  perWeek: number;
  startOn: string; // YYYY-MM-DD, Korean calendar day
  dueOn: string;
  note: string | null;
  state: HomeworkState;
  countable: boolean;
  createdAt: string;
  updatedAt: string;
};
export type ViewerHomework = Base & { progress: Progress | null; progressShared: boolean };
export type LearnerHomework = Base & {
  linkId: string;
  fromName: string;
  fromRole: 'therapist' | 'guardian';
  hidden: boolean;
  progress: Progress | null;
};
export type HomeworkInput = { target: string; perWeek: number; startOn?: string; dueOn: string; focus?: string | null; note?: string | null };
export type HomeworkPatch = Partial<HomeworkInput>;

// ── which sessions count (apps/api …/homework/targets.py; tests/fixtures/homework_targets.json pins both) ──────────
export const LADDER_UNITS: Record<string, readonly string[]> = {
  L1: ['detect'],
  L2: ['vowels', 'o-u'],
  L3: ['manner', 'place', 's-j-ch', 'aspirated', 'tense', 'finals'],
};
const TAGGED_UNITS: Record<string, string> = { L4: 'l4', L5: 'l5', L7: 'l7' };

export const countable = (target: string) => target in LADDER_UNITS || target in TAGGED_UNITS || target.startsWith('lips:');
export function matches(target: string, unit: string): boolean {
  if (target in LADDER_UNITS) return LADDER_UNITS[target]!.includes(unit);
  if (target in TAGGED_UNITS) return unit.startsWith(`${TAGGED_UNITS[target]}:`);
  if (target.startsWith('lips:')) return unit === target;
  return false;
}

/** This week on this device (Monday, or the start day, to today; never after the due day). */
export function localThisWeek(hw: Pick<Base, 'target' | 'startOn' | 'dueOn'>, sessions: SessionLog[], now = Date.now()): number {
  if (!countable(hw.target)) return 0;
  const from = Math.max(weekStart(now), fromIso(hw.startOn).getTime());
  const to = Math.min(startOfDay(now), fromIso(hw.dueOn).getTime()) + 86_400_000;
  return sessions.filter((s) => s.startedAt >= from && s.startedAt < to && matches(hw.target, s.unit)).length;
}

/** What Home counts: the server's number, or this device's if it already knows more (not synced yet). */
export const doneThisWeek = (hw: LearnerHomework, sessions: SessionLog[], now = Date.now()) =>
  Math.max(hw.progress?.thisWeek ?? 0, localThisWeek(hw, sessions, now));

/** On the learner's own screens: open, not declined, not hidden. */
export const showOnHome = (hw: LearnerHomework) => hw.state === 'open' && !hw.hidden;

// ── device cache (Home shows the last known list when offline) ───────────────────────────────────────────────────────
type Cache = { learnerId: string | null; items: LearnerHomework[] };
export const homeworkStore = createStore<Cache>('liplab.homework.v1', { learnerId: null, items: [] });
export const useHomework = homeworkStore.use;
// what a teacher or guardian sent is the account's: gone from the device at every sign-out (security review M4)
const forget = () => homeworkStore.set({ learnerId: null, items: [] });
onSignedOut(forget);
if (!authStore.get().signedIn && (homeworkStore.get().items.length || homeworkStore.get().learnerId)) forget(); // left by a version before this rule, or signed out while this module wasn't loaded
export const homeworkFor = (learnerId: string | null, c: Cache = homeworkStore.get()) =>
  learnerId && c.learnerId === learnerId ? c.items : [];

// ── API ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const enc = encodeURIComponent;

export const homework = {
  /** Learner side: everything assigned to this learner (remembered for Home). */
  async mine(learnerId: string): Promise<LearnerHomework[]> {
    const items = await api.get<LearnerHomework[]>(`/learners/${enc(learnerId)}/homework`);
    homeworkStore.set({ learnerId, items });
    return items;
  },
  async decide(learnerId: string, id: string, body: { declined?: boolean; hidden?: boolean }): Promise<LearnerHomework> {
    const out = await api.patch<LearnerHomework>(`/learners/${enc(learnerId)}/homework/${enc(id)}`, body);
    const c = homeworkStore.get();
    if (c.learnerId === learnerId) homeworkStore.set({ items: c.items.map((x) => (x.id === id ? out : x)) });
    return out;
  },
  /** Viewer side: my own assignments for a learner who shares with me. */
  given: (learnerId: string) => api.get<ViewerHomework[]>(`/shared/${enc(learnerId)}/homework`),
  give: (learnerId: string, body: HomeworkInput) =>
    api.post<ViewerHomework>(`/shared/${enc(learnerId)}/homework`, body, { idempotent: false }),
  change: (learnerId: string, id: string, body: HomeworkPatch) =>
    api.patch<ViewerHomework>(`/shared/${enc(learnerId)}/homework/${enc(id)}`, body),
  remove: (learnerId: string, id: string) => api.delete<void>(`/shared/${enc(learnerId)}/homework/${enc(id)}`),
};

/** Quiet refresh for Home: signed out, offline or failing all leave the cached list as it was. */
export async function refreshHomework(learnerId: string | null): Promise<void> {
  if (!learnerId) return;
  try {
    await homework.mine(learnerId);
  } catch {
    /* keep what we had */
  }
}
