/** Shared pieces of the two simulated contexts. */
import type { SessionLog, TrialLog, Voice } from '../../apps/web/src/state/practice';
import type { Pred } from './metrics';
import type { Rand } from './rand';

export const PRACTICE_VOICES: Voice[] = ['f1', 'm1', 'f2', 'm2'];

/** R1 desirable difficulty (gain 4σ(1−σ), peak at σ = 0.5); R2 exposure (flat). §3.3. */
export type Regime = 'R1' | 'R2';
export const learningGain = (regime: Regime, sig: number) => (regime === 'R1' ? 4 * sig * (1 - sig) : 0.5);

/** Days to the next session: 1 (60 %), 2 (25 %), 3–7 (15 %). */
export function gapDays(r: Rand): number {
  const u = r.u();
  return u < 0.6 ? 1 : u < 0.85 ? 2 : 3 + Math.floor(r.u() * 5);
}

/** One session from the learner's side: first-try accuracy and the longest run of first-try misses. */
export type SessionStat = { n: number; acc: number; missRun: number };
export function sessionStat(trials: readonly Pick<TrialLog, 'retest' | 'correct'>[]): SessionStat {
  const first = trials.filter((t) => !t.retest);
  let run = 0;
  let missRun = 0;
  for (const t of first) {
    run = t.correct ? 0 : run + 1;
    missRun = Math.max(missRun, run);
  }
  return { n: first.length, acc: first.length ? first.filter((t) => t.correct).length / first.length : NaN, missRun };
}

/** One learner under one policy. */
export type Run = {
  /** first tries until the entry step was first familiar (the budget when never) */
  itf: number;
  reached: boolean;
  budget: number;
  /** at that moment, was the learner's true P on the step under 0.80? (null when never familiar) */
  ff: boolean | null;
  sessions: SessionStat[];
  preds: { model: Pred[]; base: Pred[]; ewma: Pred[] };
  steps: number;
  deterministic: boolean;
  log: SessionLog[];
};
