import { STEPS, type UnitId } from '../../../listen/bank';
import type { SessionLog } from '../../../state/practice';
import { unitProgress } from '../../../state/units';
import { stepCounts, unitOpen } from './audio';

/** The listening units with their own practice screens (the rest of L0–L7 still show their contrast list). */
export const BUILT_UNITS: readonly UnitId[] = ['L0', 'L1', 'L4', 'L5', 'L6', 'L7'];
export const isBuilt = (id: string): id is UnitId => (BUILT_UNITS as readonly string[]).includes(id);

/** One line of the 앞으로 열릴 단원 list: open in this build or waiting for recordings, steps familiar, items ready. */
export function unitStatus(unit: UnitId, sessions: SessionLog[]) {
  const counts = stepCounts(unit);
  const steps = STEPS[unit];
  const progress = unitProgress(sessions, unit, Object.fromEntries(steps.map((s) => [s.id, counts[s.id].ready])));
  return {
    open: unitOpen(unit),
    steps: steps.length,
    familiar: progress.filter((p) => p.state === 'familiar').length,
    practised: progress.some((p) => p.sessions > 0),
    items: Object.values(counts).reduce((n, c) => n + c.all, 0),
    /** steps that can be practised now (L1 in a build without recordings: only Ling-6, made on the device) */
    stepsOpen: steps.filter((s) => counts[s.id].ready > 0).length,
    ready: Object.values(counts).reduce((n, c) => n + c.ready, 0),
  };
}
