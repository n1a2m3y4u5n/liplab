import { useState } from 'react';
import type { Camera3D } from './Face3D';

export type FaceMode = '2d' | '3d';
export type FaceView = { face: FaceMode; camera: Camera3D };

/** per-device convenience only (which picture the learner last chose); never progress data */
const KEY = 'liplab.lips.view.v1';
const CAMERAS: readonly Camera3D[] = ['front', 'side', 'mouth'];
const asFace = (v: unknown): FaceMode | null => (v === '2d' || v === '3d' ? v : null);
const asCamera = (v: unknown): Camera3D | null => (CAMERAS.includes(v as Camera3D) ? (v as Camera3D) : null);

function read(): FaceView {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<FaceView> | null;
    return { face: asFace(v?.face) ?? '2d', camera: asCamera(v?.camera) ?? 'front' };
  } catch {
    return { face: '2d', camera: 'front' };
  }
}

/**
 * The lesson viewer's picture: the drawing (default) or the 3D head and its camera. Remembered on this device; a link
 * can ask for one (`?face=3d&cam=side`).
 */
export function useFaceView(asked?: { face?: string | null; cam?: string | null }) {
  const [view, setView] = useState<FaceView>(() => {
    const v = read();
    return { face: asFace(asked?.face) ?? v.face, camera: asCamera(asked?.cam) ?? v.camera };
  });
  const update = (patch: Partial<FaceView>) =>
    setView((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* private mode: the choice lasts for this visit */
      }
      return next;
    });
  return [view, update] as const;
}
