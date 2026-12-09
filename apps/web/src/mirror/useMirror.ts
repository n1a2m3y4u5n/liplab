import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { LIP_INNER, LIP_OUTER, rawOf, type Pt } from './features';
import { MirrorSession, type Tick } from './session';
import type { SyllableResult } from './compare';
import type { Plan } from './targets';
import type { MirrorLandmarker } from './landmarker';

/**
 * Camera + Face Landmarker + MirrorSession for the mirror screen.
 *
 * - The camera is asked for only by `start()` (a button press), and released by `stop()`, on unmount, and whenever
 *   the page is hidden. Frames are handed to the landmarker and dropped: nothing is drawn to a stored buffer, kept,
 *   or sent anywhere. Only per-frame numbers stay, and only for the attempt being analysed.
 * - The MediaPipe code (≈40 KB gzip JS + WASM + model) is a dynamic import started by the same press, in parallel
 *   with the permission prompt.
 */
export type CamState = 'idle' | 'asking' | 'loading' | 'running' | 'denied' | 'nocamera' | 'busy' | 'unsupported' | 'insecure' | 'failed';

export type Live = Omit<Tick, 'finished'> & {
  /** frames analysed per second (last second) */
  fps: number;
  /** below 10 fps for 3 s: the device cannot keep up */
  slow: boolean;
  /** no face for more than a second */
  lost: boolean;
};

const IDLE_LIVE: Live = { phase: 'calibrating', progress: 0, retry: null, face: false, shape: null, turned: false, attempting: false, fps: 0, slow: false, lost: false };
const SLOW_FPS = 10;

function errorState(e: unknown): CamState {
  const name = (e as DOMException)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return 'nocamera';
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'busy';
  return 'failed';
}

function drawLips(canvas: HTMLCanvasElement | null, pts: Pt[] | null, w: number, h: number) {
  if (!canvas) return;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);
  if (!pts) return;
  ctx.strokeStyle = getComputedStyle(canvas).color;
  ctx.lineWidth = Math.max(1.5, w / 320);
  ctx.lineJoin = 'round';
  for (const ring of [LIP_OUTER, LIP_INNER]) {
    ctx.beginPath();
    ring.forEach((i, k) => (k ? ctx.lineTo(pts[i]!.x, pts[i]!.y) : ctx.moveTo(pts[i]!.x, pts[i]!.y)));
    ctx.closePath();
    ctx.stroke();
  }
}

export function useMirror(plan: Plan, video: RefObject<HTMLVideoElement | null>, overlay: RefObject<HTMLCanvasElement | null>) {
  const [state, setState] = useState<CamState>('idle');
  const [live, setLive] = useState<Live>(IDLE_LIVE);
  const [result, setResult] = useState<{ id: number; results: SyllableResult[] | null } | null>(null);
  const [delegate, setDelegate] = useState<string | null>(null);
  const [leftPage, setLeftPage] = useState(false);
  const session = useRef<MirrorSession>(null as unknown as MirrorSession);
  session.current ??= new MirrorSession(plan);
  const io = useRef<{ stream: MediaStream | null; lm: MirrorLandmarker | null; run: number }>({ stream: null, lm: null, run: 0 });
  const seq = useRef(0);

  useEffect(() => {
    session.current.setPlan(plan);
    setResult(null);
  }, [plan]);

  const release = useCallback(() => {
    const cur = io.current;
    cur.run++; // ends any running loop
    cur.stream?.getTracks().forEach((t) => t.stop());
    cur.stream = null;
    const v = video.current;
    if (v) v.srcObject = null;
    drawLips(overlay.current, null, overlay.current?.width ?? 1, overlay.current?.height ?? 1);
  }, [video, overlay]);

  const stop = useCallback(() => {
    release();
    setState('idle');
    setLive(IDLE_LIVE);
  }, [release]);

  const loop = useCallback(
    (run: number) => {
      const v = video.current;
      const cur = io.current;
      if (!v || !cur.lm) return;
      const times: number[] = [];
      let lastVideoTime = -1;
      let lastFace = performance.now();
      let slowSince: number | null = null;
      let lastPaint = 0;
      const startedAt = performance.now();
      const frame = () => {
        if (io.current.run !== run || !cur.lm) return;
        if (v.readyState >= 2 && v.currentTime !== lastVideoTime && v.videoWidth > 0) {
          lastVideoTime = v.currentTime;
          const now = performance.now();
          const det = cur.lm.detectVideo(v, now, v.videoWidth, v.videoHeight);
          const raw = det ? rawOf(det.pts, det.blend) : null;
          if (raw) lastFace = now;
          const tick = session.current.push(raw, now);
          drawLips(overlay.current, det?.pts ?? null, v.videoWidth, v.videoHeight);
          times.push(now);
          while (times.length && now - times[0]! > 1000) times.shift();
          const fps = times.length;
          if (now - startedAt > 2500 && fps < SLOW_FPS) slowSince ??= now;
          else if (fps >= SLOW_FPS + 2) slowSince = null;
          if (tick.finished) {
            seq.current++;
            setResult({ id: seq.current, results: tick.finished.results });
          }
          // the screen repaints at ~15 Hz; the analysis runs on every frame
          if (now - lastPaint > 66 || tick.finished) {
            lastPaint = now;
            setLive({
              phase: tick.phase,
              progress: tick.progress,
              retry: tick.retry,
              face: tick.face,
              shape: tick.shape,
              turned: tick.turned,
              attempting: tick.attempting,
              fps,
              slow: slowSince !== null && now - slowSince > 3000,
              lost: now - lastFace > 1000,
            });
          }
        }
        if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(frame);
        else requestAnimationFrame(frame);
      };
      frame();
    },
    [video, overlay],
  );

  const start = useCallback(async () => {
    if (io.current.stream) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setState(window.isSecureContext === false ? 'insecure' : 'unsupported');
      return;
    }
    setLeftPage(false);
    setState('asking');
    const run = ++io.current.run;
    // the landmarker downloads while the permission prompt is open
    const lmP = io.current.lm
      ? Promise.resolve(io.current.lm)
      : import('./landmarker').then((m) => m.createLandmarker()).then((lm) => {
          io.current.lm = lm;
          setDelegate(lm.delegate);
          return lm;
        });
    lmP.catch(() => undefined);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
      });
    } catch (e) {
      if (io.current.run === run) setState(errorState(e));
      return;
    }
    if (io.current.run !== run) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    io.current.stream = stream;
    const v = video.current;
    if (v) {
      v.srcObject = stream;
      await v.play().catch(() => undefined);
    }
    setState('loading');
    try {
      await lmP;
    } catch {
      if (io.current.run === run) {
        release();
        setState('failed');
      }
      return;
    }
    if (io.current.run !== run) return;
    session.current.recalibrate();
    setResult(null);
    setState('running');
    loop(run);
  }, [loop, release, video]);

  const recalibrate = useCallback(() => {
    session.current.recalibrate();
    setResult(null);
  }, []);

  // leaving the page (tab hidden, app in background) turns the camera off; the learner turns it back on
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && io.current.stream) {
        stop();
        setLeftPage(true);
      }
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [stop]);

  // leaving the screen releases the camera and the model
  useEffect(
    () => () => {
      release();
      io.current.lm?.close();
      io.current.lm = null;
    },
    [release],
  );

  return { state, live, result, delegate, leftPage, start, stop, recalibrate };
}
