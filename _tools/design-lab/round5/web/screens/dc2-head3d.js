// DC2 전용 · 실시간 3D 두상 렌더러 + 한국어 입모양 애니메이션
// - 데모 서버와 같은 출처(/dev-model/mh_head_web.glb, /dev-model/mh_outfit_web.glb)를 받아 MIT three.js로 실시간 렌더한다.
// - 받을 수 없거나 WebGL 미지원이면 { ok: false }를 반환해 ia.md의 '3D 미지원' 예외 상태를 보여 준다.
// - 두상 캡처 사진·영상은 절대 쓰지 않는다.

import * as THREE from './dc2-three/three.module.js';
import { GLTFLoader } from './dc2-three/GLTFLoader.js';
import { MeshoptDecoder } from './dc2-three/meshopt_decoder.module.js';
import { RoomEnvironment } from './dc2-three/RoomEnvironment.js';

const MH_HEAD_LITE_URL = '/dev-model/mh_head_lite.glb';
const MH_HEAD_HQ_URL = '/dev-model/mh_head_hq.glb';
const MH_WEB_URL = '/dev-model/mh_head_web.glb';
const MH_OUTFIT_HQ_URL = '/dev-model/mh_outfit_hq.glb';
const MH_OUTFIT_MOBILE_URL = '/dev-model/mh_outfit_web.glb';

function getOutfitOverride() {
  try {
    const qs = new URLSearchParams(location.search);
    const hashQ = new URLSearchParams((location.hash.split('?')[1]) || '');
    const ov = qs.get('outfit') || hashQ.get('outfit');
    return (ov && /^[a-z0-9_-]+$/.test(ov)) ? `/dev-model/${ov}.glb` : null;
  } catch {
    return null;
  }
}

function isDesktopHQ() {
  try {
    const ua = navigator.userAgent || '';
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua)
      || (window.matchMedia?.('(pointer: coarse)')?.matches && Math.min(window.innerWidth, window.innerHeight) < 768);
    const cores = navigator.hardwareConcurrency || 4;
    return !isMobile && cores >= 4;
  } catch {
    return false;
  }
}

function pickInitialOutfitUrl() {
  return getOutfitOverride() || MH_OUTFIT_MOBILE_URL;
}

function pickUpgradeOutfitUrl() {
  if (getOutfitOverride()) return null;
  return isDesktopHQ() ? MH_OUTFIT_HQ_URL : null;
}

/* ── 한글 자모 분해 및 입모양 표 (packages/avatar-motion/src/hangul.ts · table.ts · rig.ts) ── */
const ONSETS = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const VOWELS = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const CODAS = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

const VOWEL_PARTS = {
  'ㅏ': [null, 'ㅏ'], 'ㅐ': [null, 'ㅔ'], 'ㅑ': ['j', 'ㅏ'], 'ㅒ': ['j', 'ㅔ'],
  'ㅓ': [null, 'ㅓ'], 'ㅔ': [null, 'ㅔ'], 'ㅕ': ['j', 'ㅓ'], 'ㅖ': ['j', 'ㅔ'],
  'ㅗ': [null, 'ㅗ'], 'ㅘ': ['w', 'ㅏ'], 'ㅙ': ['w', 'ㅔ'], 'ㅚ': ['w', 'ㅔ'],
  'ㅛ': ['j', 'ㅗ'], 'ㅜ': [null, 'ㅜ'], 'ㅝ': ['w', 'ㅓ'], 'ㅞ': ['w', 'ㅔ'],
  'ㅟ': ['w', 'ㅣ'], 'ㅠ': ['j', 'ㅜ'], 'ㅡ': [null, 'ㅡ'], 'ㅢ': ['ɰ', 'ㅣ'], 'ㅣ': [null, 'ㅣ'],
};

const REST_POSE = { jaw: 0.02, lipPart: 0, width: 0, round: 0, protrude: 0, upperLip: 0, closure: 1, press: 0.05, tongueTip: 0, tongueBody: 0.1 };

const POSE_TABLE = {
  // 모음
  'ㅏ': { jaw: 0.48, lipPart: 0.08, width: 0.12, round: 0, protrude: 0.04, upperLip: 0.1, closure: 0, press: 0, tongueTip: 0, tongueBody: 0 },
  'ㅓ': { jaw: 0.34, lipPart: 0.06, width: 0.02, round: 0.08, protrude: 0.12, upperLip: 0.04, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.15 },
  'ㅗ': { jaw: 0.30, lipPart: 0.04, width: 0, round: 0.54, protrude: 0.80, upperLip: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.3 },
  'ㅜ': { jaw: 0.12, lipPart: 0.06, width: 0, round: 0.78, protrude: 0.48, upperLip: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.55 },
  'ㅡ': { jaw: 0.12, lipPart: 0.05, width: 0.20, round: 0, protrude: 0, upperLip: 0.06, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.5 },
  'ㅣ': { jaw: 0.10, lipPart: 0.06, width: 0.36, round: 0, protrude: 0, upperLip: 0.22, closure: 0, press: 0, tongueTip: 0.1, tongueBody: 0.45 },
  'ㅔ': { jaw: 0.24, lipPart: 0.07, width: 0.24, round: 0, protrude: 0, upperLip: 0.12, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.3 },
  // 반모음
  j: { jaw: 0.09, lipPart: 0.05, width: 0.34, round: 0, protrude: 0, upperLip: 0.2, closure: 0, press: 0, tongueTip: 0.1, tongueBody: 0.45 },
  w: { jaw: 0.12, lipPart: 0.05, width: 0, round: 0.72, protrude: 0.55, upperLip: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.5 },
  'ɰ': { jaw: 0.11, lipPart: 0.05, width: 0.18, round: 0, protrude: 0, upperLip: 0.06, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.5 },
  // 자음 군
  bilabial: { jaw: 0.02, lipPart: 0, width: 0, round: 0, protrude: 0.02, upperLip: 0, closure: 1, press: 0.55, tongueTip: 0, tongueBody: 0.2 },
  sibilant: { jaw: 0.09, lipPart: 0.09, width: 0.16, round: 0.06, protrude: 0.06, upperLip: 0.14, closure: 0, press: 0, tongueTip: 0.2, tongueBody: 0.25 },
  affricate: { jaw: 0.10, lipPart: 0.08, width: 0.10, round: 0.22, protrude: 0.20, upperLip: 0.12, closure: 0, press: 0, tongueTip: 0.25, tongueBody: 0.25 },
  alveolar: { jaw: 0.16, lipPart: 0.08, width: 0.06, round: 0, protrude: 0, upperLip: 0.06, closure: 0, press: 0, tongueTip: 0.85, tongueBody: 0.2 },
  velar: { jaw: 0.20, lipPart: 0.06, width: 0.04, round: 0, protrude: 0, upperLip: 0.04, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.8 },
  glottal: { jaw: 0.22, lipPart: 0.07, width: 0.05, round: 0, protrude: 0, upperLip: 0.04, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.2 },
};

const VOWEL_NOTE = {
  'ㅏ': '턱이 크게 내려가요',
  'ㅓ': 'ㅏ보다 덜 벌려요',
  'ㅗ': '입술을 앞으로 내밀고 둥글게 모여요',
  'ㅜ': '작고 둥글게 모여요',
  'ㅡ': '입술을 옆으로 평평하게 펴요',
  'ㅣ': '입꼬리가 옆으로 당겨지고 윗니가 보여요',
  'ㅔ': '조금 벌리고 옆으로 펴요',
};

function consonantClass(c) {
  if (!c || c === 'ㅇ') return null;
  if ('ㅁㅂㅃㅍ'.includes(c)) return 'bilabial';
  if ('ㅅㅆ'.includes(c)) return 'sibilant';
  if ('ㅈㅉㅊ'.includes(c)) return 'affricate';
  if ('ㄴㄷㄸㅌㄹ'.includes(c)) return 'alveolar';
  if ('ㄱㄲㅋ'.includes(c)) return 'velar';
  if (c === 'ㅎ') return 'glottal';
  return null;
}

export function decomposeSyllable(ch) {
  const code = ch.codePointAt(0) ?? 0;
  if (code >= 0xac00 && code <= 0xd7a3) {
    const off = code - 0xac00;
    const onset = ONSETS[Math.floor(off / 588)];
    const vowel = VOWELS[Math.floor((off % 588) / 28)];
    const coda = CODAS[off % 28];
    return { text: ch, onset: onset === 'ㅇ' ? null : onset, vowel, coda: coda || null };
  }
  if (VOWELS.includes(ch)) return { text: ch, onset: null, vowel: ch, coda: null };
  if (ONSETS.includes(ch)) return { text: ch, onset: ch === 'ㅇ' ? null : ch, vowel: 'ㅡ', coda: null };
  return null;
}

/** 한국어 문장 → 음절별 입모양 글 안내 (tracks.ts segmentNote 기준) */
export function syllableHints(text) {
  const out = [];
  for (const ch of String(text || '').normalize('NFC')) {
    const s = decomposeSyllable(ch);
    if (!s) continue;
    const parts = [];
    const cls = consonantClass(s.onset);
    if (cls === 'bilabial') parts.push(s.onset === 'ㅍ' ? '입술이 닫혔다 바람이 나와요' : '입술이 한 번 닫혀요');
    else if (cls === 'sibilant' || cls === 'affricate') parts.push('윗니·아랫니가 가까이 보여요');
    else if (cls === 'alveolar') parts.push('혀끝이 윗니 뒤에 닿아요');
    else if (cls === 'velar' || cls === 'glottal') parts.push('첫소리는 입 안쪽이라 보이지 않아요');
    const [glide, nuc] = VOWEL_PARTS[s.vowel] || [null, 'ㅏ'];
    if (glide === 'j') parts.push('ㅣ처럼 옆으로 시작해요');
    else if (glide === 'w') parts.push('ㅜ처럼 둥글게 시작해요');
    if (VOWEL_NOTE[nuc]) parts.push(VOWEL_NOTE[nuc]);
    if (s.coda && 'ㅁㅂㅍ'.includes(s.coda)) parts.push('입술을 닫고 끝나요');
    out.push({ text: s.text, note: parts.join(' · ') || '모음을 따라 입이 열려요' });
  }
  return out;
}

/** 문장 → 시간축 세그먼트 트랙 생성 */
export function buildLipTrack(text, speed = 1) {
  const scale = speed === 0.75 ? 1.33 : 1;
  const segments = [];
  const syllables = [];
  let t = 0.22;
  segments.push({ start: 0, end: t, pose: REST_POSE, sylIdx: -1, text: '' });

  for (const ch of String(text || '').normalize('NFC')) {
    if (/\s/.test(ch)) {
      const dur = 0.14 * scale;
      segments.push({ start: t, end: t + dur, pose: REST_POSE, sylIdx: -1, text: ' ' });
      t += dur;
      continue;
    }
    const s = decomposeSyllable(ch);
    if (!s) continue;
    const sylIdx = syllables.length;
    const sylStart = t;
    const cls = consonantClass(s.onset);
    if (cls) {
      const dur = (cls === 'bilabial' ? 0.14 : 0.11) * scale;
      segments.push({ start: t, end: t + dur, pose: POSE_TABLE[cls] || REST_POSE, sylIdx, text: s.text });
      t += dur;
    }
    const [glide, nuc] = VOWEL_PARTS[s.vowel] || [null, 'ㅏ'];
    if (glide) {
      const dur = 0.11 * scale;
      segments.push({ start: t, end: t + dur, pose: POSE_TABLE[glide] || REST_POSE, sylIdx, text: s.text });
      t += dur;
    }
    const vDur = 0.28 * scale;
    segments.push({ start: t, end: t + vDur, pose: POSE_TABLE[nuc] || POSE_TABLE['ㅏ'], sylIdx, text: s.text });
    t += vDur;
    if (s.coda) {
      const cCls = consonantClass(s.coda);
      if (cCls === 'bilabial' || cCls === 'alveolar') {
        const dur = 0.10 * scale;
        segments.push({ start: t, end: t + dur, pose: POSE_TABLE[cCls], sylIdx, text: s.text });
        t += dur;
      }
    }
    syllables.push({ text: s.text, start: sylStart, end: t });
  }

  const endPad = 0.26;
  segments.push({ start: t, end: t + endPad, pose: REST_POSE, sylIdx: -1, text: '' });
  t += endPad;
  return { duration: Math.max(0.8, t), segments, syllables };
}

function lerpPose(a, b, u) {
  const k = 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, u)));
  const out = {};
  for (const key in REST_POSE) out[key] = a[key] + (b[key] - a[key]) * k;
  return out;
}

function evaluateTrack(track, t) {
  const segs = track.segments;
  if (!segs.length) return { pose: REST_POSE, sylIdx: -1, restWeight: 1 };
  let idx = segs.length - 1;
  for (let i = 0; i < segs.length; i++) {
    if (t <= segs[i].end) { idx = i; break; }
  }
  const cur = segs[idx];
  const dur = Math.max(0.01, cur.end - cur.start);
  const local = (t - cur.start) / dur;
  const prev = idx > 0 ? segs[idx - 1].pose : REST_POSE;
  const next = idx < segs.length - 1 ? segs[idx + 1].pose : REST_POSE;
  let pose = cur.pose;
  if (local < 0.35) pose = lerpPose(prev, cur.pose, (local + 0.35) / 0.7);
  else if (local > 0.72) pose = lerpPose(cur.pose, next, (local - 0.72) / 0.56);
  const isRest = cur.sylIdx < 0 && pose.closure > 0.92 && pose.jaw < 0.05 && pose.round < 0.02 && pose.width < 0.02;
  return { pose, sylIdx: cur.sylIdx, restWeight: isRest ? 1 : 0 };
}

/* ── WebGL 확인 및 GLB 단일 캐시 ── */
let cachedWebGL = null;
export function hasWebGL() {
  if (cachedWebGL !== null) return cachedWebGL;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    cachedWebGL = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    cachedWebGL = false;
  }
  return cachedWebGL;
}

const glbCacheMap = new Map();
const glbProgressMap = new Map();

function trackUrlProgress(url, fn) {
  let entry = glbProgressMap.get(url);
  if (!entry) {
    entry = { loaded: 0, total: 0, done: false, listeners: new Set() };
    glbProgressMap.set(url, entry);
  }
  entry.listeners.add(fn);
  fn(entry.loaded, entry.total, entry.done);
  return () => entry.listeners.delete(fn);
}

function fetchGlb(url, { priority = 'high' } = {}) {
  if (glbCacheMap.has(url)) return glbCacheMap.get(url);
  let prog = glbProgressMap.get(url);
  if (!prog) {
    prog = { loaded: 0, total: 0, done: false, listeners: new Set() };
    glbProgressMap.set(url, prog);
  }
  const emit = () => { for (const fn of prog.listeners) fn(prog.loaded, prog.total, prog.done); };
  const p = (async () => {
    try {
      const opts = { credentials: 'same-origin' };
      try { opts.priority = priority; } catch {}
      const res = await fetch(url, opts);
      if (!res.ok) return { ok: false, reason: 'missing' };
      prog.total = Number(res.headers.get('content-length') || 0);
      emit();
      let buf;
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const chunks = [];
        let loaded = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          loaded += value.byteLength;
          prog.loaded = loaded;
          emit();
        }
        const merged = new Uint8Array(loaded);
        let offset = 0;
        for (const c of chunks) { merged.set(c, offset); offset += c.byteLength; }
        buf = merged.buffer;
      } else {
        buf = await res.arrayBuffer();
        prog.loaded = buf.byteLength;
        if (!prog.total) prog.total = buf.byteLength;
      }
      prog.done = true;
      emit();
      const magic = buf.byteLength >= 4 ? new DataView(buf).getUint32(0, true) : 0;
      if (magic !== 0x46546c67) return { ok: false, reason: 'invalid' };
      return { ok: true, buf };
    } catch {
      glbCacheMap.delete(url);
      return { ok: false, reason: 'offline' };
    }
  })();
  glbCacheMap.set(url, p);
  return p;
}

export function loadHeadBuffer({ hq = false } = {}) {
  const qs = new URLSearchParams(location.search);
  const hashQ = new URLSearchParams((location.hash.split('?')[1]) || '');
  if (qs.get('no3d') === '1' || hashQ.get('no3d') === '1') {
    return Promise.resolve({ ok: false, reason: 'forced' });
  }
  if (location.protocol === 'file:' || !hasWebGL()) {
    return Promise.resolve({ ok: false, reason: 'unavailable' });
  }
  const url = hq ? MH_HEAD_HQ_URL : MH_HEAD_LITE_URL;
  return fetchGlb(url, { priority: hq ? 'low' : 'high' }).then((r) => (!r.ok && url !== MH_WEB_URL ? fetchGlb(MH_WEB_URL, { priority: hq ? 'low' : 'high' }) : r));
}

function loadOutfitBuffer({ hq = false } = {}) {
  if (location.protocol === 'file:' || !hasWebGL()) return Promise.resolve({ ok: false, reason: 'unavailable' });
  const url = hq ? (pickUpgradeOutfitUrl() || MH_OUTFIT_HQ_URL) : pickInitialOutfitUrl();
  return fetchGlb(url, { priority: hq ? 'low' : 'high' }).then((r) => (!r.ok && url !== MH_OUTFIT_MOBILE_URL ? fetchGlb(MH_OUTFIT_MOBILE_URL, { priority: 'high' }) : r));
}

if (typeof window !== 'undefined' && location.protocol !== 'file:' && hasWebGL()) {
  loadHeadBuffer({ hq: false });
  loadOutfitBuffer({ hq: false });
}

let dc2LoaderStyleInjected = false;
function mountLipLoaderOverlay(canvas) {
  const parent = canvas?.parentElement;
  if (!parent || typeof document === 'undefined') return { setProgress() {}, done() {}, destroy() {} };
  if (!dc2LoaderStyleInjected) {
    dc2LoaderStyleInjected = true;
    const st = document.createElement('style');
    st.textContent = `
      .liplab-3d-loader{position:absolute;inset:0;z-index:6;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:radial-gradient(circle at 50% 42%,rgba(255,255,255,.88),var(--c-brand-tint,#EFF6FF) 58%,var(--c-bg,#F3F4F6) 100%);pointer-events:none;transition:opacity .26s ease;}
      .liplab-3d-loader.is-done{opacity:0;}
      .liplab-3d-loader svg{width:132px;height:86px;overflow:visible;}
      .liplab-lip-breath{transform-origin:80px 44px;animation:liplabLipBreath 2.1s ease-in-out infinite;}
      .liplab-lip-ring{stroke-dasharray:264;stroke-dashoffset:264;transition:stroke-dashoffset .18s ease-out;}
      .liplab-3d-loader-bar{width:128px;height:4px;border-radius:999px;background:rgba(15,23,42,.10);overflow:hidden;}
      .liplab-3d-loader-fill{height:100%;width:6%;border-radius:999px;background:var(--c-brand,#155DFC);transition:width .16s ease-out;}
      .liplab-3d-loader-txt{font:600 13px/1.3 -apple-system,BlinkMacSystemFont,"Pretendard","Malgun Gothic",sans-serif;color:var(--c-muted,#475569);letter-spacing:-0.01em;}
      @keyframes liplabLipBreath{0%,100%{transform:scaleY(1);}50%{transform:scaleY(1.13);}}
      @media (prefers-reduced-motion:reduce){.liplab-lip-breath{animation:none;}}
    `;
    document.head.appendChild(st);
  }
  if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  const el = document.createElement('div');
  el.className = 'liplab-3d-loader';
  el.innerHTML = `
    <svg viewBox="0 0 160 88" fill="none" aria-hidden="true">
      <ellipse cx="80" cy="44" rx="64" ry="34" stroke="rgba(21,93,252,0.14)" stroke-width="2" />
      <ellipse class="liplab-lip-ring" cx="80" cy="44" rx="64" ry="34" stroke="var(--c-brand,#155DFC)" stroke-width="2.4" stroke-linecap="round" />
      <g class="liplab-lip-breath">
        <path d="M34 44 C46 31, 64 29, 73 35 C77 37.5, 83 37.5, 87 35 C96 29, 114 31, 126 44" stroke="var(--c-brand,#155DFC)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M34 44 C48 59, 66 63, 80 63 C94 63, 112 59, 126 44" stroke="var(--c-brand,#155DFC)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M40 44 C56 47.5, 104 47.5, 120 44" stroke="var(--c-ink,#0F172A)" stroke-opacity="0.45" stroke-width="1.8" stroke-linecap="round" />
      </g>
    </svg>
    <div class="liplab-3d-loader-bar"><div class="liplab-3d-loader-fill"></div></div>
    <div class="liplab-3d-loader-txt">3D 입모양 준비 중 · 0%</div>
  `;
  parent.appendChild(el);
  const ring = el.querySelector('.liplab-lip-ring');
  const fill = el.querySelector('.liplab-3d-loader-fill');
  const txt = el.querySelector('.liplab-3d-loader-txt');
  let removed = false;
  return {
    setProgress(pct) {
      if (removed) return;
      const p = Math.max(0, Math.min(100, Math.round(pct)));
      if (ring) ring.style.strokeDashoffset = String(264 - (264 * p) / 100);
      if (fill) fill.style.width = `${Math.max(6, p)}%`;
      if (txt) txt.textContent = p >= 99 ? '3D 얼굴 그리는 중…' : `3D 입모양 준비 중 · ${p}%`;
    },
    done() {
      if (removed) return;
      this.setProgress(100);
      el.classList.add('is-done');
      setTimeout(() => { if (!removed) { removed = true; el.remove(); } }, 280);
    },
    destroy() { if (!removed) { removed = true; el.remove(); } },
  };
}

/* ── MetaHuman ARKit 모프 적용 (rig.ts METAHUMAN_RIG) ── */
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function poseToMorphs(p, { blink = 0, restWeight = 0, gazeX = 0, gazeY = 0 } = {}) {
  const open = 1 - clamp01(p.closure);
  const lipPartOpen = p.lipPart * open;
  const upperLipOpen = p.upperLip * open;
  const jawOpenLips = p.jaw * open;
  const tipReach = p.tongueTip * Math.max(0, p.jaw);
  const rw = clamp01(restWeight);
  const smile = clamp01(clamp01(p.width * 0.22) + rw * 0.24);
  const browSoft = 0.04 + rw * 0.05;
  const gxPos = Math.max(0, gazeX);
  const gxNeg = Math.max(0, -gazeX);
  const gyPos = Math.max(0, gazeY);
  const gyNeg = Math.max(0, -gazeY);
  return {
    jawOpen: clamp01(p.jaw),
    mouthClose: clamp01(p.closure * p.jaw),
    mouthPressLeft: clamp01(p.press * 0.6),
    mouthPressRight: clamp01(p.press * 0.6),
    mouthStretchLeft: clamp01(p.width * 0.55),
    mouthStretchRight: clamp01(p.width * 0.55),
    mouthSmileLeft: smile,
    mouthSmileRight: smile,
    mouthDimpleLeft: rw * 0.08,
    mouthDimpleRight: rw * 0.08,
    mouthPucker: clamp01(p.round * 1.45 + p.protrude * 0.45),
    mouthFunnel: clamp01(p.protrude * 1.25),
    mouthShrugUpper: clamp01(p.protrude * 0.1),
    mouthUpperUpLeft: clamp01(upperLipOpen * 0.55 + lipPartOpen * 0.3),
    mouthUpperUpRight: clamp01(upperLipOpen * 0.55 + lipPartOpen * 0.3),
    mouthLowerDownLeft: clamp01(lipPartOpen * 0.8 + jawOpenLips * 0.25),
    mouthLowerDownRight: clamp01(lipPartOpen * 0.8 + jawOpenLips * 0.25),
    cheekSquintLeft: rw * 0.14,
    cheekSquintRight: rw * 0.14,
    eyeSquintLeft: rw * 0.07,
    eyeSquintRight: rw * 0.07,
    browInnerUp: browSoft,
    browOuterUpLeft: browSoft * 0.7,
    browOuterUpRight: browSoft * 0.7,
    eyeBlinkLeft: clamp01(blink),
    eyeBlinkRight: clamp01(blink),
    eyeLookOutLeft: gxPos,
    eyeLookInRight: gxPos,
    eyeLookInLeft: gxNeg,
    eyeLookOutRight: gxNeg,
    eyeLookUpLeft: gyPos,
    eyeLookUpRight: gyPos,
    eyeLookDownLeft: gyNeg,
    eyeLookDownRight: gyNeg,
    tongueAlveolar: clamp01(p.tongueTip * 0.8 + tipReach * 0.6),
    tongueVelar: clamp01(p.tongueBody * 0.9),
  };
}

function createStudioBackdropTexture() {
  const cs = getComputedStyle(document.documentElement);
  const pick = (v, fb) => (cs.getPropertyValue(v) || '').trim() || fb;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const vg = ctx.createLinearGradient(0, 0, 0, 512);
  vg.addColorStop(0, pick('--c-brand-tint', '#EFF6FF'));
  vg.addColorStop(0.55, pick('--c-stage', '#FFFFFF'));
  vg.addColorStop(1, pick('--c-bg', '#F3F4F6'));
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, 512, 512);
  const rg = ctx.createRadialGradient(256, 215, 36, 256, 240, 350);
  rg.addColorStop(0, 'rgba(255, 255, 255, 0.65)');
  rg.addColorStop(0.55, 'rgba(241, 245, 249, 0.18)');
  rg.addColorStop(1, 'rgba(100, 116, 139, 0.14)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeHairPhysicalMaterial(srcMat, tanMap, { softPass = false } = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    map: srcMat.map || null,
    normalMap: srcMat.normalMap || null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    vertexColors: true,
    roughness: softPass ? 0.62 : 0.56,
    metalness: 0.0,
    specularIntensity: 0.16,
    specularColor: new THREE.Color(0x52392b),
    anisotropy: 0.32,
    anisotropyRotation: Math.PI * 0.5,
    sheen: 0.0,
    envMapIntensity: 0.07,
    side: THREE.DoubleSide,
    transparent: softPass,
    depthWrite: !softPass,
    alphaTest: softPass ? 0.02 : 0.34,
    opacity: softPass ? 0.92 : 1.0,
  });
  mat.customProgramCacheKey = () => `liplab-dc2-hair-${softPass ? 'soft' : 'core'}-${tanMap ? 1 : 0}`;
  mat.onBeforeCompile = (shader) => {
    if (tanMap) shader.uniforms.uHairTanMap = { value: tanMap };
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>\n${tanMap ? 'uniform sampler2D uHairTanMap;' : ''}`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      {
        vec3 tanTex = ${tanMap ? 'texture2D(uHairTanMap, vMapUv).rgb * 2.0 - 1.0' : 'vec3(0.0)'};
        vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vec3 rightV = cross(upV, geometryNormal);
        float rLen = length(rightV);
        rightV = rLen > 0.001 ? rightV / rLen : vec3(1.0, 0.0, 0.0);
        vec3 bitanV = normalize(cross(geometryNormal, rightV));
        vec3 T = normalize(bitanV + rightV * (tanTex.r * 0.55) + geometryNormal * (tanTex.b * 0.14));
        vec3 V = normalize(geometryViewDir);
        vec3 L0 = normalize(directionalLights[0].direction);
        vec3 H0 = normalize(L0 + V);
        vec3 T1 = normalize(T + geometryNormal * (-0.08 + tanTex.g * 0.16));
        float d1 = clamp(dot(T1, H0), -1.0, 1.0);
        float s1 = pow(sqrt(max(0.0, 1.0 - d1 * d1)), 96.0);
        vec3 T2 = normalize(T + geometryNormal * (0.14 + tanTex.g * 0.14));
        float d2 = clamp(dot(T2, H0), -1.0, 1.0);
        float s2 = pow(sqrt(max(0.0, 1.0 - d2 * d2)), 28.0);
        float ndotl = smoothstep(-0.18, 0.55, dot(geometryNormal, L0));
        #ifdef USE_COLOR
          float hairAO = clamp(vColor.r, 0.25, 1.05);
        #else
          float hairAO = 0.85;
        #endif
        reflectedLight.directSpecular += (vec3(0.042, 0.032, 0.024) * s1 + vec3(0.056, 0.032, 0.018) * s2) * ndotl * hairAO;
        float fres = pow(1.0 - max(0.0, dot(geometryNormal, V)), 3.8);
        reflectedLight.indirectSpecular += vec3(0.018, 0.012, 0.008) * fres * hairAO;
      }
      #endif`,
    );
  };
  return mat;
}

function tuneOutfitMaterials(outfitRoot) {
  const toAdd = [];
  outfitRoot.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    const src = o.material;
    if (!src) return;
    if (o.name === 'hair_cards') {
      const tanMap = src.emissiveMap || null;
      o.material = makeHairPhysicalMaterial(src, tanMap, { softPass: false });
      o.renderOrder = 3;
      const softMesh = new THREE.Mesh(o.geometry, makeHairPhysicalMaterial(src, tanMap, { softPass: true }));
      softMesh.name = 'hair_cards_soft';
      softMesh.frustumCulled = false;
      softMesh.renderOrder = 5;
      toAdd.push({ parent: o.parent, mesh: softMesh });
      src.dispose?.();
    } else if (o.name === 'hair_scalp_shell') {
      const makeScalpMat = (soft) => new THREE.MeshPhysicalMaterial({
        map: src.map || null,
        normalMap: src.normalMap || null,
        normalScale: new THREE.Vector2(0.45, 0.45),
        vertexColors: !!o.geometry?.attributes?.color,
        roughness: 0.86,
        metalness: 0.0,
        specularIntensity: 0.10,
        specularColor: new THREE.Color(0x3a261b),
        sheen: 0.0,
        envMapIntensity: 0.05,
        side: THREE.FrontSide,
        transparent: soft,
        depthWrite: !soft,
        alphaTest: soft ? 0.01 : 0.84,
      });
      o.material = makeScalpMat(false);
      o.renderOrder = 1;
      const softScalp = new THREE.Mesh(o.geometry, makeScalpMat(true));
      softScalp.name = 'hair_scalp_shell_soft';
      softScalp.frustumCulled = false;
      softScalp.renderOrder = 2;
      toAdd.push({ parent: o.parent, mesh: softScalp });
      src.dispose?.();
    } else if (o.name === 'hair_helmet') {
      src.transparent = true;
      src.depthWrite = false;
      src.side = THREE.DoubleSide;
      src.roughness = 0.82;
      src.envMapIntensity = 0.32;
      o.renderOrder = 1;
      src.needsUpdate = true;
    } else if (o.name === 'eyebrows_cards') {
      src.transparent = true;
      src.depthWrite = false;
      src.alphaTest = 0.03;
      src.side = THREE.DoubleSide;
      src.roughness = 0.78;
      src.envMapIntensity = 0.35;
      src.polygonOffset = true;
      src.polygonOffsetFactor = -1;
      o.renderOrder = 4;
      src.needsUpdate = true;
    } else if (o.name === 'sweater_knit') {
      const clothMat = new THREE.MeshPhysicalMaterial({
        map: src.map || null,
        normalMap: src.normalMap || null,
        normalScale: new THREE.Vector2(0.92, 0.92),
        roughnessMap: src.roughnessMap || null,
        aoMap: src.aoMap || null,
        aoMapIntensity: 0.78,
        vertexColors: !!o.geometry?.attributes?.color,
        roughness: 1.0,
        metalness: 0.0,
        sheen: 0.54,
        sheenRoughness: 0.72,
        sheenColor: new THREE.Color(0x7d8fa6),
        envMapIntensity: 0.36,
        side: THREE.DoubleSide,
      });
      o.material = clothMat;
      src.dispose?.();
    } else if (o.name.endsWith('_contact_ao')) {
      o.material = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        side: THREE.FrontSide,
      });
      o.renderOrder = 1;
      src.dispose?.();
    }
  });
  for (const item of toAdd) if (item.parent) item.parent.add(item.mesh);
}

/**
 * 캔버스에 실시간 3D MetaHuman 두상을 올린다.
 * 반환값: { ok: true, setCamera(name), play(text, opts), setPoseText(text, ratio), stop(), dispose() }
 *      또는 { ok: false, reason }
 */
export async function mountHead3D(canvas, { initialCamera = 'mouth', initialText = '우유', initialRatio = 0.45 } = {}) {
  const lipLoader = mountLipLoaderOverlay(canvas);
  const initHeadUrl = MH_HEAD_LITE_URL;
  const initOutfitUrl = pickInitialOutfitUrl();
  const progState = { hL: 0, hT: 2050000, oL: 0, oT: 1600000 };
  const updatePct = () => {
    const tot = Math.max(1, progState.hT + progState.oT);
    lipLoader.setProgress((Math.min(tot, progState.hL + progState.oL) / tot) * 96);
  };
  const unsubH = trackUrlProgress(initHeadUrl, (l, t) => { progState.hL = l; if (t > 0) progState.hT = t; updatePct(); });
  const unsubO = trackUrlProgress(initOutfitUrl, (l, t) => { progState.oL = l; if (t > 0) progState.oT = t; updatePct(); });

  const [res, outfitRes] = await Promise.all([loadHeadBuffer({ hq: false }), loadOutfitBuffer({ hq: false })]);
  unsubH();
  unsubO();
  if (!res.ok) {
    lipLoader.destroy();
    return { ok: false, reason: res.reason };
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    lipLoader.destroy();
    return { ok: false, reason: 'webgl' };
  }

  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.04;

  const scene = new THREE.Scene();
  const backdropTex = createStudioBackdropTexture();
  scene.background = backdropTex;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.34;
  pmrem.dispose();

  // 부드러운 인물 스튜디오 조명
  const key = new THREE.DirectionalLight(0xfff2e4, 2.55);
  key.position.set(0.65, 2.05, 1.45);
  const fill = new THREE.DirectionalLight(0xedf4ff, 1.12);
  fill.position.set(-1.35, 1.65, 1.35);
  const beauty = new THREE.DirectionalLight(0xfff4ea, 0.42);
  beauty.position.set(0.0, 1.12, 1.35);
  const rim = new THREE.DirectionalLight(0xfff8f0, 1.65);
  rim.position.set(-0.55, 2.15, -1.30);
  const bounce = new THREE.HemisphereLight(0xfffaf5, 0xd8d2cb, 0.65);
  scene.add(key, fill, beauty, rim, bounce);

  const camera = new THREE.PerspectiveCamera(20, 1, 0.01, 10);

  let gltf;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  try {
    gltf = await loader.parseAsync(res.buf.slice(0), '');
  } catch {
    lipLoader.destroy();
    backdropTex.dispose();
    envTex.dispose();
    renderer.dispose();
    return { ok: false, reason: 'parse' };
  }

  const root = gltf.scene;
  const pivotY = 1.45;
  const headRig = new THREE.Group();
  headRig.position.set(0, pivotY, 0);
  root.position.set(0, -pivotY, 0);
  headRig.add(root);
  scene.add(headRig);

  const torsoRig = new THREE.Group();
  scene.add(torsoRig);

  let curHeadRoot = root;
  let curOutfitHead = null;
  let curOutfitTorso = null;
  const attachOutfit = (oScene) => {
    tuneOutfitMaterials(oScene);
    const headAttach = oScene.getObjectByName('HeadAttach');
    const torsoAttach = oScene.getObjectByName('TorsoAttach');
    if (headAttach) { headAttach.position.y -= pivotY; headRig.add(headAttach); curOutfitHead = headAttach; }
    if (torsoAttach) { torsoRig.add(torsoAttach); curOutfitTorso = torsoAttach; }
    if (!headAttach && !torsoAttach) { oScene.position.y -= pivotY; headRig.add(oScene); curOutfitHead = oScene; }
  };

  if (outfitRes.ok) {
    try {
      const oGltf = await loader.parseAsync(outfitRes.buf.slice(0), '');
      attachOutfit(oGltf.scene);
    } catch {
      // 보조 의상 실패 시 두상만으로 정상 렌더
    }
  }

  scene.updateMatrixWorld(true);

  const faceBindings = new Map();
  const tongueBindings = new Map();
  const combos = [];

  const bindMorphs = (targetRoot) => {
    faceBindings.clear();
    tongueBindings.clear();
    combos.length = 0;
    targetRoot.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      const dict = o.morphTargetDictionary;
      const infl = o.morphTargetInfluences;
      if (!dict || !infl) return;
      const isTeeth = o.name === 'teeth_lod0_mesh';
      for (const [k, idx] of Object.entries(dict)) {
        const parts = k.split('__');
        if (parts.length > 1) {
          combos.push({ infl, idx, parts });
          continue;
        }
        if (isTeeth && (k === 'tongueAlveolar' || k === 'tongueVelar')) {
          const list = tongueBindings.get(k) || [];
          list.push({ infl, idx });
          tongueBindings.set(k, list);
        }
        const list = faceBindings.get(k) || [];
        list.push({ infl, idx });
        faceBindings.set(k, list);
      }
    });
  };
  bindMorphs(curHeadRoot);
  lipLoader.done();

  // 2단계(PC 고품질판): 뒤에서 받아 자연스럽게 교체
  if (pickUpgradeOutfitUrl()) {
    (async () => {
      try {
        const [hqHeadRes, hqOutfitRes] = await Promise.all([loadHeadBuffer({ hq: true }), loadOutfitBuffer({ hq: true })]);
        const disposeSub = (obj) => {
          if (!obj) return;
          obj.parent?.remove(obj);
          obj.traverse((o) => {
            if (!o.isMesh) return;
            o.geometry?.dispose?.();
            (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
              if (!m) return;
              for (const v of Object.values(m)) if (v && typeof v.dispose === 'function') v.dispose();
              m.dispose?.();
            });
          });
        };
        if (hqHeadRes.ok) {
          const hqGltf = await loader.parseAsync(hqHeadRes.buf.slice(0), '');
          const nextHead = hqGltf.scene;
          nextHead.position.set(0, -pivotY, 0);
          disposeSub(curHeadRoot);
          curHeadRoot = nextHead;
          headRig.add(curHeadRoot);
          bindMorphs(curHeadRoot);
        }
        if (hqOutfitRes.ok) {
          const oGltf = await loader.parseAsync(hqOutfitRes.buf.slice(0), '');
          disposeSub(curOutfitHead);
          disposeSub(curOutfitTorso);
          curOutfitHead = null;
          curOutfitTorso = null;
          attachOutfit(oGltf.scene);
        }
      } catch {}
    })();
  }

  // 랜드마크 기반 구도 계산
  const centerOf = (name, fb) => {
    const obj = root.getObjectByName(name);
    return obj ? new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3()) : fb.clone();
  };
  const eyeL = centerOf('eyeLeft_lod0_mesh', new THREE.Vector3(0.032, 1.609, 0.097));
  const eyeR = centerOf('eyeRight_lod0_mesh', new THREE.Vector3(-0.032, 1.609, 0.097));
  const teeth = centerOf('teeth_lod0_mesh', new THREE.Vector3(0, 1.534, 0.08));
  const headCenter = centerOf('head_lod0_mesh', new THREE.Vector3(0, 1.53, 0.02));
  headCenter.y = eyeL.y - 0.08;

  const eyes = eyeL.clone().add(eyeR).multiplyScalar(0.5);
  const iod = Math.max(0.04, eyeL.distanceTo(eyeR));
  const fwd = eyes.clone().sub(headCenter).setY(0).normalize();
  if (fwd.lengthSq() < 0.5) fwd.set(0, 0, 1);
  const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), fwd).normalize();

  const mouth = teeth.clone().addScaledVector(fwd, 0.45 * iod);
  mouth.y = teeth.y + 0.002;
  const frontTarget = eyes.clone().lerp(mouth, 0.76).addScaledVector(fwd, -0.08 * iod);
  const at = (target, dir, dist, lift = 0) => target.clone().addScaledVector(dir, dist).add(new THREE.Vector3(0, lift, 0));
  const sideDir = fwd.clone().multiplyScalar(Math.cos((72 * Math.PI) / 180)).addScaledVector(side, Math.sin((72 * Math.PI) / 180));

  const shots = {
    front: { pos: at(frontTarget, fwd, 8.2 * iod, 0.03 * iod), target: frontTarget, height: 4.25 * iod, width: 3.15 * iod },
    mouth: { pos: at(mouth, fwd, 6 * iod, 0.06 * iod), target: mouth, height: 1.55 * iod, width: 1.75 * iod },
    side: { pos: at(mouth.clone().addScaledVector(fwd, -0.35 * iod), sideDir, 7.6 * iod, 0.06 * iod), target: mouth.clone().addScaledVector(fwd, -0.35 * iod), height: 2.55 * iod, width: 2.55 * iod },
  };

  let aspect = 1;
  let curCam = initialCamera;
  let disposed = false;
  let raf = 0;
  let activePlay = null;
  let currentPose = REST_POSE;
  let currentRestW = 1;
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  let idleTime = 0;
  let lastNow = 0;
  let nextBlinkAt = 3.2 + Math.random() * 2.6;
  let blinkActiveT = -1;
  let gazeX = 0;
  let gazeY = 0;
  let gazeTargetX = 0;
  let gazeTargetY = 0;
  let nextGazeAt = 2.0 + Math.random() * 2.0;

  function place(name) {
    curCam = shots[name] ? name : 'mouth';
    const s = shots[curCam];
    camera.position.copy(s.pos);
    camera.lookAt(s.target);
    const d = s.pos.distanceTo(s.target);
    const vH = 2 * Math.atan(s.height / 2 / d);
    const vW = 2 * Math.atan(s.width / 2 / d / Math.max(0.3, aspect));
    camera.fov = THREE.MathUtils.radToDeg(Math.max(vH, vW));
    camera.updateProjectionMatrix();
  }

  function applyPose(p, opts = {}) {
    const m = poseToMorphs(p, opts);
    for (const [k, list] of faceBindings) {
      const v = m[k] ?? 0;
      for (const b of list) b.infl[b.idx] = v;
    }
    for (const [k, list] of tongueBindings) {
      const v = m[k] ?? 0;
      for (const b of list) b.infl[b.idx] = v;
    }
    for (const c of combos) {
      let w = 1;
      for (const part of c.parts) w *= Math.max(0, m[part] ?? 0);
      c.infl[c.idx] = w;
    }
  }

  function renderOnce() {
    if (disposed) return;
    renderer.render(scene, camera);
  }

  let lastRenderNow = 0;

  function tick(now) {
    if (disposed) { raf = 0; return; }
    if (document.hidden || canvas.offsetParent === null) { lastNow = 0; raf = requestAnimationFrame(tick); return; }
    if (!activePlay && now - lastRenderNow < 33) { raf = requestAnimationFrame(tick); return; }
    lastRenderNow = now;
    if (!lastNow) lastNow = now;
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    idleTime += dt;

    let blink = 0;
    if (blinkActiveT >= 0) {
      blinkActiveT += dt;
      if (blinkActiveT >= 0.19) {
        blinkActiveT = -1;
        nextBlinkAt = idleTime + 3.0 + Math.random() * 3.0;
      } else {
        const u = blinkActiveT / 0.19;
        blink = u < 0.38 ? Math.sin((u / 0.38) * Math.PI * 0.5) : Math.cos(((u - 0.38) / 0.62) * Math.PI * 0.5);
      }
    } else if (idleTime >= nextBlinkAt) {
      blinkActiveT = 0;
    }

    if (idleTime >= nextGazeAt) {
      gazeTargetX = (Math.random() - 0.5) * 0.11;
      gazeTargetY = (Math.random() - 0.5) * 0.07;
      nextGazeAt = idleTime + 2.2 + Math.random() * 2.6;
    }
    const gLerp = Math.min(1, dt * 4.5);
    gazeX += (gazeTargetX - gazeX) * gLerp;
    gazeY += (gazeTargetY - gazeY) * gLerp;

    if (activePlay) {
      const elapsed = (now - activePlay.start) / 1000;
      const t = Math.min(activePlay.track.duration, elapsed);
      const ev = evaluateTrack(activePlay.track, t);
      currentPose = ev.pose;
      currentRestW = ev.restWeight;
      activePlay.onProgress?.({ t, duration: activePlay.track.duration, ratio: t / activePlay.track.duration, sylIdx: ev.sylIdx, syllables: activePlay.track.syllables });
      if (elapsed >= activePlay.track.duration) {
        const doneCb = activePlay.onEnd;
        activePlay = null;
        doneCb?.();
      }
    }

    const damp = curCam === 'mouth' ? 0.25 : activePlay ? 0.45 : 1.0;
    if (!reduceMotion) {
      const breath = Math.sin(idleTime * 1.38);
      headRig.rotation.x = (breath * 0.0065 + Math.sin(idleTime * 0.62) * 0.003) * damp;
      headRig.rotation.y = Math.sin(idleTime * 0.82 + 0.7) * 0.011 * damp;
      headRig.rotation.z = Math.sin(idleTime * 0.56 + 1.4) * 0.006 * damp;
      torsoRig.position.y = breath * 0.0012 * damp;
    }

    applyPose(currentPose, { blink, restWeight: currentRestW, gazeX, gazeY });
    renderOnce();
    raf = requestAnimationFrame(tick);
  }

  function resize() {
    if (disposed) return;
    const r = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    aspect = w / h;
    camera.aspect = aspect;
    place(curCam);
    renderOnce();
  }

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  function setPoseText(text, ratio = 0.45) {
    const tr = buildLipTrack(text, 1);
    const ev = evaluateTrack(tr, tr.duration * ratio);
    currentPose = ev.pose;
    currentRestW = ev.restWeight;
    applyPose(currentPose, { blink: 0, restWeight: currentRestW, gazeX, gazeY });
    renderOnce();
  }

  function stop() {
    activePlay = null;
  }

  function play(text, { speed = 1, onProgress, onEnd } = {}) {
    const track = buildLipTrack(text, speed);
    activePlay = { track, start: performance.now(), onProgress, onEnd };
    if (!raf && !disposed) raf = requestAnimationFrame(tick);
  }

  setPoseText(initialText, initialRatio);
  if (!reduceMotion) raf = requestAnimationFrame(tick);

  return {
    ok: true,
    setCamera(name) { place(name); renderOnce(); },
    setPoseText,
    play,
    stop,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      raf = 0;
      activePlay = null;
      ro.disconnect();
      scene.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry?.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((mat) => {
          for (const v of Object.values(mat)) if (v && v.isTexture) v.dispose();
          mat?.dispose?.();
        });
      });
      backdropTex.dispose();
      envTex.dispose();
      renderer.dispose();
    },
  };
}
