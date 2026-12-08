import { describe, expect, it } from 'vitest';
import { gates } from '../eval/metrics.ts';

// The machine gates (eval/metrics.ts) as a regression guard: any engine change that breaks a lipreading promise
// (closure, unreleased codas, vowel contrast, attainment, smoothness, rest, determinism) fails here.
describe('machine gates', () => {
  const g = gates();
  for (const r of g.rows.filter((x) => x.pass !== null)) {
    it(`${r.metric}: ${r.value} (${r.gate})`, () => expect(r.pass).toBe(true));
  }
  it('keeps every P0 pair apart, ㅗ/ㅜ and ㅜ/ㅠ by a wide margin', () => {
    const d = Object.fromEntries(g.pairs.map((p) => [`${p.a}${p.b}`, p.d]));
    expect(d['ㅗㅜ']).toBeGreaterThan(0.3);
    expect(d['ㅜㅠ']).toBeGreaterThan(0.3);
  });
});
