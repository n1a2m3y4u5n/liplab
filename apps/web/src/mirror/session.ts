/**
 * The mirror's per-frame loop as plain logic (no camera, no React): measurements in, what the screen shows out.
 * The screen feeds it live frames; the validation (ml/mouth-mirror/analyse.ts) and the tests feed it recorded or
 * synthetic ones, so all three run exactly the same calibration, smoothing, attempt cutting and comparison.
 */
import { Calibrator, Smoother, shapeOf, turnedAway, type Baseline, type Raw, type Shape } from './features';
import { AttemptDetector, analyseAttempt, type SyllableResult } from './compare';
import type { Plan } from './targets';

export type CalRetry = 'moving' | 'open' | 'small' | 'turned';

export type Tick = {
  phase: 'calibrating' | 'live';
  /** calibration progress 0..1 */
  progress: number;
  /** why the last calibration restarted (cleared when one succeeds) */
  retry: CalRetry | null;
  face: boolean;
  /** smoothed shape relative to the calibrated rest (live phase, face found) */
  shape: Shape | null;
  /** the head is turned well away from where it was at calibration */
  turned: boolean;
  attempting: boolean;
  /** set on the frame an attempt finishes: per-syllable results, or null when the mouth barely moved */
  finished?: { results: SyllableResult[] | null };
};

/** A face lost for longer than this cancels a running attempt (ms). */
const LOST_MS = 400;

export class MirrorSession {
  private cal = new Calibrator();
  private smooth = new Smoother<keyof Shape>(60);
  private detector = new AttemptDetector();
  private baseline: Baseline | null = null;
  private retry: CalRetry | null = null;
  private progress = 0;
  private lastFace = -Infinity;
  private plan: Plan;
  constructor(plan: Plan) {
    this.plan = plan;
  }

  get calibrated() {
    return this.baseline !== null;
  }
  get rest(): Baseline | null {
    return this.baseline;
  }

  setPlan(plan: Plan) {
    this.plan = plan;
    this.detector.reset();
  }

  recalibrate() {
    this.baseline = null;
    this.retry = null;
    this.progress = 0;
    this.cal.reset();
    this.smooth.reset();
    this.detector.reset();
  }

  push(raw: Raw | null, tMs: number): Tick {
    if (raw) this.lastFace = tMs;
    const face = raw !== null;
    if (!this.baseline) {
      const st = this.cal.push(raw, tMs);
      if (st.state === 'collecting') this.progress = st.progress;
      else if (st.state === 'retry') {
        this.retry = st.reason;
        this.progress = 0;
      } else {
        this.baseline = st.baseline;
        this.retry = null;
        this.progress = 1;
      }
      return { phase: this.baseline ? 'live' : 'calibrating', progress: this.progress, retry: this.retry, face, shape: null, turned: false, attempting: false };
    }
    if (!raw) {
      if (this.detector.active && tMs - this.lastFace > LOST_MS) this.detector.reset();
      return { phase: 'live', progress: 1, retry: null, face, shape: null, turned: false, attempting: this.detector.active };
    }
    const instant = shapeOf(raw, this.baseline);
    const shape = this.smooth.push(instant, tMs);
    const turned = turnedAway(raw, this.baseline);
    // a turned or nodding head measures poorly: no attempt starts, a running one is dropped (no cue from bad frames)
    if (turned) this.detector.reset();
    const done = turned ? null : this.detector.push({ t: tMs, shape, openRaw: instant.open, inst: instant });
    const tick: Tick = { phase: 'live', progress: 1, retry: null, face, shape, turned, attempting: this.detector.active };
    if (done) tick.finished = { results: analyseAttempt(done, this.plan) };
    return tick;
  }
}

