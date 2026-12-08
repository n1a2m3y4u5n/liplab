import { useEffect, useRef } from 'react';
import { emptyParams, evaluate, type Track } from '@liplab/avatar-motion';
import { HeadScene, type Camera3D } from './scene';
import css from './Head3D.module.css';

/** What drives the head: the lesson's LipClock (or anything with the same shape, e.g. the lab player). */
export type Head3DClock = {
  subscribe(fn: (t: number) => void): () => void;
  readonly playing: boolean;
  /** current track time (drawn right away when the head mounts or the track changes) */
  readonly t: number;
};
export type Head3DStatus = 'ready' | 'nowebgl' | 'error';

type Props = {
  clock: Head3DClock;
  track: Track;
  camera: Camera3D;
  /** reduced motion: speech moves, idle sway and camera moves do not */
  calm: boolean;
  onStatus?: (s: Head3DStatus) => void;
};

const isDark = (el: Element) => {
  const v = getComputedStyle(el).getPropertyValue('--paper').trim();
  const m = /^#([0-9a-f]{6})$/i.exec(v);
  if (!m) return false;
  const n = parseInt(m[1]!, 16);
  return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 < 110;
};

/**
 * The procedural 3D head on a canvas, following a clock: every tick evaluates the track and draws once (no render loop
 * of its own; a paused clock costs nothing). Lazy-loaded with three.js.
 */
export default function Head3D({ clock, track, camera, calm, onStatus }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<HeadScene | null>(null);
  const kick = useRef<() => void>(() => undefined);
  const calmRef = useRef(calm);
  calmRef.current = calm;
  const camRef = useRef(camera);
  camRef.current = camera;
  const statusRef = useRef(onStatus);
  statusRef.current = onStatus;

  // the scene lives as long as the canvas
  useEffect(() => {
    const canvas = canvasRef.current!;
    let scene: HeadScene;
    try {
      scene = new HeadScene(canvas);
    } catch {
      statusRef.current?.('nowebgl');
      return;
    }
    sceneRef.current = scene;
    scene.setCamera(camRef.current, false);
    let raf = 0;
    const draw = (now: number) => {
      raf = 0;
      const moving = scene.step(now);
      scene.render();
      if (moving) schedule();
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    kick.current = schedule;
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      scene.setSize(Math.max(1, r.width), Math.max(1, r.height), Math.min(window.devicePixelRatio || 1, 2));
      schedule();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();
    // follow the page theme (system dark mode or the app's own setting)
    const theme = () => {
      scene.setTheme(isDark(canvas));
      schedule();
    };
    theme();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', theme);
    const mo = new MutationObserver(theme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-contrast'] });
    const lost = (e: Event) => {
      e.preventDefault();
      statusRef.current?.('error');
    };
    canvas.addEventListener('webglcontextlost', lost);
    statusRef.current?.('ready');
    if (import.meta.env.DEV) (globalThis as { __head3d?: unknown }).__head3d = { scene, stats: scene.model.stats };
    return () => {
      cancelAnimationFrame(raf);
      kick.current = () => undefined;
      ro.disconnect();
      mo.disconnect();
      mq.removeEventListener('change', theme);
      canvas.removeEventListener('webglcontextlost', lost);
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // every clock tick: evaluate and draw (inside the clock's own frame while playing, coalesced when paused)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const out = emptyParams();
    const frame = (t: number) => {
      evaluate(track, Math.min(t, track.duration), out);
      scene.apply(out, calmRef.current);
      if (clock.playing) {
        const moving = scene.step(performance.now());
        scene.render();
        if (moving) kick.current();
      } else kick.current();
    };
    frame(clock.t);
    return clock.subscribe(frame);
  }, [clock, track]);

  useEffect(() => {
    sceneRef.current?.setCamera(camera, !calmRef.current);
    kick.current();
  }, [camera]);

  return <canvas ref={canvasRef} className={css.canvas} aria-hidden />;
}
