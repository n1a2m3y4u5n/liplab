/** The dev stand-in head is served only by the Vite dev server (vite.config.ts devModel); it is never bundled. */
export const DEV_MODEL_URL = '/dev-model/realistic_face.glb';

export type ModelResult = { ok: true; buf: ArrayBuffer; bytes: number; ms: number } | { ok: false; reason: 'missing' | 'offline' };

let cached: Promise<ModelResult> | null = null;

/** Fetch the GLB once per page. Anything that is not a glTF binary (404, an HTML fallback page) counts as missing. */
export function loadDevModel(): Promise<ModelResult> {
  if (!import.meta.env.DEV) return Promise.resolve({ ok: false, reason: 'missing' });
  cached ??= (async (): Promise<ModelResult> => {
    const t0 = performance.now();
    try {
      const res = await fetch(DEV_MODEL_URL);
      if (!res.ok) return { ok: false, reason: 'missing' };
      const buf = await res.arrayBuffer();
      const magic = buf.byteLength >= 4 ? new DataView(buf).getUint32(0, true) : 0;
      if (magic !== 0x46546c67) return { ok: false, reason: 'missing' }; // 'glTF'
      return { ok: true, buf, bytes: buf.byteLength, ms: performance.now() - t0 };
    } catch {
      cached = null;
      return { ok: false, reason: navigator.onLine ? 'missing' : 'offline' };
    }
  })();
  return cached;
}
