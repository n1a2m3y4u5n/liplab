/**
 * Validation harness (runs in headless Chromium, driven by ../render.mjs). Renders the app's own procedural 3D head
 * (apps/web/src/avatar3d) in engine poses, augments the image (head turn, scale, light), runs the same Face Landmarker
 * the app ships, and returns the per-image measurements (`rawOf`). No camera, no real faces: the renders only exist in
 * memory; only numbers leave the page.
 */
import { buildTrack, evaluate, emptyParams, type Params, type Segment } from '@liplab/avatar-motion';
import { HeadScene } from '../../../apps/web/src/avatar3d/scene';
import { createLandmarker, type MirrorLandmarker } from '../../../apps/web/src/mirror/landmarker';
import { rawOf, type Raw } from '../../../apps/web/src/mirror/features';

const W = 640;
const H = 480;

/** Viseme classes the mirror tells apart, and where the engine shows each one (word, jamo, nth occurrence). */
export const SAMPLES: Record<string, [word: string, jamo: string, nth?: number][]> = {
  'ㅏ': [['아', 'ㅏ'], ['바다', 'ㅏ'], ['바다', 'ㅏ', 1], ['가방', 'ㅏ'], ['나무', 'ㅏ'], ['파', 'ㅏ'], ['엄마', 'ㅏ']],
  'ㅓ': [['어', 'ㅓ'], ['엄마', 'ㅓ'], ['머', 'ㅓ'], ['거', 'ㅓ'], ['너', 'ㅓ'], ['서', 'ㅓ']],
  'ㅗ': [['오', 'ㅗ'], ['오이', 'ㅗ'], ['고', 'ㅗ'], ['모', 'ㅗ'], ['보', 'ㅗ'], ['도', 'ㅗ']],
  'ㅜ': [['우', 'ㅜ'], ['우유', 'ㅜ'], ['우유', 'ㅜ', 1], ['구', 'ㅜ'], ['나무', 'ㅜ'], ['부', 'ㅜ']],
  'ㅡ': [['으', 'ㅡ'], ['그', 'ㅡ'], ['크', 'ㅡ'], ['므', 'ㅡ'], ['스', 'ㅡ'], ['드', 'ㅡ']],
  'ㅣ': [['이', 'ㅣ'], ['오이', 'ㅣ'], ['비', 'ㅣ'], ['김치', 'ㅣ'], ['김치', 'ㅣ', 1], ['시', 'ㅣ']],
  'ㅁ': [['마', 'ㅁ'], ['바', 'ㅂ'], ['파', 'ㅍ'], ['엄마', 'ㅁ'], ['엄마', 'ㅁ', 1], ['바다', 'ㅂ'], ['아빠', 'ㅃ']],
};
const PRESETS = ['clear', 'normal', 'fast'] as const;

export type Cond = { id: string; yaw?: number; pitch?: number; roll?: number; scale?: number; light?: 'dim' | 'bright' | 'flat' | 'side' | 'warm' };
export const CONDS: Cond[] = [
  { id: 'base' },
  { id: 'yaw-15', yaw: -15 },
  { id: 'yaw+15', yaw: 15 },
  { id: 'yaw-30', yaw: -30 },
  { id: 'yaw+30', yaw: 30 },
  { id: 'pitch-12', pitch: -12 },
  { id: 'pitch+12', pitch: 12 },
  { id: 'roll+12', roll: 12 },
  { id: 'scale0.7', scale: 0.7 },
  { id: 'scale0.5', scale: 0.5 },
  { id: 'scale0.35', scale: 0.35 },
  { id: 'light-dim', light: 'dim' },
  { id: 'light-bright', light: 'bright' },
  { id: 'light-flat', light: 'flat' },
  { id: 'light-side', light: 'side' },
  { id: 'light-warm', light: 'warm' },
];

const layersOff = { blink: { on: false }, gaze: { on: false }, head: { on: false }, brow: { on: false }, breath: { on: false }, expression: { on: false } };

/** The frame that shows a segment best: 55 % into a vowel, the middle of a closure (same rule as components/lips/tracks.ts). */
const momentOf = (s: Segment) => (s.role === 'nucleus' ? s.start + 0.55 * (s.end - s.start) : (s.start + s.end) / 2);

function pose(word: string, jamo: string, nth: number, preset: (typeof PRESETS)[number]): Params {
  const tr = buildTrack(word, { preset, seed: 7, mode: 'lipreading', layers: layersOff });
  const segs = tr.segments.filter((s) => s.sym === jamo && s.syl >= 0);
  const s = segs[nth] ?? segs[0];
  if (!s) throw new Error(`${word}: no ${jamo}`);
  return evaluate(tr, momentOf(s));
}

function restPose(): Params {
  const tr = buildTrack('아', { preset: 'clear', seed: 7, mode: 'lipreading', layers: layersOff });
  return evaluate(tr, 0.15);
}

type Sample = { cls: string; word: string; jamo: string; nth: number; preset: string; p: Params };

function samples(): Sample[] {
  const out: Sample[] = [];
  for (const [cls, list] of Object.entries(SAMPLES)) {
    for (const [word, jamo, nth = 0] of list) {
      for (const preset of PRESETS) out.push({ cls, word, jamo, nth, preset, p: pose(word, jamo, nth, preset) });
    }
  }
  return out;
}

let scene: HeadScene | undefined;
let gl: HTMLCanvasElement;
let out2d: CanvasRenderingContext2D;
let outCanvas: HTMLCanvasElement;
let noise: ImageData | null = null;

function setup() {
  if (scene) return;
  gl = document.createElement('canvas');
  gl.width = W;
  gl.height = H;
  scene = new HeadScene(gl);
  scene.setSize(W, H, 1);
  scene.setTheme(false);
  scene.setCamera('front', false);
  outCanvas = document.createElement('canvas');
  outCanvas.width = W;
  outCanvas.height = H;
  out2d = outCanvas.getContext('2d', { willReadFrequently: true })!;
  document.body.append(outCanvas);
}

/** deterministic sensor-like noise, generated once */
function noiseLayer(): ImageData {
  if (noise) return noise;
  const img = new ImageData(W, H);
  let s = 12345;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() + rnd() + rnd() - 1.5) * 40;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 128 + n;
    img.data[i + 3] = 255;
  }
  return (noise = img);
}

function draw(p: Params, c: Cond) {
  const q = { ...emptyParams(), ...p, headYaw: c.yaw ?? 0, headPitch: c.pitch ?? 0, headRoll: c.roll ?? 0 };
  scene!.apply(q, false);
  scene!.render();
  const ctx = out2d;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  // a plain wall behind the head (the render itself is transparent)
  ctx.fillStyle = '#cfc9c1';
  ctx.fillRect(0, 0, W, H);
  const s = c.scale ?? 1;
  const dx = (W - W * s) / 2 + (s < 1 ? W * 0.08 * (1 - s) : 0);
  const dy = (H - H * s) / 2;
  ctx.drawImage(gl, dx, dy, W * s, H * s);
  if (c.light === 'side') {
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#3a3a3a');
    g.addColorStop(0.55, '#c8c8c8');
    g.addColorStop(1, '#ffffff');
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  if (c.light === 'warm') {
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#ffc98a';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
  if (c.light === 'dim' || c.light === 'bright' || c.light === 'flat') {
    // re-draw the composed frame through a filter
    const f = c.light === 'dim' ? 'brightness(0.45) contrast(0.85)' : c.light === 'bright' ? 'brightness(1.45) contrast(0.9)' : 'contrast(0.5)';
    const tmp = document.createElement('canvas');
    tmp.width = W;
    tmp.height = H;
    tmp.getContext('2d')!.drawImage(outCanvas, 0, 0);
    ctx.save();
    ctx.filter = f;
    ctx.drawImage(tmp, 0, 0);
    ctx.restore();
    if (c.light === 'dim') {
      // low light means a noisy sensor
      const tmpN = document.createElement('canvas');
      tmpN.width = W;
      tmpN.height = H;
      tmpN.getContext('2d')!.putImageData(noiseLayer(), 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.35;
      ctx.drawImage(tmpN, 0, 0);
      ctx.restore();
    }
  }
}

let lm: MirrorLandmarker;

async function measure(p: Params, c: Cond): Promise<Raw | null> {
  draw(p, c);
  const d = lm.detectVideo(outCanvas, 0, W, H);
  return d ? rawOf(d.pts, d.blend) : null;
}

export type Row = { cls: string; word: string; jamo: string; nth: number; preset: string; cond: string; raw: Raw | null; p: Partial<Params> };

async function run(opts: { conds?: string[]; only?: string[]; snap?: string[] } = {}) {
  setup();
  lm = await createLandmarker({ prefer: 'CPU', mode: 'IMAGE', modelUrl: '/models/face_landmarker.task' });
  const conds = CONDS.filter((c) => !opts.conds || opts.conds.includes(c.id));
  const all = samples().filter((s) => !opts.only || opts.only.includes(s.cls));
  const rows: Row[] = [];
  const snaps: Record<string, string> = {};
  const rest = restPose();
  const pick = (p: Params) => ({ jaw: p.jaw, lipPart: p.lipPart, width: p.width, round: p.round, protrude: p.protrude, upperLip: p.upperLip, closure: p.closure, press: p.press });
  for (const c of conds) {
    // calibration frames for this condition: the rest pose, three times (a still face)
    for (let k = 0; k < 3; k++) rows.push({ cls: 'rest', word: '#', jamo: '#', nth: k, preset: 'clear', cond: c.id, raw: await measure(rest, c), p: pick(rest) });
    for (const s of all) {
      rows.push({ cls: s.cls, word: s.word, jamo: s.jamo, nth: s.nth, preset: s.preset, cond: c.id, raw: await measure(s.p, c), p: pick(s.p) });
      const key = `${c.id}:${s.cls}:${s.word}:${s.preset}`;
      if (opts.snap?.includes(key)) snaps[key] = outCanvas.toDataURL('image/png');
    }
    console.log(`cond ${c.id} done (${rows.length} rows)`);
  }
  lm.close();
  return { rows, snaps };
}

/** Inference time per 640×480 frame in video mode, per delegate (median of n after warm-up). */
async function timing(n = 120) {
  setup();
  const res: Record<string, { medianMs: number; p90Ms: number; delegate: string } | { error: string }> = {};
  for (const prefer of ['CPU', 'GPU'] as const) {
    try {
      const l = await createLandmarker({ prefer, mode: 'VIDEO', modelUrl: '/models/face_landmarker.task' });
      const tr = buildTrack('바다 우유 오이', { preset: 'clear', seed: 7, layers: layersOff });
      const ms: number[] = [];
      for (let i = 0; i < n + 10; i++) {
        draw(evaluate(tr, (i / 30) % tr.duration), { id: 'base' });
        const t0 = performance.now();
        l.detectVideo(outCanvas, i * 33, W, H);
        const dt = performance.now() - t0;
        if (i >= 10) ms.push(dt);
      }
      l.close();
      ms.sort((a, b) => a - b);
      res[prefer] = { medianMs: ms[Math.floor(ms.length / 2)]!, p90Ms: ms[Math.floor(ms.length * 0.9)]!, delegate: l.delegate };
    } catch (e) {
      res[prefer] = { error: String(e) };
    }
  }
  return res;
}

/**
 * Whole utterances as video: 2.2 s of rest (the calibration), the engine track played at 30 fps, 0.8 s of rest. The
 * landmarker runs in video mode, as in the app. `say` is what the avatar says; the analysis compares it with a target.
 */
async function sequences(list: { say: string; speed: number; cond?: string }[]) {
  setup();
  const l = await createLandmarker({ prefer: 'CPU', mode: 'VIDEO', modelUrl: '/models/face_landmarker.task' });
  const rest = restPose();
  const out: { say: string; speed: number; cond: string; frames: { t: number; raw: Raw | null }[] }[] = [];
  let clock = 0;
  for (const item of list) {
    const c = CONDS.find((x) => x.id === (item.cond ?? 'base'))!;
    const tr = buildTrack(item.say, { preset: 'clear', speed: item.speed, seed: 7, mode: 'lipreading', layers: layersOff });
    const frames: { t: number; raw: Raw | null }[] = [];
    const n0 = Math.round(2.2 * 30);
    const n1 = Math.round(tr.duration * 30);
    const n2 = Math.round(0.8 * 30);
    for (let i = 0; i < n0 + n1 + n2; i++) {
      const p = i < n0 || i >= n0 + n1 ? rest : evaluate(tr, (i - n0) / 30);
      draw(p, c);
      clock += 1000 / 30;
      const d = l.detectVideo(outCanvas, clock, W, H);
      frames.push({ t: (i * 1000) / 30, raw: d ? rawOf(d.pts, d.blend) : null });
    }
    out.push({ say: item.say, speed: item.speed, cond: c.id, frames });
  }
  l.close();
  return out;
}

/** One composed frame as RGBA (for the fake-camera smoke test). */
function frameRGBA(word: string, jamo: string) {
  setup();
  const p = word === '#' ? restPose() : pose(word, jamo, 0, 'clear');
  draw(p, { id: 'base' });
  const data = out2d.getImageData(0, 0, W, H).data;
  let bin = '';
  for (let i = 0; i < data.length; i += 0x8000) bin += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(bin);
}

Object.assign(window, { __run: run, __timing: timing, __sequences: sequences, __frame: frameRGBA, __ready: true });
