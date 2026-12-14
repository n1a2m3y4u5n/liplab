// "처음 쓸 때 받기": 3D 얼굴(GLB)·합성 음성을 앱 번들에 넣지 않고 서버에서 받아 기기에 저장한다. 앱(Capacitor)에서만 쓴다.
// 흐름: manifest(/app-assets/manifest.json) → 요청된 파일이 목록에 있으면 → 저장본(해시 일치)을 내주고, 없으면 받아서(이어받기·재시도·해시 확인) 내준다.
// 웹은 이 모듈을 쓰지 않는다(boot.js 가 앱일 때만 연결). 화면 코드는 그대로 '/dev-model/…', '/dev-tts/…' 를 부른다.
import { platform } from './native.js';

const cap = () => window.Capacitor;
const plug = (n) => cap()?.Plugins?.[n];
const DIR = 'liplab-assets';
const INDEX_KEY = 'liplab.assets.index.v1';
const MANIFEST_KEY = 'liplab.assets.manifest.v1';
export const CELLULAR_ASK_BYTES = 8 * 1024 * 1024; // 와이파이가 아니면 이보다 큰 파일은 묻는다
const CHUNK = 3 * 256 * 1024; // 3의 배수(base64 이어붙이기), 768KB
const MIME = { model: 'model/gltf-binary', tts: 'audio/mp4' };

export class AssetError extends Error {
  constructor(code, msg) { super(msg || code); this.code = code; } // nospace | declined | hash | network | plugin
}

const store = {
  read(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 못 해도 계속 */ } },
};

let ctx = { origin: '', realFetch: null, ui: null };
let manifest = null;
const inflight = new Map(); // path → Promise<Response>
const progress = new Map(); // path → { loaded, total, kind }
const listeners = new Set();
export const onAssetProgress = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => {
  const items = [...progress.values()];
  const total = items.reduce((a, x) => a + x.total, 0);
  const loaded = items.reduce((a, x) => a + x.loaded, 0);
  for (const fn of listeners) fn({ active: items.length, loaded, total, percent: total ? Math.min(100, Math.round((loaded / total) * 100)) : 0, kinds: [...new Set(items.map((x) => x.kind))], interactive: items.some((x) => x.interactive) });
};

export function init({ origin = '', realFetch, ui } = {}) {
  ctx = { origin, realFetch: realFetch || window.fetch.bind(window), ui };
}

/* ───────── 기기 단계 ───────── */
// low = 약한 기기(메모리 ≤3GB·코어 ≤4·소프트웨어 렌더·구형 GPU), high = 메모리 ≥8GB·코어 ≥8·최신 GPU, 나머지 mid.
export function pickTier({ memory = navigator.deviceMemory, cores = navigator.hardwareConcurrency, gpu = gpuName() } = {}) {
  try { const q = new URLSearchParams(location.search).get('q'); if (['low', 'mid', 'high'].includes(q)) return q; } catch { /* 무시 */ }
  const g = String(gpu || '');
  if (/swiftshader|llvmpipe|software|mali-4|mali-t|adreno \(?tm\)? ?[2-5]\d\d\b/i.test(g)) return 'low';
  if ((memory && memory <= 3) || (cores && cores <= 4)) return 'low';
  if ((memory && memory >= 8) && (cores && cores >= 8) && /adreno \(?tm\)? ?[78]\d\d|mali-g[789]\d\d?|apple|xclipse/i.test(g)) return 'high';
  return 'mid';
}
export function gpuName() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    const e = gl?.getExtension('WEBGL_debug_renderer_info');
    const n = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return n || '';
  } catch { return ''; }
}

/* ───────── manifest ───────── */
export async function loadManifest({ force = false } = {}) {
  if (manifest && !force) return manifest;
  try {
    const r = await ctx.realFetch(`${ctx.origin}/app-assets/manifest.json`, { cache: 'no-store' });
    if (r.ok) { manifest = await r.json(); store.write(MANIFEST_KEY, manifest); await reconcile(); return manifest; }
  } catch (err) { console.warn(`[assets] 목록 못 받음: ${err?.message || err}`); /* 오프라인: 저장해 둔 목록으로 */ }
  manifest = store.read(MANIFEST_KEY, null);
  return manifest;
}
const entryFor = (path) => manifest?.files?.find((f) => f.path === path) || null;

// 버전이 바뀌어 해시가 달라진 저장본만 지운다(같은 것은 그대로).
async function reconcile() {
  const idx = store.read(INDEX_KEY, {});
  let changed = false;
  for (const [path, rec] of Object.entries(idx)) {
    const e = entryFor(path);
    if (!e || e.sha256 !== rec.sha256) { await rmFile(path); delete idx[path]; changed = true; }
  }
  if (changed) store.write(INDEX_KEY, idx);
}

/* ───────── 파일 쓰기·읽기 ───────── */
const Fs = () => { const f = plug('Filesystem'); if (!f) throw new AssetError('plugin', 'Filesystem 없음'); return f; };
const name = (path) => path.replace(/^\//, '').replace(/\//g, '__');
const rel = (path, part) => `${DIR}/${name(path)}${part ? '.part' : ''}`;
/* 없는 파일·이미 있는 폴더를 건드리면 플러그인이 거절하고, 잡아도 콘솔에 오류로 남는다.
   그래서 무엇이 실제로 있는지 기록해 두고 있을 때만 지우고·재고·만든다. */
const PARTS_KEY = 'liplab.assets.parts.v1'; // 받다 만 .part 가 있는 경로
const DIR_KEY = 'liplab.assets.dir.v1'; // 저장 폴더를 만들었음
const hasPart = (path) => !!store.read(PARTS_KEY, {})[path];
const markPart = (path, on) => { const m = store.read(PARTS_KEY, {}); if (on) m[path] = 1; else delete m[path]; store.write(PARTS_KEY, m); };
let dirJob = null; // 미리 받기와 화면이 동시에 받기 시작해도 폴더는 한 번만 만든다
function ensureDir(force = false) {
  if (!force && store.read(DIR_KEY, false)) return Promise.resolve();
  if (!dirJob || force) {
    dirJob = Fs().mkdir({ path: DIR, directory: 'DATA', recursive: true }).catch(() => {}) // 처음 한 번만(앱 자료를 지우면 기록도 같이 지워짐)
      .then(() => { store.write(DIR_KEY, true); });
  }
  return dirJob;
}
const rmFile = async (path, { final = !!store.read(INDEX_KEY, {})[path], part = hasPart(path) } = {}) => {
  if (final) { try { await Fs().deleteFile({ path: rel(path), directory: 'DATA' }); } catch { /* 없음 */ } }
  if (part) { try { await Fs().deleteFile({ path: rel(path, true), directory: 'DATA' }); } catch { /* 없음 */ } markPart(path, false); }
};

function toB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function partSize(path) { if (!hasPart(path)) return 0; try { return (await Fs().stat({ path: rel(path, true), directory: 'DATA' })).size || 0; } catch { return 0; } }

async function networkKind() {
  try { return (await plug('Network').getStatus()).connectionType || 'unknown'; } catch { return 'unknown'; }
}

async function checkSpace(need) {
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.quota && est.quota - (est.usage || 0) < need * 1.3) throw new AssetError('nospace', '저장 공간이 부족해요');
  } catch (e) { if (e instanceof AssetError) throw e; }
}

async function downloadOnce(e) {
  const F = Fs();
  await ensureDir();
  let have = await partSize(e.path);
  if (have > e.size) { await rmFile(e.path, { final: false, part: true }); have = 0; }
  const p = progress.get(e.path);
  if (have < e.size) {
    const res = await ctx.realFetch(`${ctx.origin}${e.path}`, { headers: have ? { Range: `bytes=${have}-` } : {}, cache: 'no-store' });
    if (res.status === 200 && have) { await rmFile(e.path, { final: false, part: true }); have = 0; } // 서버가 이어받기를 안 하면 처음부터
    else if (!res.ok && res.status !== 206) throw new AssetError('network', `HTTP ${res.status}`);
    p.loaded = have; emit();
    const reader = res.body.getReader();
    let buf = new Uint8Array(0);
    const flush = async (final) => {
      while (buf.length >= CHUNK || (final && buf.length)) {
        const n = final && buf.length < CHUNK ? buf.length : CHUNK;
        const piece = buf.subarray(0, n); buf = buf.subarray(n);
        const write = () => F.appendFile({ path: rel(e.path, true), directory: 'DATA', data: toB64(piece) });
        try { await write(); }
        catch (err) {
          if (/space|ENOSPC|quota/i.test(String(err?.message || err))) throw new AssetError('nospace');
          await ensureDir(true); await write(); // 폴더가 기기 정리로 없어졌으면 한 번 다시 만들고 쓴다
        }
        if (!hasPart(e.path)) markPart(e.path, true);
        p.loaded += piece.length; emit();
      }
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const m = new Uint8Array(buf.length + value.length); m.set(buf); m.set(value, buf.length); buf = m;
      await flush(false);
    }
    await flush(true);
  }
  // 해시 확인
  const { data } = await F.readFile({ path: rel(e.path, true), directory: 'DATA' });
  const bytes = fromB64(data);
  if (bytes.length !== e.size || hex(await crypto.subtle.digest('SHA-256', bytes)) !== e.sha256) { await rmFile(e.path, { final: false, part: true }); throw new AssetError('hash', '내려받은 파일이 달라요'); }
  await F.rename({ from: rel(e.path, true), to: rel(e.path), directory: 'DATA', toDirectory: 'DATA' }).catch(async () => { await F.deleteFile({ path: rel(e.path), directory: 'DATA' }).catch(() => {}); await F.rename({ from: rel(e.path, true), to: rel(e.path), directory: 'DATA', toDirectory: 'DATA' }); });
  markPart(e.path, false);
  const idx = store.read(INDEX_KEY, {}); idx[e.path] = { sha256: e.sha256, size: e.size }; store.write(INDEX_KEY, idx);
}

const dlInflight = new Map(); // 같은 파일을 미리 받기와 화면이 동시에 부르면 한 번만 받는다(같은 .part 를 두 곳이 쓰면 깨짐)
function download(e, opts) {
  const cur = dlInflight.get(e.path);
  if (cur) { const p = progress.get(e.path); if (p && opts.interactive) { p.interactive = true; emit(); } return cur; }
  const job = downloadJob(e, opts).finally(() => dlInflight.delete(e.path));
  dlInflight.set(e.path, job);
  return job;
}

async function downloadJob(e, { interactive }) {
  if (interactive && e.size > CELLULAR_ASK_BYTES && (await networkKind()) !== 'wifi') {
    const ok = ctx.ui?.askCellular ? await ctx.ui.askCellular(e) : true;
    if (!ok) throw new AssetError('declined', '데이터로 받지 않기로 했어요');
  }
  await checkSpace(e.size);
  progress.set(e.path, { loaded: 0, total: e.size, kind: e.kind, interactive }); emit();
  let last;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      try { await downloadOnce(e); return; }
      catch (err) {
        last = err;
        if (err instanceof AssetError && (err.code === 'nospace' || err.code === 'plugin')) throw err;
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1))); // 실패하면 이어서 다시(부분 파일은 남아 있어 이어받음)
      }
    }
    throw last;
  } finally { progress.delete(e.path); emit(); }
}

const isLocal = (e) => { const rec = store.read(INDEX_KEY, {})[e.path]; return !!rec && rec.sha256 === e.sha256; };

async function serveLocal(e) {
  const { uri } = await Fs().getUri({ path: rel(e.path), directory: 'DATA' });
  const r = await ctx.realFetch(cap().convertFileSrc(uri));
  if (!r.ok) throw new AssetError('network', 'local');
  return new Response(r.body, { status: 200, headers: { 'content-type': MIME[e.kind] || 'application/octet-stream', 'content-length': String(e.size) } });
}

/** 화면이 부른 /dev-model·/dev-tts 요청을 저장본으로 답한다. 목록에 없으면 null(그냥 서버로). 받지 못하면 상태 코드로 알려 준다. */
export async function resolve(path) {
  await loadManifest();
  const e = entryFor(path);
  if (!e) return null;
  if (inflight.has(path)) return (await inflight.get(path)).clone();
  const job = (async () => {
    try {
      if (!isLocal(e)) await download(e, { interactive: true });
      return await serveLocal(e);
    } catch (err) {
      const code = err instanceof AssetError ? err.code : 'network';
      console.warn(`[assets] ${path} 실패: ${code} ${err?.message || err}`);
      if (code === 'nospace') ctx.ui?.notifyNoSpace?.(e);
      else if (code !== 'declined') ctx.ui?.notifyFailed?.(e, code);
      const r = new Response(null, { status: code === 'declined' ? 503 : 502, headers: { 'x-asset-error': code } });
      return r;
    } finally { inflight.delete(path); }
  })();
  inflight.set(path, job);
  return (await job).clone();
}

/** 미리 받기(와이파이일 때만, 묻지 않음). filter: { kind, tier, group }. 이미 있는 것은 건너뜀. */
export async function prefetch(filter = {}, { onlyWifi = true } = {}) {
  await loadManifest();
  if (!manifest) return { done: 0, skipped: 0 };
  if (onlyWifi && (await networkKind()) !== 'wifi') return { done: 0, skipped: 0, reason: 'not-wifi' };
  const want = manifest.files.filter((f) => (!filter.kind || f.kind === filter.kind) && (!filter.tier || f.tier === filter.tier || f.tier === 'all') && (!filter.group || f.group === filter.group) && !isLocal(f));
  let done = 0;
  for (const f of want) {
    try { await download(f, { interactive: false }); done++; }
    catch (err) { if (err instanceof AssetError && err.code === 'nospace') { ctx.ui?.notifyNoSpace?.(f); break; } }
  }
  return { done, skipped: want.length - done };
}

export const status = () => ({ platform: platform(), index: store.read(INDEX_KEY, {}), tier: pickTier() });
