/**
 * MediaPipe Face Landmarker (Apache-2.0, @mediapipe/tasks-vision 0.10.35 pinned) wrapped for the mouth mirror.
 *
 * Everything is served from this origin: the WASM loader and binary are Vite `?url` assets (hashed, emitted from the
 * package), the model is public/models/face_landmarker.task. Nothing is fetched from a CDN, so the production CSP
 * (`script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self'`) needs no change. 0.10.35 is the last release without
 * the usage-metrics logger that 1.x posts to odml.pa.googleapis.com (docs/03-ml/mouth-mirror-model-card.md §2).
 *
 * This module is the heavy part (≈40 KB gzip JS + ≈11 MB WASM + 3.6 MB model) and is only ever reached through a
 * dynamic import after the learner presses the camera button. Frames go in, numbers come out; no frame is kept.
 */
import { FaceLandmarker, type FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import { blendOf, type Pt } from './features';

export const MODEL_URL = '/models/face_landmarker.task';

export type Delegate = 'GPU' | 'CPU';
export type Detection = { pts: Pt[]; blend: Record<string, number>; width: number; height: number };
export type MirrorLandmarker = {
  delegate: Delegate;
  /** video mode: frames with increasing timestamps (ms) */
  detectVideo(src: TexImageSource, ts: number, width: number, height: number): Detection | null;
  close(): void;
};

function toDetection(r: FaceLandmarkerResult, width: number, height: number): Detection | null {
  const lm = r.faceLandmarks[0];
  if (!lm || lm.length < 468) return null;
  const pts: Pt[] = lm.map((p) => ({ x: p.x * width, y: p.y * height, z: p.z * width }));
  return { pts, blend: blendOf(r.faceBlendshapes[0]?.categories ?? []), width, height };
}

async function make(delegate: Delegate, mode: 'VIDEO' | 'IMAGE', modelUrl: string): Promise<FaceLandmarker> {
  return FaceLandmarker.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath },
    {
      baseOptions: { modelAssetPath: modelUrl, delegate },
      runningMode: mode,
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: false,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    },
  );
}

/** GPU first (WebGL2), CPU (XNNPACK) when the GPU delegate cannot start. */
export async function createLandmarker(opts: { prefer?: Delegate; mode?: 'VIDEO' | 'IMAGE'; modelUrl?: string } = {}): Promise<MirrorLandmarker> {
  const mode = opts.mode ?? 'VIDEO';
  const modelUrl = opts.modelUrl ?? MODEL_URL;
  const order: Delegate[] = opts.prefer === 'CPU' ? ['CPU'] : ['GPU', 'CPU'];
  let last: unknown = null;
  for (const delegate of order) {
    try {
      const fl = await make(delegate, mode, modelUrl);
      let lastTs = -1;
      return {
        delegate,
        detectVideo(src, ts, width, height) {
          // timestamps must strictly increase in video mode
          const t = ts <= lastTs ? lastTs + 1 : ts;
          lastTs = t;
          return toDetection(mode === 'VIDEO' ? fl.detectForVideo(src, t) : fl.detect(src), width, height);
        },
        close() {
          fl.close();
        },
      };
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error('face landmarker failed to start');
}
