import { describe, expect, it } from 'vitest';
import vectors from '../../../api/tests/fixtures/practice_mastery_vectors.json';
import { phonemeMastery, type PhonemeMastery, type SessionLog } from './practice';

/**
 * The same fixture the API checks (tests/test_practice_log.py): the server re-derives mastery from synced trials and
 * must land on exactly what this device shows. If practice.ts changes on purpose, regenerate with
 * `node _tools/sync/gen-practice-vectors.mjs` so the Python port is held to the new numbers too.
 */
type Case = { name: string; sessions: SessionLog[]; expected: Record<string, PhonemeMastery> };
const cases = vectors.cases as unknown as Case[];

describe('practice mastery vectors (shared with apps/api)', () => {
  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const got = phonemeMastery(c.sessions);
    expect(Object.keys(got).sort()).toEqual(Object.keys(c.expected).sort());
    for (const [id, e] of Object.entries(c.expected)) {
      expect(got[id]!.state, id).toBe(e.state);
      expect(got[id]!.shaky ?? false, id).toBe(e.shaky ?? false);
      expect(got[id]!.trials, id).toBe(e.trials);
      expect(Math.abs(got[id]!.acc - e.acc), id).toBeLessThanOrEqual(vectors.tolerance);
    }
  });

  it('covers familiar, practising and the lipreading exclusion', () => {
    const states = cases.flatMap((c) => Object.values(c.expected).map((e) => e.state));
    expect(states).toContain('familiar');
    expect(states).toContain('practicing');
    expect(cases.some((c) => Object.values(c.expected).some((e) => e.shaky)), 'a shaky familiar case').toBe(true);
    expect(cases.some((c) => c.sessions.some((s) => s.unit.startsWith('lips')))).toBe(true);
  });
});
