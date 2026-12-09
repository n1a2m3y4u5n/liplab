import { useEffect, useRef, type MutableRefObject } from 'react';
import type { RigProfile } from '@liplab/avatar-motion';
import { HeadScene, type CameraName } from './headScene';
import type { Player } from './player';
import type { ModelResult } from './model';
import type { StageStats, StageStatus } from './stats';
import css from './AvatarLab.module.css';

type Props = {
  player: Player;
  model: Promise<ModelResult>;
  rig: RigProfile;
  camera: CameraName;
  calm: boolean;
  stats: MutableRefObject<StageStats>;
  onStatus: (s: StageStatus) => void;
};

/** three.js canvas. Lazy-loaded: three never reaches the entry chunk or other routes. */
export function Stage({ player, model, rig, camera, calm, stats, onStatus }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<HeadScene | null>(null);
  const cameraRef = useRef(camera);
  const calmRef = useRef(calm);
  cameraRef.current = camera;
  calmRef.current = calm;
  const kick = useRef<() => void>(() => undefined);

  useEffect(() => {
    const canvas = canvasRef.current!;
    let disposed = false;
    let scene: HeadScene;
    try {
      scene = new HeadScene(canvas, rig);
    } catch {
      onStatus({ kind: 'nowebgl' });
      return;
    }
    sceneRef.current = scene;
    let raf = 0;
    let ready = false;
    let frames = 0;
    let drawn = 0;
    let fpsT0 = performance.now();
    let lastDraw = 0;
    const st = stats.current;
    /** step the camera, render, keep the numbers; returns true while the camera is still moving */
    const render = (now: number): boolean => {
      const t0 = performance.now();
      const moving = scene.step(now);
      scene.render();
      const cost = performance.now() - t0;
      // the first frames with the model compile shaders and upload textures: keep them out of the running cost
      drawn++;
      if (drawn === 1) st.firstFrameMs = cost;
      else if (drawn > 3) st.frameMs = st.frameMs ? st.frameMs * 0.9 + (st.applyMs + cost) * 0.1 : st.applyMs + cost;
      // fps over continuous drawing only: an idle gap (paused, nothing moving) restarts the window
      if (now - lastDraw > 250) {
        frames = 0;
        fpsT0 = now;
      }
      lastDraw = now;
      frames++;
      if (now - fpsT0 >= 1000) {
        st.fps = Math.round(((frames - 1) * 1000) / (now - fpsT0));
        frames = 1;
        fpsT0 = now;
      }
      if (!st.firstFrameAt && ready) st.firstFrameAt = performance.now();
      return moving;
    };
    const draw = (now: number) => {
      raf = 0;
      if (render(now)) schedule();
    };
    const schedule = () => {
      if (!raf && ready) raf = requestAnimationFrame(draw);
    };
    kick.current = schedule;
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      scene.setSize(Math.max(1, r.width), Math.max(1, r.height), Math.min(window.devicePixelRatio || 1, 2));
      schedule();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const lost = (e: Event) => {
      e.preventDefault();
      onStatus({ kind: 'error', message: '그래픽 처리가 멈췄어요. 새로 불러오면 다시 그려요.' });
    };
    canvas.addEventListener('webglcontextlost', lost);
    let unsub: () => void = () => undefined;
    model.then(async (res) => {
      if (disposed) return;
      if (!res.ok) return onStatus({ kind: res.reason });
      try {
        const info = await scene.load(res.buf);
        if (disposed) return;
        Object.assign(st, { triangles: info.triangles, morphs: info.morphs, parseMs: info.parseMs, modelBytes: res.bytes, fetchMs: res.ms });
        ready = true;
        resize();
        scene.setCamera(cameraRef.current, false);
        const off = player.subscribe((f) => {
          const a = performance.now();
          scene.apply(f.p);
          st.applyMs = performance.now() - a;
          // while playing we are inside the player's rAF tick: draw now (same frame, no lag);
          // paused seeks coalesce into one draw on the next frame
          if (player.playing) {
            if (render(a)) schedule();
          } else schedule();
        });
        unsub = () => {
          off();
        };
        onStatus({ kind: 'ready' });
      } catch {
        onStatus({ kind: 'error', message: '얼굴 모델을 읽지 못했어요.' });
      }
    });
    return () => {
      disposed = true;
      unsub();
      ro.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      cancelAnimationFrame(raf);
      scene.dispose();
      sceneRef.current = null;
    };
    // the scene lives for the page; player/model/stats are stable refs
  }, [player, model, rig, stats, onStatus]);

  useEffect(() => {
    sceneRef.current?.setCamera(camera, !calmRef.current);
    kick.current();
  }, [camera]);

  return <canvas ref={canvasRef} className={css.canvas} aria-hidden />;
}
