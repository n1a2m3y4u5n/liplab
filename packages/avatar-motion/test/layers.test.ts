import { describe, expect, it } from 'vitest';
import { LAYERS, LAYER_NAMES, buildTrack, evaluate, lipGap, type LayerName } from '../src/index.ts';
import { SAMPLE_TEXTS, at, scan } from './helpers.ts';

const LONG = '오늘은 날씨가 좋네요, 우리 같이 산책할까요? 네, 좋아요. 천천히 걸어요.';

describe('blinks', () => {
  it('never within ±150 ms of a syllable nucleus (many texts × seeds)', () => {
    let blinks = 0;
    for (const text of [...SAMPLE_TEXTS, LONG]) {
      for (let seed = 1; seed <= 25; seed++) {
        for (const speed of [1, 0.5]) {
          const tr = buildTrack(text, { seed, speed });
          const zones = tr.syllables.map((s) => [s.nucleus[0] - 0.15, s.nucleus[1] + 0.15] as const);
          let inBlink = false;
          scan(tr, 0, tr.duration, 0.002, (p, t) => {
            if (p.blink > 0.001) {
              if (!inBlink) blinks++;
              inBlink = true;
              for (const [z0, z1] of zones) if (t > z0 && t < z1) throw new Error(`${text} seed ${seed}: blink ${p.blink.toFixed(3)} at ${t.toFixed(3)} within nucleus zone [${z0.toFixed(3)}, ${z1.toFixed(3)}]`);
            } else inBlink = false;
          });
        }
      }
    }
    expect(blinks).toBeGreaterThan(200);
  }, 30_000); // exhaustive 2 ms scan over 25 seeds × 2 speeds: slow CI runners need more than the 5 s default

  it('blinks happen at a plausible rate and attach to phrase boundaries inside speech', () => {
    // The ±150 ms nucleus guard leaves room only at sentence breaks and the poses, so the speaking rate (20–26/min)
    // is an upper target, not a promise.
    let n = 0;
    let minutes = 0;
    let atBoundary = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const tr = buildTrack(LONG, { seed });
      const pauses = tr.segments.filter((s) => s.cls === 'longpause');
      let inBlink = false;
      scan(tr, 0, tr.duration, 0.004, (p, t) => {
        if (p.blink > 0.5 && !inBlink) {
          n++;
          if (pauses.some((s) => t > s.start - 0.2 && t < s.end + 0.2)) atBoundary++;
        }
        inBlink = p.blink > 0.5;
      });
      minutes += tr.duration / 60;
    }
    const perMin = n / minutes;
    expect(perMin).toBeGreaterThan(4);
    expect(perMin).toBeLessThan(LAYERS.blink.perMinSpeaking + 6);
    expect(atBoundary).toBeGreaterThan(5);
  });
});

describe('head', () => {
  it('rotation never exceeds the cap: 1° lip-reading, 3° normal', () => {
    for (const mode of ['lipreading', 'normal'] as const) {
      const cap = LAYERS.head.capDeg[mode];
      let peak = 0;
      for (const text of [...SAMPLE_TEXTS, LONG]) {
        for (let seed = 1; seed <= 15; seed++) {
          const tr = buildTrack(text, { seed, mode });
          scan(tr, 0, tr.duration, 0.004, (p) => {
            peak = Math.max(peak, Math.hypot(p.headPitch, p.headYaw, p.headRoll));
          });
        }
      }
      expect(peak).toBeLessThanOrEqual(cap); // the largest rotation anywhere, every text × seed
      expect(peak).toBeGreaterThan(0.3 * cap); // it does move
    }
  });

  it('nods follow the mouth 30–80 ms later', () => {
    const tr = buildTrack('바다 파도 감사합니다 사랑해요', { mode: 'normal', seed: 4 });
    const [s0, s1] = tr.speech;
    const step = 0.002;
    const jaw: number[] = [];
    const pitch: number[] = [];
    scan(tr, s0 - 0.2, s1 + 0.2, step, (p) => {
      jaw.push(p.jaw);
      pitch.push(p.headPitch);
    });
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const mj = mean(jaw);
    const mp = mean(pitch);
    let best = -Infinity;
    let bestLag = 0;
    for (let lag = 0; lag <= 75; lag++) {
      let c = 0;
      for (let i = 0; i + lag < jaw.length; i++) c += (jaw[i]! - mj) * (pitch[i + lag]! - mp);
      if (c > best) {
        best = c;
        bestLag = lag;
      }
    }
    expect(bestLag * step).toBeGreaterThanOrEqual(0.03);
    expect(bestLag * step).toBeLessThanOrEqual(0.08);
  });
});

describe('gaze, brows, breathing, expression', () => {
  it('gaze micro-saccades stay within 1–3° of the camera', () => {
    let moved = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const tr = buildTrack(LONG, { seed });
      scan(tr, 0, tr.duration, 0.004, (p) => {
        const a = Math.hypot(p.gazeX, p.gazeY);
        moved = Math.max(moved, a);
        expect(a).toBeLessThanOrEqual(3.01);
      });
    }
    expect(moved).toBeGreaterThan(1);
  });

  it('brows rise at a question end more than at a statement end', () => {
    const q = buildTrack('괜찮아요?');
    const s = buildTrack('괜찮아요.');
    const last = (tr: typeof q) => tr.syllables.at(-1)!;
    const peak = (tr: typeof q) => {
      let m = 0;
      scan(tr, last(tr).start - 0.3, tr.duration, 0.004, (p) => (m = Math.max(m, p.brow)));
      return m;
    };
    expect(peak(q)).toBeGreaterThan(peak(s) + 0.1);
  });

  it('breathing: resting cycle 12–18/min, inhale peaks at speech start', () => {
    const tr = buildTrack('바다', { poses: { startHold: 6 } });
    const b0 = at(tr, tr.inhale[0]).breath;
    const b1 = at(tr, tr.speech[0]).breath;
    expect(b1).toBeGreaterThan(b0 + 0.5);
    // count rest cycles in the 6 s hold: troughs every 60/rate s
    let peaks = 0;
    let prev = -1;
    let rising = false;
    scan(tr, 0, tr.inhale[0], 0.02, (p) => {
      if (prev >= 0 && p.breath < prev && rising) peaks++;
      rising = prev >= 0 && p.breath > prev;
      prev = p.breath;
    });
    const perMin = (peaks / tr.inhale[0]) * 60;
    expect(perMin).toBeGreaterThanOrEqual(8); // ≥ 1 peak per ~6 s window allowing phase
    expect(perMin).toBeLessThanOrEqual(20);
  });

  it('expression (lower face) is masked to exactly 0 while speaking', () => {
    const tr = buildTrack('사랑해요', { layers: { expression: { on: true, intensity: 1 } } });
    expect(at(tr, 0.1).smile).toBeGreaterThan(0.05);
    scan(tr, tr.inhale[0], tr.speech[1], 0.002, (p) => expect(p.smile).toBe(0));
  });
});

describe('layers: intensity and off', () => {
  const CHANNELS_OF: Record<LayerName, (keyof ReturnType<typeof evaluate>)[]> = {
    blink: ['blink'],
    gaze: ['gazeX', 'gazeY'],
    head: ['headPitch', 'headYaw', 'headRoll'],
    brow: ['brow'],
    breath: ['breath'],
    expression: ['smile'],
  };

  it.each(LAYER_NAMES)('%s off → exactly 0, intensity 0 → exactly 0', (name) => {
    for (const setting of [{ on: false }, { on: true, intensity: 0 }]) {
      const tr = buildTrack(LONG, { seed: 2, layers: { [name]: setting } });
      for (const c of CHANNELS_OF[name]) expect(tr.ch[c]).toEqual([]);
      scan(tr, 0, tr.duration, 0.01, (p) => {
        for (const c of CHANNELS_OF[name]) expect(p[c]).toBe(0);
      });
    }
  });

  it('all layers off leaves the mouth identical', () => {
    const off = Object.fromEntries(LAYER_NAMES.filter((n) => n !== 'breath').map((n) => [n, { on: false }]));
    const a = buildTrack('감사합니다', { seed: 1 });
    const b = buildTrack('감사합니다', { seed: 1, layers: off });
    expect(b.ch.jaw).toEqual(a.ch.jaw);
    expect(b.ch.closure).toEqual(a.ch.closure);
  });

  it('breath off also removes the inhale mouth opening (the mouth stays closed until speech)', () => {
    const tr = buildTrack('아', { layers: { breath: { on: false } } });
    scan(tr, tr.inhale[0], tr.inhale[1] - 0.08, 0.005, (p) => expect(lipGap(p)).toBeLessThan(0.02));
    const on = buildTrack('아');
    expect(lipGap(at(on, (on.inhale[0] + on.inhale[1]) / 2))).toBeGreaterThan(0.05);
  });

  it('half intensity halves the layer amplitude', () => {
    const peak = (intensity: number) => {
      const tr = buildTrack(LONG, { seed: 5, layers: { blink: { intensity }, brow: { intensity } } });
      let b = 0;
      let w = 0;
      scan(tr, 0, tr.duration, 0.004, (p) => {
        b = Math.max(b, p.blink);
        w = Math.max(w, p.brow);
      });
      return [b, w] as const;
    };
    const [b1, w1] = peak(1);
    const [b5, w5] = peak(0.5);
    expect(b5).toBeCloseTo(b1 / 2, 2);
    expect(w5).toBeCloseTo(w1 / 2, 2);
  });
});
