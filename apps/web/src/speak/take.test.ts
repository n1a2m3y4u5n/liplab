import { describe, expect, it } from 'vitest';
import { analyseTake, EndDetector, speechSpan } from './take';

const SR = 16000;
function take(lead: number, voiced: number, tail: number, hz = 180) {
  const n = Math.round((lead + voiced + tail) * SR);
  const y = new Float32Array(n);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2e-3;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const on = t >= lead && t < lead + voiced;
    const f = hz * (1 + 0.2 * Math.max(0, Math.min(1, (t - lead) / Math.max(voiced, 1e-9)))); // gently rising
    phase += (2 * Math.PI * f) / SR;
    y[i] = rnd() + (on ? 0.3 * Math.sin(phase) + 0.1 * Math.sin(2 * phase) : 0);
  }
  return y;
}

describe('analyseTake', () => {
  it('finds the voiced span and a rising pitch around the middle of the take', () => {
    const g = analyseTake(take(0.4, 1.2, 0.5), SR);
    expect(g.seconds).toBeCloseTo(2.1, 2);
    expect(g.span).not.toBeNull();
    expect(g.span![0]).toBeGreaterThan(0.35);
    expect(g.span![0]).toBeLessThan(0.45);
    expect(g.span![1]).toBeGreaterThan(1.55);
    expect(g.span![1]).toBeLessThan(1.7);
    const st = g.points.flatMap((p) => (p.st === null ? [] : [p.st]));
    expect(st.length).toBeGreaterThan(40);
    expect(st[st.length - 1] - st[0]).toBeGreaterThan(2); // +20 % is about +3.2 semitones
    expect(g.points.filter((p) => p.t < 0.3).every((p) => p.st === null)).toBe(true);
  });

  it('a silent take has no span and no pitch', () => {
    const g = analyseTake(take(1, 0, 0), SR);
    expect(g.span).toBeNull();
    expect(g.voiced).toBe(0);
    expect(speechSpan([])).toBeNull();
  });
});

describe('EndDetector', () => {
  const run = (frames: [number, number][]) => {
    const d = new EndDetector({ quietS: 1.4, minSpeechS: 0.3, maxS: 12 });
    const out: string[] = [];
    for (const [db, n] of frames) for (let i = 0; i < n; i++) out.push(d.feed(db, 0.05));
    return out;
  };

  it('stops after 1.4 s of quiet that follows speech', () => {
    const stopAt = run([[-70, 10], [-25, 20], [-68, 40]]).indexOf('stop');
    expect(stopAt).toBeGreaterThan(30 + 26);
    expect(stopAt).toBeLessThan(30 + 30);
  });

  it('never stops on room noise alone, and a pause inside the sentence is not the end', () => {
    expect(run([[-70, 200]]).includes('stop')).toBe(false);
    expect(run([[-70, 10], [-25, 10], [-68, 20], [-25, 10]]).includes('stop')).toBe(false);
  });

  it('a quiet voice in a quiet room still counts as speech', () => {
    expect(run([[-80, 10], [-58, 10], [-79, 40]]).includes('stop')).toBe(true);
  });

  it('stops at the maximum length', () => {
    expect(run([[-25, 300]])).toContain('max');
  });
});
