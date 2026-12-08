import { STEPS, UNIT_TAG, type StepId, type UnitId } from '../listen/bank';
import type { Seen } from '../listen/deck';
import type { SessionLog, TrialLog } from './practice';

/**
 * Progress in the listening units (L4 낱말, L5 구·문장, L7 숫자), read from the shared practice log by the session tag
 * (`l4:w1`, `l5:question`, `l7:time`). Like lipreading, these sessions stay out of the sound-by-sound listening mastery,
 * the plan and review (practice.ts `trackOf` → 'unit'); this file is the only place that reads them.
 *
 * An item counts once per showing: its keyword or number-group trials are regrouped by item id and time. Only first
 * tries count toward 'familiar'; a retest shows whether the second listen landed.
 */
export const UNIT_FAMILIAR = {
  /** distinct items heard in the step (or all of them, when the step has fewer) */
  minItems: 8,
  /** separate practice sessions on the step */
  minSessions: 2,
  /** the last N first tries… */
  recent: 10,
  /** …at least this share right */
  recentAcc: 0.8,
} as const;

export type UnitState = 'new' | 'practising' | 'familiar';
export const UNIT_STATE_LABEL: Record<UnitState, string> = { new: '아직', practising: '연습 중', familiar: '익숙해요' };

export const unitTag = (unit: UnitId, step: StepId) => `${UNIT_TAG[unit]}:${step}`;
export const unitSessions = (sessions: SessionLog[], unit: UnitId) => sessions.filter((s) => s.unit.startsWith(`${UNIT_TAG[unit]}:`));
export const stepOf = (s: Pick<SessionLog, 'unit'>) => s.unit.split(':')[1] as StepId;

/** One showing of one item. `hit/total` = keywords or number groups caught (1/1 for a word). */
export type Attempt = { item: string; at: number; ok: boolean; retest: boolean; hit: number; total: number; voice: TrialLog['voice'] };

export function attempts(s: SessionLog): Attempt[] {
  const out = new Map<string, Attempt>();
  for (const t of s.trials) {
    const item = t.contrast.split('.')[0]!;
    const key = `${item}|${t.at}|${t.retest ? 1 : 0}`;
    const a = out.get(key) ?? { item, at: t.at, ok: true, retest: t.retest, hit: 0, total: 0, voice: t.voice };
    a.total += 1;
    if (t.correct) a.hit += 1;
    else a.ok = false;
    out.set(key, a);
  }
  return [...out.values()].sort((a, b) => a.at - b.at);
}

export type StepProgress = {
  step: StepId;
  sessions: number;
  /** distinct items heard at least once */
  seen: number;
  /** items in the step that have a recording */
  total: number;
  /** first tries, oldest first */
  firsts: Attempt[];
  /** share of the last `recent` first tries that were right (null before any) */
  recentAcc: number | null;
  /** keywords / groups caught across first tries: partial credit for L5 and L7 */
  parts: { hit: number; total: number };
  state: UnitState;
  lastAt: number | null;
};

export function stepProgress(sessions: SessionLog[], unit: UnitId, step: StepId, total: number): StepProgress {
  const mine = unitSessions(sessions, unit).filter((s) => stepOf(s) === step).sort((a, b) => a.startedAt - b.startedAt);
  const firsts = mine.flatMap(attempts).filter((a) => !a.retest);
  const recent = firsts.slice(-UNIT_FAMILIAR.recent);
  const recentAcc = recent.length ? recent.filter((a) => a.ok).length / recent.length : null;
  const seen = new Set(firsts.map((a) => a.item)).size;
  const parts = firsts.reduce((p, a) => ({ hit: p.hit + a.hit, total: p.total + a.total }), { hit: 0, total: 0 });
  const enough = seen >= Math.min(UNIT_FAMILIAR.minItems, Math.max(1, total)) && recent.length >= Math.min(UNIT_FAMILIAR.recent, Math.max(1, total));
  const familiar = enough && mine.length >= UNIT_FAMILIAR.minSessions && (recentAcc ?? 0) >= UNIT_FAMILIAR.recentAcc;
  return {
    step, sessions: mine.length, seen, total, firsts, recentAcc, parts,
    state: !mine.length ? 'new' : familiar ? 'familiar' : 'practising',
    lastAt: mine.length ? mine[mine.length - 1]!.endedAt : null,
  };
}

export function unitProgress(sessions: SessionLog[], unit: UnitId, totals: Partial<Record<StepId, number>>): StepProgress[] {
  return STEPS[unit].map((s) => stepProgress(sessions, unit, s.id, totals[s.id] ?? 0));
}

/** Per item: how often heard first-try, when last, and whether the last first try was right (orders the next deck). */
export function itemHistory(sessions: SessionLog[], unit: UnitId): Map<string, Seen> {
  const out = new Map<string, Seen>();
  for (const s of unitSessions(sessions, unit).sort((a, b) => a.startedAt - b.startedAt)) {
    for (const a of attempts(s)) {
      if (a.retest) continue;
      const prev = out.get(a.item);
      out.set(a.item, { n: (prev?.n ?? 0) + 1, lastAt: a.at, lastOk: a.ok });
    }
  }
  return out;
}

/** This session at a glance, for the done screen. */
export type UnitReport = {
  firsts: number;
  firstOk: number;
  parts: { hit: number; total: number };
  retests: number;
  retestOk: number;
  missed: string[];
};
export function unitReport(log: SessionLog): UnitReport {
  const all = attempts(log);
  const firsts = all.filter((a) => !a.retest);
  const again = all.filter((a) => a.retest);
  return {
    firsts: firsts.length,
    firstOk: firsts.filter((a) => a.ok).length,
    parts: firsts.reduce((p, a) => ({ hit: p.hit + a.hit, total: p.total + a.total }), { hit: 0, total: 0 }),
    retests: again.length,
    retestOk: again.filter((a) => a.ok).length,
    missed: [...new Set(firsts.filter((a) => !a.ok).map((a) => a.item))],
  };
}

export type NextUnitStep =
  | { kind: 'slower'; step: StepId }
  | { kind: 'again'; step: StepId }
  | { kind: 'next'; step: StepId }
  | { kind: 'review'; step: StepId };

/**
 * One next step after a session: under half right → the same step slower; the step became familiar → the next step
 * that isn't; otherwise the same step again another day. Every step familiar → mixed review of the last step.
 */
export function nextUnitStep(unit: UnitId, step: StepId, report: UnitReport | null, progress: StepProgress[]): NextUnitStep {
  const steps = STEPS[unit].map((s) => s.id);
  if (report && report.firsts > 0 && report.firstOk / report.firsts < 0.5) return { kind: 'slower', step };
  const here = progress.find((p) => p.step === step);
  if (here && here.state !== 'familiar') return { kind: 'again', step };
  const open = progress.find((p) => p.state !== 'familiar' && p.total > 0);
  if (open) return { kind: 'next', step: open.step };
  return { kind: 'review', step: steps[steps.length - 1]! };
}

/** The step to suggest on the unit page: the first one not yet familiar (that has recordings). */
export function suggestedStep(unit: UnitId, progress: StepProgress[]): StepId {
  return (progress.find((p) => p.state !== 'familiar' && p.total > 0) ?? progress.find((p) => p.total > 0) ?? progress[0])?.step ?? STEPS[unit][0]!.id;
}
