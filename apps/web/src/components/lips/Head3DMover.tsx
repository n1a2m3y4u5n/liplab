import { useEffect, useRef, useState } from 'react';
import { emptyParams, evaluate, METAHUMAN_RIG, type Track } from '@liplab/avatar-motion';
import { HeadScene } from '../../screens/lab/avatar/headScene';
import { loadDevModel, MH_WEB_URL } from '../../screens/lab/avatar/model';
import type { LipClock } from './clock';
import css from './Head3DMover.module.css';

/**
 * 말하는 입을 실사 3D 얼굴(메타휴먼 LIPLAB 얼굴, 결정 0014)로 그린다. 선화 Mover와 같은 시계·같은 트랙을 받는다.
 * - 이 파일은 three.js를 끌고 오므로 개발·데모 빌드에서만 lazy로 불린다(Lips.tsx). 정식 빌드에는 들어가지 않는다.
 * - 두상은 개발 서버가 내어 주는 /dev-model/mh_head_web.glb(압축본)다. 없거나 WebGL이 안 되면 onState('fail')로 선화에 자리를 돌려준다.
 * - 두 입을 나란히 볼 때는 캔버스가 둘이지만 파일은 한 번만 받는다(loadDevModel 캐시).
 * - 그리기는 시계가 움직일 때만(트랙 바뀜, 재생 중 프레임, 크기 바뀜). 멈춰 있으면 GPU를 쓰지 않는다.
 */
export default function Head3DMover({ clock, track, onState }: { clock: LipClock; track: Track; onState: (s: 'ready' | 'fail') => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<HeadScene | null>(null);
  const kick = useRef<() => void>(() => undefined);
  const [ready, setReady] = useState(false);
  const stateRef = useRef(onState);
  stateRef.current = onState;

  useEffect(() => {
    const canvas = canvasRef.current!;
    let scene: HeadScene;
    try {
      scene = new HeadScene(canvas, METAHUMAN_RIG);
    } catch {
      stateRef.current('fail');
      return;
    }
    let disposed = false;
    let loaded = false;
    let raf = 0;
    const draw = () => {
      raf = 0;
      if (scene.step(performance.now())) schedule();
      scene.render();
    };
    const schedule = () => {
      if (!raf && loaded) raf = requestAnimationFrame(draw);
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
      stateRef.current('fail');
    };
    canvas.addEventListener('webglcontextlost', lost);
    loadDevModel(MH_WEB_URL)
      .then(async (res) => {
        if (disposed) return;
        if (!res.ok) return stateRef.current('fail');
        await scene.load(res.buf);
        if (disposed) return;
        loaded = true;
        sceneRef.current = scene;
        resize();
        scene.setCamera('mouth', false);
        setReady(true);
        stateRef.current('ready');
      })
      .catch(() => {
        if (!disposed) stateRef.current('fail');
      });
    return () => {
      disposed = true;
      ro.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      cancelAnimationFrame(raf);
      sceneRef.current = null;
      scene.dispose();
    };
  }, []);

  // 같은 시계로 엔진 값을 계산해 얼굴에 넣는다(선화 Mover와 같은 방식). 재생 중에는 시계의 rAF 안에서 바로 그린다.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!ready || !scene) return;
    const out = emptyParams();
    const pose = (t: number) => {
      evaluate(track, Math.min(t, track.duration), out);
      scene.apply(out);
    };
    pose(clock.t);
    kick.current();
    const off = clock.subscribe((t) => {
      pose(t);
      if (clock.playing) scene.render();
      else kick.current();
    });
    const unobserve = canvasRef.current ? clock.observe(canvasRef.current) : () => undefined;
    return () => {
      off();
      unobserve();
    };
  }, [ready, clock, track]);

  return <canvas ref={canvasRef} className={css.canvas} data-ready={ready || undefined} aria-hidden />;
}
