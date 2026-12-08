import { emptyParams, evaluate, syllableAt, type Params, type Track } from '@liplab/avatar-motion';

export type Repeat = 'once' | 'all' | 'syllable';
export type Frame = { t: number; p: Params };
type Listener = (f: Frame) => void;

/**
 * Playback clock for the avatar lab. One requestAnimationFrame loop while playing; every frame evaluates the track once
 * and hands the same Params object to every subscriber (stage, curves, transport). Paused seeks emit one frame.
 */
export class Player {
  track: Track;
  t = 0;
  playing = false;
  repeat: Repeat = 'once';
  /** syllable looped in 'syllable' repeat mode */
  loopSyl = 0;
  private readonly out = emptyParams();
  private readonly subs = new Set<Listener>();
  private readonly stateSubs = new Set<() => void>();
  private raf = 0;
  private last = 0;

  constructor(track: Track) {
    this.track = track;
  }

  subscribe(fn: Listener): () => void {
    this.subs.add(fn);
    fn(this.frame());
    return () => this.subs.delete(fn);
  }

  /** For useSyncExternalStore: fires when playing / repeat / track change (not every frame). */
  onState = (fn: () => void): (() => void) => {
    this.stateSubs.add(fn);
    return () => this.stateSubs.delete(fn);
  };
  isPlaying = () => this.playing;

  private frame(): Frame {
    evaluate(this.track, this.t, this.out);
    return { t: this.t, p: this.out };
  }

  private emit() {
    const f = this.frame();
    for (const fn of this.subs) fn(f);
  }

  private notify() {
    for (const fn of this.stateSubs) fn();
  }

  /** Loop window for the current repeat mode. */
  window(): [number, number] {
    const tr = this.track;
    if (this.repeat === 'syllable' && tr.syllables.length) {
      const s = tr.syllables[Math.min(this.loopSyl, tr.syllables.length - 1)]!;
      return [Math.max(0, s.start - 0.15), Math.min(tr.duration, s.end + 0.15)];
    }
    return [0, tr.duration];
  }

  setTrack(track: Track) {
    const rel = this.track.duration ? this.t / this.track.duration : 0;
    this.track = track;
    this.t = Math.min(track.duration, rel * track.duration);
    if (this.loopSyl >= track.syllables.length) this.loopSyl = 0;
    this.emit();
    this.notify();
  }

  setRepeat(r: Repeat) {
    this.repeat = r;
    if (r === 'syllable') {
      const k = syllableAt(this.track, this.t);
      if (k >= 0) this.loopSyl = k;
    }
    this.notify();
  }

  play() {
    if (this.playing) return;
    const [a, b] = this.window();
    if (this.t >= b - 1e-3 || this.t < a - 1e-3) this.t = a;
    this.playing = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
    this.notify();
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.notify();
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  seek(t: number) {
    this.t = Math.min(this.track.duration, Math.max(0, t));
    this.emit();
  }

  /** Scrub by `dt` seconds (keyboard). */
  nudge(dt: number) {
    this.pause();
    this.seek(this.t + dt);
  }

  private tick = (now: number) => {
    // re-register first so subscribers that schedule their own rAF draw in the same frame order
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    let t = this.t + dt;
    const [a, b] = this.window();
    if (t >= b) {
      if (this.repeat === 'once') {
        this.t = b;
        this.emit();
        this.pause();
        return;
      }
      t = a + ((t - a) % Math.max(1e-3, b - a));
    }
    this.t = t;
    this.emit();
  };

  dispose() {
    cancelAnimationFrame(this.raf);
    this.subs.clear();
    this.stateSubs.clear();
  }
}
