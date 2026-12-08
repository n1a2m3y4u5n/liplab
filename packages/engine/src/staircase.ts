/**
 * Staircases (05-architecture 5.2). All functions are pure: state in, state out. Python: staircase.py.
 *
 * - `updown`: transformed n-down-1-up on a discrete level (AX contrast level 1-6, choice count 2-4); 3-down-1-up
 *   converges near 79.4 %. Higher level = harder.
 * - `weightedSnr`: Kaernbach weighted up-down on SNR, dSNR = up*(1-s) - down*s (s = proportion of words correct).
 * - `testNextSnr` / `testSrt`: the old app's TEST_STAIR (1-up-1-down 50 %, +10 dB start, 4 -> 2 dB, 20 sentences).
 * - `speed`: 0.8 / 1.0 / 1.25x, move up after 10 of the last 12 correct.
 */
import { pyRound } from './pyround.ts';

export const SNR_LO = -10.0;
export const SNR_HI = 25.0;
/** (down, up) before two reversals */
export const SNR_BIG = [1.0, 4.0] as const;
export const SNR_SMALL = [0.5, 2.0] as const;
export const SNR_BIG_REVERSALS = 2;
export const RATES = [0.8, 1.0, 1.25] as const;

const round4 = (x: number) => pyRound(x + 0.0, 4);
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

// ---- discrete n-down-1-up --------------------------------------------------------------------------------------
export type UpDownState = {
  level: number;
  streak: number;
  /** +1 harder, -1 easier, 0 none yet */
  lastDir: number;
  reversals: number;
  trials: number;
};

export const initialUpDown = (level: number): UpDownState => ({ level, streak: 0, lastDir: 0, reversals: 0, trials: 0 });

export function updown(s: UpDownState, correct: boolean, lo: number, hi: number, nDown = 3): UpDownState {
  let streak: number;
  let direction: number;
  if (correct) {
    streak = s.streak + 1;
    if (streak < nDown) return { ...s, streak, trials: s.trials + 1 };
    direction = 1;
    streak = 0;
  } else {
    direction = -1;
    streak = 0;
  }
  const reversals = s.reversals + (s.lastDir !== 0 && direction !== s.lastDir ? 1 : 0);
  return { level: clamp(s.level + direction, lo, hi), streak, lastDir: direction, reversals, trials: s.trials + 1 };
}

// ---- weighted up-down on SNR -----------------------------------------------------------------------------------
export type SnrState = {
  level: number;
  /** step-size phase; reset at each session start */
  sessionReversals: number;
  /** -1 harder (SNR down), +1 easier */
  lastDir: number;
  trials: number;
  /** all-time, newest last (kept to 12) */
  reversalLevels: readonly number[];
  /** last 8 presented levels */
  recentLevels: readonly number[];
};

export const initialSnr = (level: number): SnrState => ({
  level, sessionReversals: 0, lastDir: 0, trials: 0, reversalLevels: [], recentLevels: [],
});

export function weightedSnr(s: SnrState, proportion: number): SnrState {
  const prop = clamp(proportion, 0, 1);
  const [down, up] = s.sessionReversals < SNR_BIG_REVERSALS ? SNR_BIG : SNR_SMALL;
  const delta = up * (1 - prop) - down * prop;
  const direction = Math.abs(delta) < 1e-12 ? 0 : delta > 0 ? 1 : -1;
  let sessionReversals = s.sessionReversals;
  let reversalLevels = s.reversalLevels;
  if (direction && s.lastDir && direction !== s.lastDir) {
    sessionReversals += 1;
    reversalLevels = [...reversalLevels, s.level].slice(-12);
  }
  return {
    level: round4(clamp(s.level + delta, SNR_LO, SNR_HI)),
    sessionReversals,
    lastDir: direction || s.lastDir,
    trials: s.trials + 1,
    reversalLevels,
    recentLevels: [...s.recentLevels, s.level].slice(-8),
  };
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Mean of the last 6 reversal levels once there are 4; else mean of the last 8 levels; else unknown. */
export function snrThreshold(s: SnrState): number | null {
  if (s.reversalLevels.length >= 4) return round4(mean(s.reversalLevels.slice(-6)));
  if (s.recentLevels.length >= 8) return round4(mean(s.recentLevels));
  return null;
}

/** New sessions start 2 dB easier than the last estimate (plus any effort offset). */
export function snrSessionStart(threshold: number | null, fallback: number, offsetDb = 0): number {
  const base = threshold === null ? fallback : threshold + 2.0;
  return round4(clamp(base + offsetDb, SNR_LO, SNR_HI));
}

// ---- TEST_STAIR (ported from the old app, transfer/threshold check) -------------------------------------------
export type TestStairConfig = { start: number; big: number; small: number; big_trials: number; lo: number; hi: number; n_test: number };
export const TEST_STAIR: TestStairConfig = { start: 10.0, big: 4.0, small: 2.0, big_trials: 4, lo: -10.0, hi: 25.0, n_test: 20 };

/** A trial is (SNR, correct); `null` (exactly half the words) keeps the SNR. */
export type StairTrial = readonly [snr: number, correct: boolean | null];

export function testNextSnr(trials: readonly StairTrial[], nPractice = 0, cfg: TestStairConfig = TEST_STAIR): number {
  let snr = cfg.start;
  trials.forEach(([level, ok], k) => {
    const step = nPractice ? (k < nPractice ? cfg.big : cfg.small) : k < cfg.big_trials ? cfg.big : cfg.small;
    if (ok === null) {
      snr = level;
      return;
    }
    snr = Math.min(cfg.hi, Math.max(cfg.lo, level + (ok ? -step : step)));
  });
  return pyRound(snr, 1);
}

/** Threshold = mean SNR of test sentences 5-20 and the would-be 21st. Needs all 20 test sentences. */
export function testSrt(trials: readonly StairTrial[], nPractice = 0, cfg: TestStairConfig = TEST_STAIR): number | null {
  const test = trials.slice(nPractice);
  if (test.length < cfg.n_test) return null;
  const xs = test.slice(4, cfg.n_test).map(([s]) => s);
  xs.push(testNextSnr(trials.slice(0, nPractice + cfg.n_test), nPractice, cfg));
  return pyRound(mean(xs), 1);
}

// ---- speed -----------------------------------------------------------------------------------------------------
export type SpeedState = { index: number; window: readonly boolean[] };
export const initialSpeed = (): SpeedState => ({ index: 1, window: [] });

export function speed(s: SpeedState, correct: boolean): SpeedState {
  const win = [...s.window, Boolean(correct)].slice(-12);
  if (win.length === 12 && win.filter(Boolean).length >= 10 && s.index < RATES.length - 1) {
    return { index: s.index + 1, window: [] };
  }
  return { index: s.index, window: win };
}

export const speedRate = (s: SpeedState): number => RATES[s.index] ?? 1.0;
