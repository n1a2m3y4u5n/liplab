import { lazy, Suspense, useState } from 'react';
import type { Track } from '@liplab/avatar-motion';
import type { Camera3D } from '../../avatar3d/scene';
import type { Head3DStatus } from '../../avatar3d/Head3D';
import type { LipClock } from './clock';
import css from './Face3D.module.css';

export type { Camera3D };

/**
 * The procedural 3D head (src/avatar3d) behind a lazy import: three.js and the head's code load only when a learner
 * picks the 3D view, never with the lesson. Grade: 미리보기 (decision 0004/0011) until the preregistered lipreading
 * experiment passes; the 2D drawing stays the default teaching view.
 */
const Head3D = lazy(() => import('../../avatar3d/Head3D'));

let webgl: boolean | null = null;
/** Can this browser draw WebGL at all? Checked once per page with a throwaway context that is released right away. */
export function hasWebGL(): boolean {
  if (webgl !== null) return webgl;
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    webgl = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webgl = false;
  }
  return webgl;
}

type Props = {
  clock: LipClock;
  track: Track;
  camera: Camera3D;
  calm: boolean;
  /** WebGL failed after all (no context, context lost): the stage falls back to the drawing */
  onUnavailable: () => void;
};

export function Face3D({ clock, track, camera, calm, onUnavailable }: Props) {
  const [ready, setReady] = useState(false);
  const status = (s: Head3DStatus) => {
    if (s === 'ready') setReady(true);
    else onUnavailable();
  };
  return (
    <div className={css.wrap} data-camera={camera} data-ready={ready || undefined}>
      <Suspense fallback={null}>
        <Head3D clock={clock} track={track} camera={camera} calm={calm} onStatus={status} />
      </Suspense>
      {!ready && <span className={css.wait}>3D 얼굴을 준비하고 있어요</span>}
      <span className={css.badge}>
        <i aria-hidden />
        3D 미리보기
      </span>
    </div>
  );
}
