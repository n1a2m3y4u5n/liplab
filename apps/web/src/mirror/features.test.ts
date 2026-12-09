import { describe, expect, it } from 'vitest';
import { CALIBRATION, Calibrator, LM, Smoother, rawOf, shapeOf, turnedAway, type Pt, type Raw } from './features';

/** A synthetic 478-point mesh: eyes 60 px apart, a mouth `w` wide with the inner lips `gap` apart, nose turned by `yaw` px. */
function mesh({ w = 50, gap = 2, yaw = 0, scale = 1, rot = 0, cx = 320, cy = 240 } = {}): Pt[] {
  const pts: Pt[] = Array.from({ length: 478 }, () => ({ x: 0, y: 0, z: 0 }));
  const set = (i: number, x: number, y: number, z = 0) => (pts[i] = { x, y, z });
  set(LM.eyeAOut, -40, -60);
  set(LM.eyeAIn, -20, -60);
  set(LM.eyeBIn, 20, -60);
  set(LM.eyeBOut, 40, -60);
  set(LM.nose, yaw, -20, -10);
  set(LM.chin, 0, 60);
  set(LM.cornerA, -w / 2, 20);
  set(LM.cornerB, w / 2, 20);
  set(LM.upperInner, 0, 20 - gap / 2);
  set(LM.lowerInner, 0, 20 + gap / 2);
  set(LM.upperOuter, 0, 12);
  set(LM.lowerOuter, 0, 30);
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return pts.map((p) => ({ x: cx + scale * (c * p.x - s * p.y), y: cy + scale * (s * p.x + c * p.y), z: scale * p.z }));
}

const raw = (o: Partial<Raw> = {}): Raw => ({ gap: 0.03, width: 0.85, height: 0.4, jaw: 0.01, pucker: 0.1, funnel: 0, spreadBs: 0, press: 0, yaw: 0, pitch: 0.5, iodPx: 60, ...o });

describe('rawOf', () => {
  it('measures the mouth in inter-ocular distances', () => {
    const r = rawOf(mesh({ w: 51, gap: 6 }), { jawOpen: 0.3, mouthPucker: 0.2, mouthSmileLeft: 0.4, mouthSmileRight: 0.2 })!;
    expect(r.iodPx).toBeCloseTo(60);
    expect(r.width).toBeCloseTo(51 / 60);
    expect(r.gap).toBeCloseTo(6 / 60);
    expect(r.jaw).toBe(0.3);
    expect(r.pucker).toBe(0.2);
    expect(r.spreadBs).toBeCloseTo(0.15);
  });

  it('does not change with distance to the camera or a tilted head', () => {
    const a = rawOf(mesh({ gap: 8 }), {})!;
    const far = rawOf(mesh({ gap: 8, scale: 0.5 }), {})!;
    const tilted = rawOf(mesh({ gap: 8, rot: 0.35 }), {})!;
    for (const k of ['gap', 'width', 'height', 'yaw', 'pitch'] as const) {
      expect(far[k]).toBeCloseTo(a[k], 6);
      expect(tilted[k]).toBeCloseTo(a[k], 6);
    }
  });

  it('reports a turned or nodding head as signed nose offsets', () => {
    expect(rawOf(mesh(), {})!.pitch).toBeCloseTo(40 / 60);
    expect(rawOf(mesh({ yaw: 18 }), {})!.yaw).toBeCloseTo(0.3);
    expect(rawOf(mesh({ yaw: -18 }), {})!.yaw).toBeCloseTo(-0.3);
    expect(turnedAway(raw({ yaw: 0.3 }), raw())).toBe(true);
    expect(turnedAway(raw({ pitch: 0.6 }), raw())).toBe(true);
    expect(turnedAway(raw({ yaw: 0.1, pitch: 0.53 }), raw())).toBe(false);
  });

  it('refuses faces too small to measure', () => {
    expect(rawOf(mesh({ scale: 0.1 }), {})).toBeNull();
  });
});

describe('Smoother', () => {
  it('settles at the same speed whatever the frame rate', () => {
    const at = (fps: number) => {
      const s = new Smoother<'v'>(60);
      s.push({ v: 0 }, 0);
      let out = 0;
      for (let t = 1000 / fps; t <= 120 + 1e-6; t += 1000 / fps) out = s.push({ v: 1 }, t).v;
      return out;
    };
    // 120 ms = 3 frames at 25 fps, 6 at 50 fps: both reach 1 − e^(−120/60)
    expect(at(25)).toBeCloseTo(1 - Math.exp(-2), 5);
    expect(at(50)).toBeCloseTo(at(25), 5);
  });

  it('starts over after a gap (face lost)', () => {
    const s = new Smoother<'v'>(60);
    s.push({ v: 0 }, 0);
    expect(s.push({ v: 1 }, 900).v).toBe(1);
  });
});

describe('Calibrator', () => {
  const feed = (c: Calibrator, f: (i: number) => Raw | null, ms = 2400, fps = 30) => {
    let last = c.push(f(0), 0);
    for (let t = 1000 / fps, i = 1; t <= ms; t += 1000 / fps, i++) {
      last = c.push(f(i), t);
      if (last.state !== 'collecting') return last;
    }
    return last;
  };

  it('takes the median of 2 s of a still, closed mouth', () => {
    const st = feed(new Calibrator(), (i) => raw({ gap: 0.03 + (i % 3) * 0.002, width: 0.85 + (i % 2) * 0.004 }));
    expect(st.state).toBe('done');
    if (st.state !== 'done') return;
    expect(st.baseline.gap).toBeCloseTo(0.032, 3);
    expect(st.baseline.width).toBeGreaterThanOrEqual(0.85);
    expect(st.baseline.width).toBeLessThanOrEqual(0.854);
  });

  it('restarts when the mouth moves, is open, or the face is tiny', () => {
    expect(feed(new Calibrator(), (i) => raw({ gap: i % 2 ? 0.03 : 0.15 }))).toEqual({ state: 'retry', reason: 'moving' });
    expect(feed(new Calibrator(), () => raw({ gap: 0.14 }))).toEqual({ state: 'retry', reason: 'open' });
    expect(feed(new Calibrator(), () => raw({ iodPx: 20 }))).toEqual({ state: 'retry', reason: 'small' });
    expect(feed(new Calibrator(), () => raw({ yaw: 0.3 }))).toEqual({ state: 'retry', reason: 'turned' });
  });

  it('does not count frames without a face', () => {
    const c = new Calibrator();
    for (let t = 0; t < 3000; t += 33) expect(c.push(null, t).state).toBe('collecting');
    const st = feed(c, () => raw(), CALIBRATION.ms + 200);
    expect(st.state).toBe('done');
  });

  it('waits for enough frames on a slow camera', () => {
    const st = feed(new Calibrator(), () => raw(), 2100, 4);
    expect(st.state).toBe('collecting');
  });
});

describe('shapeOf', () => {
  it('is relative to the resting face', () => {
    const rest = raw({ gap: 0.03, width: 0.8, pucker: 0.15, funnel: 0.01 });
    expect(shapeOf(rest, rest)).toEqual({ open: 0, spread: 0, round: 0 });
    const s = shapeOf(raw({ gap: 0.21, width: 0.88, pucker: 0.9, funnel: 0.1 }), rest);
    expect(s.open).toBeCloseTo(0.18);
    expect(s.spread).toBeCloseTo(0.1);
    expect(s.round).toBeCloseTo(0.84);
  });
});
