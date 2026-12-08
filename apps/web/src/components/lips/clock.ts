import { audioContext } from '../../audio/engine';

type Frame = (t: number) => void;

/**
 * One playback clock for one or more 2D mouths (a viewer, or two mouths compared side by side).
 *
 * - One requestAnimationFrame loop, only while playing. Every frame calls the subscribers with the track time; they
 *   evaluate their own track and write SVG attributes directly (no React render per frame, no layout reads).
 * - Pauses itself when every observed stage scrolls out of view or the page is hidden.
 * - With a sound attached, time follows the AudioContext clock so the mouth stays on the sound.
 * - `frameMs` keeps a running average of the subscribers' cost per frame (evaluate + geometry + attribute writes).
 */
export class LipClock {
  t = 0;
  duration = 1;
  playing = false;
  loop = false;
  frameMs = 0;
  frameMax = 0;
  frames = 0;
  onEnd: (() => void) | null = null;
  private subs = new Set<Frame>();
  private stateSubs = new Set<() => void>();
  private raf = 0;
  private last = 0;
  private audio: { buf: AudioBuffer; at: number } | null = null;
  private src: AudioBufferSourceNode | null = null;
  private ctx0 = 0;
  private t0 = 0;
  private io: IntersectionObserver | null = null;
  private seen = new Map<Element, boolean>();

  constructor(duration = 1) {
    this.duration = duration;
  }

  subscribe(fn: Frame): () => void {
    this.subs.add(fn);
    fn(this.t);
    return () => {
      this.subs.delete(fn);
    };
  }

  /** for useSyncExternalStore: fires on play/pause/loop changes, never per frame */
  onState = (fn: () => void) => {
    this.stateSubs.add(fn);
    return () => {
      this.stateSubs.delete(fn);
    };
  };
  isPlaying = () => this.playing;
  isLooping = () => this.loop;

  private notify() {
    for (const fn of this.stateSubs) fn();
  }

  emit() {
    const a = performance.now();
    for (const fn of this.subs) fn(this.t);
    const cost = performance.now() - a;
    if (this.playing) {
      this.frames++;
      this.frameMs = this.frames === 1 ? cost : this.frameMs * 0.95 + cost * 0.05;
      if (this.frames > 3) this.frameMax = Math.max(this.frameMax, cost);
      if (import.meta.env.DEV) (globalThis as { __lipsFrame?: object }).__lipsFrame = { avg: this.frameMs, max: this.frameMax, frames: this.frames };
    }
  }

  setDuration(d: number) {
    this.duration = Math.max(0.05, d);
    if (this.t > this.duration) this.t = this.duration;
    this.emit();
  }

  /** sound that starts at track time `at` (null = silent) */
  setAudio(a: { buf: AudioBuffer; at: number } | null) {
    this.stopAudio();
    this.audio = a;
  }

  setLoop(on: boolean) {
    this.loop = on;
    this.notify();
  }

  play() {
    if (this.playing) return;
    if (this.t >= this.duration - 1e-3) this.t = 0;
    this.playing = true;
    this.last = performance.now();
    this.startAudio();
    this.raf = requestAnimationFrame(this.tick);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.notify();
  }

  /** from the beginning */
  restart() {
    this.pause();
    this.t = 0;
    this.emit();
    this.play();
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.stopAudio();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.notify();
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  seek(t: number) {
    const was = this.playing;
    if (was) this.pause();
    this.t = Math.min(this.duration, Math.max(0, t));
    this.emit();
    if (was) this.play();
  }

  private startAudio() {
    const a = this.audio;
    if (!a) return;
    const ctx = audioContext();
    if (ctx.state !== 'running') return; // not unlocked by a gesture yet: the mouth plays alone
    const offset = this.t - a.at;
    if (offset >= a.buf.duration) return;
    const src = ctx.createBufferSource();
    src.buffer = a.buf;
    src.connect(ctx.destination);
    const when = ctx.currentTime + 0.03;
    if (offset >= 0) src.start(when, offset);
    else src.start(when - offset);
    this.src = src;
    this.ctx0 = when;
    this.t0 = this.t;
  }

  private stopAudio() {
    if (!this.src) return;
    try {
      this.src.stop();
    } catch {
      /* already ended */
    }
    this.src.disconnect();
    this.src = null;
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    let t: number;
    if (this.src) t = this.t0 + Math.max(0, audioContext().currentTime - this.ctx0);
    else t = this.t + Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (t >= this.duration) {
      if (this.loop) {
        this.stopAudio();
        this.t = 0;
        this.startAudio();
        this.emit();
        return;
      }
      this.t = this.duration;
      this.emit();
      this.pause();
      this.onEnd?.();
      return;
    }
    this.t = t;
    this.emit();
  };

  /** Pause when none of the observed elements is on screen. */
  observe(el: Element): () => void {
    if (typeof IntersectionObserver === 'undefined') return () => undefined;
    this.io ??= new IntersectionObserver((entries) => {
      for (const e of entries) this.seen.set(e.target, e.isIntersecting);
      if (this.playing && ![...this.seen.values()].some(Boolean)) this.pause();
    });
    this.seen.set(el, true);
    this.io.observe(el);
    return () => {
      this.io?.unobserve(el);
      this.seen.delete(el);
    };
  }

  private onVisibility = () => {
    if (document.hidden) this.pause();
  };

  /** Stop and let go of observers. Safe to keep using afterwards (React StrictMode remounts). */
  dispose() {
    this.pause();
    this.io?.disconnect();
    this.io = null;
    this.seen.clear();
  }
}
