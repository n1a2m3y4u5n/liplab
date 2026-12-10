// DC2 · 실시간 3D 얼굴 엔진 (P3 독화 문제 · P4 독화 비교/아무 말 입모양 · P9 대화 공용)
// - apps/web/src (Head3DMover, headScene, look, avatar-motion METAHUMAN_RIG/table) 기반
// - 같은 출처의 /dev-model/mh_head_web.glb와 보조 의상·헤어(/dev-model/mh_outfit_web.glb)를 받아 three.js(MIT)로 그린다.
// - 파일이 없거나 WebGL이 지원되지 않으면 즉시 fallback으로 넘겨 ia.md '3D 미지원' 상태를 띄운다.

const MODEL_URL = '/dev-model/mh_head_web.glb';
const OUTFIT_HQ_URL = '/dev-model/mh_outfit_hq.glb';
const OUTFIT_MOBILE_URL = '/dev-model/mh_outfit_web.glb';

function pickOutfitUrl() {
  try {
    const qs = new URLSearchParams(location.search);
    const hashQ = new URLSearchParams((location.hash.split('?')[1]) || '');
    const ov = qs.get('outfit') || hashQ.get('outfit');
    if (ov && /^[a-z0-9_-]+$/.test(ov)) return `/dev-model/${ov}.glb`;
    const ua = navigator.userAgent || '';
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua)
      || (window.matchMedia?.('(pointer: coarse)')?.matches && Math.min(window.innerWidth, window.innerHeight) < 768);
    const cores = navigator.hardwareConcurrency || 4;
    return (!isMobile && cores >= 4) ? OUTFIT_HQ_URL : OUTFIT_MOBILE_URL;
  } catch {
    return OUTFIT_MOBILE_URL;
  }
}

const ONSETS = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const VOWELS = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const CODAS = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const VOWEL_PARTS = {
  ㅏ: [null, 'ㅏ'], ㅐ: [null, 'ㅐ'], ㅑ: ['j', 'ㅏ'], ㅒ: ['j', 'ㅐ'], ㅓ: [null, 'ㅓ'], ㅔ: [null, 'ㅔ'],
  ㅕ: ['j', 'ㅓ'], ㅖ: ['j', 'ㅔ'], ㅗ: [null, 'ㅗ'], ㅘ: ['w', 'ㅏ'], ㅙ: ['w', 'ㅐ'], ㅚ: ['w', 'ㅔ'],
  ㅛ: ['j', 'ㅗ'], ㅜ: [null, 'ㅜ'], ㅝ: ['w', 'ㅓ'], ㅞ: ['w', 'ㅔ'], ㅟ: ['w', 'ㅣ'], ㅠ: ['j', 'ㅜ'],
  ㅡ: [null, 'ㅡ'], ㅢ: ['ɰ', 'ㅣ'], ㅣ: [null, 'ㅣ'],
};
const ASPIRATED = new Set(['ㅍ', 'ㅌ', 'ㅋ', 'ㅊ']);

const REST = { jaw: 0.02, lipPart: 0, width: 0, round: 0, protrude: 0, philtrum: 0, upperLip: 0, closure: 1, press: 0.05, tongueTip: 0, tongueBody: 0.1 };
const VISEME = {
  ㅏ: { jaw: 0.45, lipPart: 0.06, width: 0.10, upperLip: 0.08, round: 0, protrude: 0.04, philtrum: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 0 },
  ㅓ: { jaw: 0.32, lipPart: 0.05, width: 0.02, upperLip: 0.04, round: 0.06, protrude: 0.10, philtrum: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.15 },
  ㅗ: { jaw: 0.30, lipPart: 0.04, width: 0, upperLip: 0, round: 0.52, protrude: 0.80, philtrum: 0.20, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.30 },
  ㅜ: { jaw: 0.11, lipPart: 0.06, width: 0, upperLip: 0, round: 0.75, protrude: 0.45, philtrum: 0.55, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.55 },
  ㅡ: { jaw: 0.12, lipPart: 0.05, width: 0.18, upperLip: 0.06, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.50 },
  ㅣ: { jaw: 0.09, lipPart: 0.06, width: 0.32, upperLip: 0.22, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 0.1, tongueBody: 0.45 },
  ㅔ: { jaw: 0.28, lipPart: 0.05, width: 0.18, upperLip: 0.12, round: 0, protrude: 0.02, philtrum: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.30 },
  ㅐ: { jaw: 0.28, lipPart: 0.05, width: 0.18, upperLip: 0.12, round: 0, protrude: 0.02, philtrum: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.30 },
  j: { jaw: 0.09, lipPart: 0.05, width: 0.30, upperLip: 0.16, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.50 },
  w: { jaw: 0.10, lipPart: 0.05, width: 0, upperLip: 0, round: 0.70, protrude: 0.42, philtrum: 0.45, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.50 },
  ɰ: { jaw: 0.10, lipPart: 0.05, width: 0.18, upperLip: 0.06, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.50 },
  ㅁ: { jaw: 0.07, lipPart: 0, width: 0, upperLip: 0, round: 0, protrude: 0, philtrum: 0, closure: 1, press: 0.15, tongueTip: 0, tongueBody: 0.2 },
  ㅂ: { jaw: 0.06, lipPart: 0, width: 0, upperLip: 0, round: 0, protrude: 0, philtrum: 0, closure: 1, press: 0.35, tongueTip: 0, tongueBody: 0.2 },
  ㅃ: { jaw: 0.05, lipPart: 0, width: 0, upperLip: 0, round: 0, protrude: 0, philtrum: 0, closure: 1, press: 0.72, tongueTip: 0, tongueBody: 0.2 },
  ㅍ: { jaw: 0.06, lipPart: 0, width: 0, upperLip: 0, round: 0, protrude: 0, philtrum: 0, closure: 1, press: 0.20, tongueTip: 0, tongueBody: 0.2 },
  'ㅍʰ': { jaw: 0.09, lipPart: 0.20, width: 0.04, upperLip: 0.06, round: 0.05, protrude: 0.05, philtrum: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.2 },
  ㄴ: { jaw: 0.14, lipPart: 0.05, width: 0, upperLip: 0.04, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 1, tongueBody: 0.2 },
  ㄷ: { jaw: 0.14, lipPart: 0.05, width: 0, upperLip: 0.04, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 1, tongueBody: 0.2 },
  ㄸ: { jaw: 0.12, lipPart: 0.04, width: 0, upperLip: 0.04, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 1, tongueBody: 0.2 },
  ㅌ: { jaw: 0.14, lipPart: 0.05, width: 0, upperLip: 0.04, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 1, tongueBody: 0.2 },
  ㅅ: { jaw: 0.05, lipPart: 0.12, width: 0.06, upperLip: 0.14, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 0.65, tongueBody: 0.25 },
  ㅆ: { jaw: 0.04, lipPart: 0.12, width: 0.08, upperLip: 0.16, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 0.70, tongueBody: 0.25 },
  ㅈ: { jaw: 0.06, lipPart: 0.10, width: 0, upperLip: 0.10, round: 0.10, protrude: 0.20, philtrum: 0, closure: 0, press: 0, tongueTip: 0.50, tongueBody: 0.55 },
  ㅉ: { jaw: 0.05, lipPart: 0.10, width: 0, upperLip: 0.10, round: 0.10, protrude: 0.22, philtrum: 0, closure: 0, press: 0, tongueTip: 0.55, tongueBody: 0.55 },
  ㅊ: { jaw: 0.06, lipPart: 0.10, width: 0, upperLip: 0.10, round: 0.10, protrude: 0.20, philtrum: 0, closure: 0, press: 0, tongueTip: 0.50, tongueBody: 0.55 },
  ㄹ: { jaw: 0.18, lipPart: 0.05, width: 0, upperLip: 0.04, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 1, tongueBody: 0.2 },
  ㄱ: { jaw: 0.16, lipPart: 0.04, width: 0, upperLip: 0, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 1 },
  ㄲ: { jaw: 0.14, lipPart: 0.04, width: 0, upperLip: 0, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 1 },
  ㅋ: { jaw: 0.16, lipPart: 0.04, width: 0, upperLip: 0, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 1 },
  ㅇ: { jaw: 0.16, lipPart: 0.04, width: 0, upperLip: 0, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.9 },
  ㅎ: { jaw: 0.20, lipPart: 0.06, width: 0, upperLip: 0, round: 0, protrude: 0, philtrum: 0, closure: 0, press: 0, tongueTip: 0, tongueBody: 0.2 },
};

const KEYS = Object.keys(REST);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 한글 문자열 → 입모양 키프레임 타임라인 + 음절 구간 */
export function buildMouthTrack(text) {
  const segs = [];
  const syllables = [];
  let t = 0.16;
  segs.push({ t0: 0, t1: t, p: REST, syl: -1 });

  const chars = [...String(text || '').normalize('NFC')];
  chars.forEach((ch) => {
    const code = ch.codePointAt(0) ?? 0;
    let onset = null;
    let vowel = null;
    let coda = null;
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const o = ONSETS[Math.floor(idx / 588)];
      onset = o === 'ㅇ' ? null : o;
      vowel = VOWELS[Math.floor((idx % 588) / 28)];
      const c = CODAS[idx % 28];
      coda = c || null;
    } else if (VOWELS.includes(ch)) {
      vowel = ch;
    } else if (ONSETS.includes(ch)) {
      onset = ch === 'ㅇ' ? null : ch;
      vowel = 'ㅡ';
    } else if (/\s/.test(ch)) {
      const dur = 0.11;
      segs.push({ t0: t, t1: t + dur, p: { ...REST, closure: 0.2, jaw: 0.06 }, syl: -1 });
      t += dur;
      return;
    } else {
      return;
    }

    const sIdx = syllables.length;
    const sStart = t;

    if (onset && VISEME[onset]) {
      const dur = onset === 'ㄹ' ? 0.06 : 0.095;
      segs.push({ t0: t, t1: t + dur, p: VISEME[onset], syl: sIdx });
      t += dur;
      if (onset === 'ㅍ') {
        segs.push({ t0: t, t1: t + 0.08, p: VISEME['ㅍʰ'], syl: sIdx });
        t += 0.08;
      } else if (ASPIRATED.has(onset)) {
        segs.push({ t0: t, t1: t + 0.055, p: { ...VISEME[onset], closure: 0, lipPart: 0.1 }, syl: sIdx });
        t += 0.055;
      }
    }

    if (vowel) {
      const [glide, nuc] = VOWEL_PARTS[vowel] ?? [null, 'ㅏ'];
      if (glide && VISEME[glide]) {
        const dur = 0.085;
        segs.push({ t0: t, t1: t + dur, p: VISEME[glide], syl: sIdx });
        t += dur;
      }
      const dur = 0.21;
      segs.push({ t0: t, t1: t + dur, p: VISEME[nuc] ?? REST, syl: sIdx });
      t += dur;
    }

    if (coda) {
      const rep = /[ㅁㅂㅍㅄㄿ]/.test(coda) ? (coda === 'ㅁ' ? 'ㅁ' : 'ㅂ') : /[ㄴㄷㅌㅅㅆㅈㅊㅎ]/.test(coda) ? 'ㄴ' : coda === 'ㄹ' ? 'ㄹ' : 'ㅇ';
      const dur = 0.085;
      segs.push({ t0: t, t1: t + dur, p: VISEME[rep] ?? REST, syl: sIdx });
      t += dur;
    }

    syllables.push({ text: ch, t0: sStart, t1: t });
  });

  segs.push({ t0: t, t1: t + 0.22, p: REST, syl: -1 });
  const duration = Math.max(0.6, t + 0.22);
  // 정지 대표 시점: 첫 모음의 한가운데
  const peak = segs.find((s) => s.syl === 0 && s.p.closure === 0) ?? segs[Math.min(1, segs.length - 1)];
  const stillT = peak ? (peak.t0 + peak.t1) * 0.5 : duration * 0.4;
  return { segs, syllables, duration, stillT };
}

function evalTrack(track, t) {
  const { segs } = track;
  let i = 0;
  while (i < segs.length - 1 && segs[i].t1 < t) i += 1;
  const cur = segs[i];
  const prev = segs[Math.max(0, i - 1)];
  const next = segs[Math.min(segs.length - 1, i + 1)];
  const mid = (cur.t0 + cur.t1) * 0.5;
  const out = {};
  if (t < mid && prev !== cur) {
    const span = Math.max(0.04, mid - (prev.t0 + prev.t1) * 0.5);
    const u = clamp01((t - (prev.t0 + prev.t1) * 0.5) / span);
    const e = 0.5 - 0.5 * Math.cos(Math.PI * u);
    for (const k of KEYS) out[k] = prev.p[k] + (cur.p[k] - prev.p[k]) * e;
  } else if (t >= mid && next !== cur) {
    const span = Math.max(0.04, (next.t0 + next.t1) * 0.5 - mid);
    const u = clamp01((t - mid) / span);
    const e = 0.5 - 0.5 * Math.cos(Math.PI * u);
    for (const k of KEYS) out[k] = cur.p[k] + (next.p[k] - cur.p[k]) * e;
  } else {
    for (const k of KEYS) out[k] = cur.p[k];
  }
  // 쉴 때 비율(1=완전 휴식, 0=발화 중): 말할 때 입모양 정확도를 100% 보존하기 위해 발화 구간은 0으로 고정
  const isRestSeg = cur.syl < 0 && out.closure > 0.92 && out.jaw < 0.05 && out.round < 0.02 && out.width < 0.02;
  const restWeight = isRestSeg ? 1 : 0;
  return { params: out, syl: cur.syl, restWeight };
}

/**
 * 입모양 매개변수 + 생동감 보조 표정(휴식 미소·눈 깜빡임·미세 시선) → MetaHuman ARKit 모프
 * - 발화 중(restWeight === 0)에는 입 관련 모프를 기존 수식과 100% 동일하게 유지한다.
 */
function toMetaHumanMorphs(p, { blink = 0, restWeight = 0, gazeX = 0, gazeY = 0 } = {}) {
  const open = 1 - clamp01(p.closure);
  const lipPartOpen = p.lipPart * open;
  const upperLipOpen = p.upperLip * open;
  const jawOpenLips = p.jaw * open;
  const tipReach = p.tongueTip * Math.max(0, p.jaw);
  const jaw = clamp01(p.jaw);

  // 쉴 때만 아주 살짝 따뜻한 미소(입꼬리·눈가·볼 미세 미소) — 말할 때는 0
  const rw = clamp01(restWeight);
  const baseSmile = clamp01(p.width * 0.2);
  const smileVal = clamp01(baseSmile + rw * 0.24);
  const dimpleVal = rw * 0.08;
  const cheekWarm = rw * 0.14;
  const eyeWarm = rw * 0.07;
  // 눈가·눈썹 긴장을 부드럽게 풀어 무표정 노려봄 완화
  const browSoft = 0.04 + rw * 0.05;

  // 미세 눈동자 시선 (좌우 + 상하)
  const gxPos = Math.max(0, gazeX);
  const gxNeg = Math.max(0, -gazeX);
  const gyPos = Math.max(0, gazeY);
  const gyNeg = Math.max(0, -gazeY);

  return {
    jawOpen: jaw,
    mouthClose: clamp01(clamp01(p.closure) * jaw),
    mouthPressLeft: clamp01(p.press * 0.6),
    mouthPressRight: clamp01(p.press * 0.6),
    mouthStretchLeft: clamp01(p.width * 0.5),
    mouthStretchRight: clamp01(p.width * 0.5),
    mouthSmileLeft: smileVal,
    mouthSmileRight: smileVal,
    mouthDimpleLeft: dimpleVal,
    mouthDimpleRight: dimpleVal,
    mouthPucker: clamp01(p.round * 1.45 + p.protrude * 0.45),
    mouthFunnel: clamp01(p.protrude * 1.25),
    mouthShrugUpper: clamp01(p.protrude * 0.1 + p.philtrum * 0.12),
    mouthUpperUpLeft: clamp01(upperLipOpen * 0.55 + lipPartOpen * 0.3),
    mouthUpperUpRight: clamp01(upperLipOpen * 0.55 + lipPartOpen * 0.3),
    mouthLowerDownLeft: clamp01(lipPartOpen * 0.8 + jawOpenLips * 0.25),
    mouthLowerDownRight: clamp01(lipPartOpen * 0.8 + jawOpenLips * 0.25),
    tongueAlveolar: clamp01(p.tongueTip * 0.8 + tipReach * 0.6),
    tongueVelar: clamp01(p.tongueBody * 0.9),
    cheekSquintLeft: cheekWarm,
    cheekSquintRight: cheekWarm,
    eyeSquintLeft: eyeWarm,
    eyeSquintRight: eyeWarm,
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
  };
}

let webglSupported = null;
export function hasWebGL() {
  if (webglSupported !== null) return webglSupported;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    webglSupported = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webglSupported = false;
  }
  return webglSupported;
}

function canFetchDevModel() {
  return location.protocol !== 'file:';
}

function fetchGlbCached(url) {
  if (!canFetchDevModel()) return Promise.resolve({ ok: false, reason: 'missing' });
  return (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) return { ok: false, reason: 'missing' };
      const buf = await res.arrayBuffer();
      const magic = buf.byteLength >= 4 ? new DataView(buf).getUint32(0, true) : 0;
      if (magic !== 0x46546c67) return { ok: false, reason: 'missing' };
      return { ok: true, buf };
    } catch {
      return { ok: false, reason: 'offline' };
    }
  })();
}

let modelCachePromise = null;
export function loadHeadBuffer() {
  if (modelCachePromise) return modelCachePromise;
  modelCachePromise = fetchGlbCached(MODEL_URL).then((r) => {
    if (!r.ok && r.reason === 'offline') modelCachePromise = null;
    return r;
  });
  return modelCachePromise;
}

const outfitCacheMap = new Map();
function loadOutfitBuffer() {
  const url = pickOutfitUrl();
  if (outfitCacheMap.has(url)) return outfitCacheMap.get(url);
  const p = fetchGlbCached(url).then(async (r) => {
    // HQ 파일이 없으면 모바일 경량 파일로 자동 대체
    if (!r.ok && url === OUTFIT_HQ_URL) {
      return fetchGlbCached(OUTFIT_MOBILE_URL);
    }
    if (!r.ok && r.reason === 'offline') outfitCacheMap.delete(url);
    return r;
  });
  outfitCacheMap.set(url, p);
  return p;
}

let threeModPromise = null;
function loadThreeModules() {
  if (!threeModPromise) {
    threeModPromise = Promise.all([
      import('./lib/three/three.module.js'),
      import('./lib/three/GLTFLoader.js'),
      import('./lib/three/RoomEnvironment.js'),
      import('./lib/three/meshopt_decoder.module.js'),
    ]).then(([THREE, { GLTFLoader }, { RoomEnvironment }, { MeshoptDecoder }]) => ({
      THREE, GLTFLoader, RoomEnvironment, MeshoptDecoder,
    }));
  }
  return threeModPromise;
}

/** 앱 디자인 토큰 색을 읽어 부드러운 스튜디오 그라데이션 배경 텍스처를 만든다 */
function createStudioBackdropTexture(THREE) {
  const cs = getComputedStyle(document.documentElement);
  const pick = (v, fb) => (cs.getPropertyValue(v) || '').trim() || fb;
  const topTint = pick('--c-brand-tint', '#EFF6FF');
  const stage = pick('--c-stage', '#FFFFFF');
  const bg = pick('--c-bg', '#F3F4F6');

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  // 위→아래 은은한 스튜디오 수직 그라데이션
  const vg = ctx.createLinearGradient(0, 0, 0, 512);
  vg.addColorStop(0, topTint);
  vg.addColorStop(0.55, stage);
  vg.addColorStop(1, bg);
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, 512, 512);

  // 인물 뒤 은은한 중앙 밝기 + 가장자리 부드러운 스튜디오 음영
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

/** Kajiya-Kay 두 겹 이방성 하이라이트(주 큐티클 반사 + 따뜻한 투과 2차 반사)를 MeshPhysicalMaterial에 주입한다 */
function makeHairPhysicalMaterial(THREE, srcMat, tanMap, { softPass = false } = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    map: srcMat.map || null,
    normalMap: srcMat.normalMap || null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    vertexColors: true,
    roughness: softPass ? 0.44 : 0.38,
    metalness: 0.0,
    anisotropy: 0.68,
    anisotropyRotation: Math.PI * 0.5,
    sheen: 0.24,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color(0x3f2b20),
    envMapIntensity: 0.18,
    side: THREE.DoubleSide,
    transparent: softPass,
    depthWrite: !softPass,
    alphaTest: softPass ? 0.02 : 0.34,
    opacity: softPass ? 0.92 : 1.0,
  });

  mat.customProgramCacheKey = () => `liplab-kajiya-hair-${softPass ? 'soft' : 'core'}-${tanMap ? 1 : 0}`;
  mat.onBeforeCompile = (shader) => {
    if (tanMap) shader.uniforms.uHairTanMap = { value: tanMap };
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      ${tanMap ? 'uniform sampler2D uHairTanMap;' : ''}`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      {
        vec3 tanTex = ${tanMap ? 'texture2D(uHairTanMap, vMapUv).rgb * 2.0 - 1.0' : 'vec3(0.0, 0.0, 0.0)'};
        vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vec3 rightV = cross(upV, geometryNormal);
        float rLen = length(rightV);
        rightV = rLen > 0.001 ? rightV / rLen : vec3(1.0, 0.0, 0.0);
        vec3 bitanV = normalize(cross(geometryNormal, rightV));
        vec3 T = normalize(bitanV + rightV * (tanTex.r * 0.55) + geometryNormal * (tanTex.b * 0.14));
        vec3 V = normalize(geometryViewDir);
        vec3 L0 = normalize(directionalLights[0].direction);
        vec3 H0 = normalize(L0 + V);
        // 1차 큐티클 하이라이트 (가닥 끝 쪽으로 약간 시프트된 맑은 실크 광택)
        vec3 T1 = normalize(T + geometryNormal * (-0.08 + tanTex.g * 0.16));
        float d1 = clamp(dot(T1, H0), -1.0, 1.0);
        float s1 = pow(sqrt(max(0.0, 1.0 - d1 * d1)), 88.0);
        // 2차 투과 하이라이트 (뿌리 쪽으로 시프트된 따뜻한 갈색 광택)
        vec3 T2 = normalize(T + geometryNormal * (0.14 + tanTex.g * 0.14));
        float d2 = clamp(dot(T2, H0), -1.0, 1.0);
        float s2 = pow(sqrt(max(0.0, 1.0 - d2 * d2)), 24.0);
        float ndotl = smoothstep(-0.18, 0.55, dot(geometryNormal, L0));
        #ifdef USE_COLOR
          float hairAO = clamp(vColor.r, 0.25, 1.05);
        #else
          float hairAO = 0.85;
        #endif
        reflectedLight.directSpecular += (vec3(0.115, 0.092, 0.078) * s1 + vec3(0.165, 0.102, 0.065) * s2) * ndotl * hairAO;
        // 테두리 림 산란 광택 (어두운 머리카락 윤곽이 부드럽게 살아남)
        float fres = pow(1.0 - max(0.0, dot(geometryNormal, V)), 3.4);
        reflectedLight.indirectSpecular += vec3(0.075, 0.056, 0.044) * fres * hairAO;
      }
      #endif`,
    );
  };
  return mat;
}

/** 보조 의상·머리·눈썹·접촉 그림자 재질을 메타휴먼 실사 피부 수준에 맞춰 업그레이드한다 */
function tuneOutfitMaterials(outfitRoot, THREE) {
  const toAdd = [];
  outfitRoot.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    const src = o.material;
    if (!src) return;

    if (o.name === 'hair_cards') {
      const tanMap = src.emissiveMap || null;
      const coreMat = makeHairPhysicalMaterial(THREE, src, tanMap, { softPass: false });
      const softMat = makeHairPhysicalMaterial(THREE, src, tanMap, { softPass: true });
      o.material = coreMat;
      o.renderOrder = 3;
      // 2패스: 부드러운 잔머리·가닥 끝 반투명 층 (동일 지오메트리 공유)
      const softMesh = new THREE.Mesh(o.geometry, softMat);
      softMesh.name = 'hair_cards_soft';
      softMesh.frustumCulled = false;
      softMesh.renderOrder = 5;
      toAdd.push({ parent: o.parent, mesh: softMesh });
      src.dispose?.();
    } else if (o.name === 'hair_scalp_shell') {
      // 두피 머리색 셸 2패스: 불투명 코어(피부 비침 0% + 깊이 기록) + 이마 헤어라인 부드러운 페이드
      const makeScalpMat = (soft) => new THREE.MeshPhysicalMaterial({
        map: src.map || null,
        normalMap: src.normalMap || null,
        normalScale: new THREE.Vector2(0.65, 0.65),
        vertexColors: !!o.geometry?.attributes?.color,
        roughness: 0.72,
        metalness: 0.0,
        sheen: 0.22,
        sheenRoughness: 0.68,
        sheenColor: new THREE.Color(0x3f2b20),
        envMapIntensity: 0.16,
        side: THREE.FrontSide,
        transparent: soft,
        depthWrite: !soft,
        alphaTest: soft ? 0.01 : 0.62,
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
      const aoMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        side: THREE.FrontSide,
      });
      o.material = aoMat;
      o.renderOrder = 1;
      src.dispose?.();
    }
  });
  for (const item of toAdd) {
    if (item.parent) item.parent.add(item.mesh);
  }
}

/**
 * 실시간 3D 얼굴 무대를 canvas에 올린다.
 * 실패(WebGL 불가·두상 파일 없음·?no3d=1) 시 onState('fail') 호출.
 */
export function mountHead3D(canvas, {
  text = '우유',
  camera = 'mouth',
  onState,
  onProgress,
} = {}) {
  let disposed = false;
  let renderer = null;
  let scene = null;
  let cam = null;
  let shots = null;
  let curCamName = camera;
  let bindings = new Map();
  let combos = [];
  let headRig = null;
  let torsoRig = null;
  let backdropTex = null;
  let track = buildMouthTrack(text);
  let raf = 0;
  let ro = null;
  let loaded = false;
  let playing = false;
  let playSpeed = 1;
  let playT = track.stillT;
  let lastNow = 0;

  // 자연스러운 생동감 상태 (3~6초 무작위 깜빡임 · 미세 시선 · 호흡/고개 미세 흔들림)
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  let idleTime = 0;
  let nextBlinkAt = 3.2 + Math.random() * 2.6;
  let blinkActiveT = -1;
  const BLINK_DUR = 0.19;
  let gazeX = 0;
  let gazeY = 0;
  let gazeTargetX = 0;
  let gazeTargetY = 0;
  let nextGazeAt = 2.0 + Math.random() * 2.0;

  const qs = new URLSearchParams(location.search);
  const forceNo3d = qs.get('no3d') === '1' || location.hash.includes('no3d=1');

  const applyPoseAt = (tSec, { blink = 0, gx = 0, gy = 0 } = {}) => {
    if (!loaded) return;
    const { params, syl, restWeight } = evalTrack(track, tSec);
    const morphs = toMetaHumanMorphs(params, { blink, restWeight, gazeX: gx, gazeY: gy });
    for (const [k, list] of bindings) {
      const v = morphs[k] ?? 0;
      for (const b of list) b.infl[b.idx] = v;
    }
    for (const c of combos) {
      let w = 1;
      for (const part of c.parts) w *= Math.max(0, morphs[part] ?? 0);
      c.infl[c.idx] = w;
    }
    const u = track.duration > 0 ? clamp01(tSec / track.duration) : 0;
    onProgress?.({ u, t: tSec, duration: track.duration, syl, playing });
  };

  const applyIdleTransform = (t) => {
    if (!headRig || reduceMotion) return;
    // 입 크게 보기나 발화 중에는 흔들림을 더 작게 억제해 입모양 가독성을 최우선으로 지킨다
    const damp = curCamName === 'mouth' ? 0.25 : playing ? 0.45 : 1.0;
    const breath = Math.sin(t * 1.38);
    headRig.rotation.x = (breath * 0.0065 + Math.sin(t * 0.62) * 0.003) * damp;
    headRig.rotation.y = Math.sin(t * 0.82 + 0.7) * 0.011 * damp;
    headRig.rotation.z = Math.sin(t * 0.56 + 1.4) * 0.006 * damp;
    if (torsoRig) {
      torsoRig.position.y = breath * 0.0012 * damp;
    }
  };

  const renderOnce = () => {
    if (!loaded || disposed || !renderer || !scene || !cam) return;
    renderer.render(scene, cam);
  };

  const startLoop = () => {
    if (disposed || raf || reduceMotion) return;
    lastNow = 0;
    raf = requestAnimationFrame(loop);
  };

  let lastRenderNow = 0;

  const loop = (now) => {
    if (disposed) { raf = 0; return; }
    if (document.hidden || canvas.offsetParent === null) {
      lastNow = 0;
      raf = requestAnimationFrame(loop);
      return;
    }
    // 쉴 때는 30fps로 절전 렌더해 모바일 GPU 부담을 줄이고, 말할 때는 60fps 전속 유지
    if (!playing && now - lastRenderNow < 33) {
      raf = requestAnimationFrame(loop);
      return;
    }
    lastRenderNow = now;
    if (!lastNow) lastNow = now;
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    idleTime += dt;

    // 1. 무작위 3~6초 자연 깜빡임
    let blink = 0;
    if (blinkActiveT >= 0) {
      blinkActiveT += dt;
      if (blinkActiveT >= BLINK_DUR) {
        blinkActiveT = -1;
        nextBlinkAt = idleTime + 3.0 + Math.random() * 3.0;
      } else {
        const u = blinkActiveT / BLINK_DUR;
        // 빠르게 닫고 부드럽게 뜨는 자연 곡선
        blink = u < 0.38 ? Math.sin((u / 0.38) * Math.PI * 0.5) : Math.cos(((u - 0.38) / 0.62) * Math.PI * 0.5);
      }
    } else if (idleTime >= nextBlinkAt) {
      blinkActiveT = 0;
    }

    // 2. 아주 작은 시선 움직임 (카메라 주변 ±1~2도)
    if (idleTime >= nextGazeAt) {
      gazeTargetX = (Math.random() - 0.5) * 0.11;
      gazeTargetY = (Math.random() - 0.5) * 0.07;
      nextGazeAt = idleTime + 2.2 + Math.random() * 2.6;
    }
    const gLerp = Math.min(1, dt * 4.5);
    gazeX += (gazeTargetX - gazeX) * gLerp;
    gazeY += (gazeTargetY - gazeY) * gLerp;

    // 3. 발화 타임라인 진행
    if (playing) {
      playT += dt * playSpeed;
      if (playT >= track.duration) {
        playT = track.duration;
        playing = false;
        applyPoseAt(playT, { blink, gx: gazeX, gy: gazeY });
        applyIdleTransform(idleTime);
        renderOnce();
        onProgress?.({ u: 1, t: track.duration, duration: track.duration, syl: -1, playing: false, ended: true });
        raf = requestAnimationFrame(loop);
        return;
      }
    }

    applyPoseAt(playT, { blink, gx: gazeX, gy: gazeY });
    applyIdleTransform(idleTime);
    renderOnce();
    raf = requestAnimationFrame(loop);
  };

  const placeCamera = (name) => {
    if (!shots || !cam) return;
    curCamName = shots[name] ? name : 'mouth';
    const s = shots[curCamName];
    const aspect = cam.aspect || 1;
    cam.position.copy(s.pos);
    cam.lookAt(s.target);
    const d = s.pos.distanceTo(s.target);
    const vH = 2 * Math.atan(s.height / 2 / d);
    const vW = 2 * Math.atan(s.width / 2 / d / aspect);
    const vMax = s.maxWidth ? 2 * Math.atan(s.maxWidth / 2 / d / aspect) : Infinity;
    const vMin = s.minHeight ? 2 * Math.atan(s.minHeight / 2 / d) : 0;
    cam.fov = (Math.max(vMin, Math.min(Math.max(vH, vW), Math.max(vW, vMax))) * 180) / Math.PI;
    cam.updateProjectionMatrix();
    renderOnce();
  };

  const resize = () => {
    if (!renderer || !cam || disposed) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    placeCamera(curCamName);
  };

  const onContextLost = (e) => {
    e.preventDefault();
    if (!disposed) onState?.('fail', 'webgl-lost');
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  const readyPromise = (async () => {
    if (forceNo3d || !hasWebGL()) {
      onState?.('fail', 'no-webgl');
      return false;
    }
    const [modelRes, outfitRes] = await Promise.all([loadHeadBuffer(), loadOutfitBuffer()]);
    if (disposed) return false;
    if (!modelRes.ok) {
      onState?.('fail', modelRes.reason);
      return false;
    }
    try {
      const { THREE, GLTFLoader, RoomEnvironment, MeshoptDecoder } = await loadThreeModules();
      if (disposed) return false;

      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.toneMappingExposure = 1.04;

      scene = new THREE.Scene();
      backdropTex = createStudioBackdropTexture(THREE);
      scene.background = backdropTex;

      cam = new THREE.PerspectiveCamera(20, 1, 0.01, 10);

      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.34;
      pmrem.dispose();

      // 부드러운 인물 스튜디오 조명 (따뜻한 키 · 눈밑 그늘 완화 필 · 반사판 보강 · 머리카락/어깨 테두리 림)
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

      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.parseAsync(modelRes.buf.slice(0), '');
      if (disposed) return false;

      const root = gltf.scene;
      // 목 아래 중심(1.45m)을 축으로 고개가 자연스럽게 숨 쉬듯 흔들리도록 피벗 구성
      const pivotY = 1.45;
      headRig = new THREE.Group();
      headRig.position.set(0, pivotY, 0);
      root.position.set(0, -pivotY, 0);
      headRig.add(root);
      scene.add(headRig);

      torsoRig = new THREE.Group();
      scene.add(torsoRig);

      if (outfitRes.ok) {
        try {
          const outfitGltf = await loader.parseAsync(outfitRes.buf.slice(0), '');
          if (!disposed) {
            const oScene = outfitGltf.scene;
            tuneOutfitMaterials(oScene, THREE);
            const headAttach = oScene.getObjectByName('HeadAttach');
            const torsoAttach = oScene.getObjectByName('TorsoAttach');
            if (headAttach) {
              headAttach.position.y -= pivotY;
              headRig.add(headAttach);
            }
            if (torsoAttach) {
              torsoRig.add(torsoAttach);
            }
            if (!headAttach && !torsoAttach) {
              oScene.position.y -= pivotY;
              headRig.add(oScene);
            }
          }
        } catch {
          // 의상·헤어 보조 파일 로드 실패 시 두상만으로 정상 계속
        }
      }

      scene.updateMatrixWorld(true);

      const morphKeys = Object.keys(toMetaHumanMorphs(REST));
      root.traverse((o) => {
        if (!o.isMesh) return;
        o.frustumCulled = false;
        const dict = o.morphTargetDictionary;
        const infl = o.morphTargetInfluences;
        if (dict && infl) {
          for (const k of morphKeys) {
            const idx = dict[k];
            if (idx === undefined) continue;
            const list = bindings.get(k) ?? [];
            list.push({ infl, idx });
            bindings.set(k, list);
          }
          for (const [k, idx] of Object.entries(dict)) {
            const parts = k.split('__');
            if (parts.length > 1) combos.push({ infl, idx, parts });
          }
        }
      });

      const centerOf = (name, fb) => {
        const obj = root.getObjectByName(name);
        if (!obj) return fb.clone();
        return new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
      };
      const eyeL = centerOf('eyeLeft_lod0_mesh', new THREE.Vector3(0.032, 1.609, 0.097));
      const eyeR = centerOf('eyeRight_lod0_mesh', new THREE.Vector3(-0.032, 1.609, 0.097));
      const teeth = centerOf('teeth_lod0_mesh', new THREE.Vector3(0, 1.534, 0.08));
      const headCenter = centerOf('head_lod0_mesh', new THREE.Vector3(0, 1.53, 0.02));
      headCenter.y = eyeL.y - 0.08;

      const eyes = eyeL.clone().add(eyeR).multiplyScalar(0.5);
      const iod = Math.max(0.05, eyeL.distanceTo(eyeR));
      const fwd = eyes.clone().sub(headCenter).setY(0).normalize();
      if (fwd.lengthSq() < 0.5) fwd.set(0, 0, 1);
      const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), fwd).normalize();
      const mouth = teeth.clone().addScaledVector(fwd, 0.45 * iod);
      mouth.y = teeth.y + 0.002;
      // 정면 구도: 카메라를 눈높이로 낮추고, 눈은 상단 1/3·입은 중앙보다 살짝 아래·상의 목선과 앞머리가 자연스럽게 들어오도록 조정
      const frontTarget = eyes.clone().lerp(mouth, 0.76).addScaledVector(fwd, -0.08 * iod);
      const at = (tgt, dir, dist, lift = 0) => tgt.clone().addScaledVector(dir, dist).add(new THREE.Vector3(0, lift, 0));
      const sideDir = fwd.clone().multiplyScalar(Math.cos((72 * Math.PI) / 180)).addScaledVector(side, Math.sin((72 * Math.PI) / 180));

      const top15Dir = fwd.clone().multiplyScalar(Math.cos((15 * Math.PI) / 180)).add(new THREE.Vector3(0, Math.sin((15 * Math.PI) / 180), 0)).normalize();
      shots = {
        front: { pos: at(frontTarget, fwd, 8.2 * iod, 0.03 * iod), target: frontTarget, height: 4.25 * iod, width: 3.15 * iod },
        top15: { pos: at(eyes.clone().add(new THREE.Vector3(0, 0.02, 0)), top15Dir, 8.2 * iod, 0), target: eyes.clone().add(new THREE.Vector3(0, 0.015, 0)), height: 4.15 * iod, width: 3.15 * iod },
        mouth: { pos: at(mouth, fwd, 6.2 * iod, 0.06 * iod), target: mouth, height: 1.55 * iod, width: 1.7 * iod, maxWidth: 1.9 * iod, minHeight: 1.05 * iod },
        side: { pos: at(mouth.clone().addScaledVector(fwd, -0.35 * iod), sideDir, 7.6 * iod, 0.06 * iod), target: mouth.clone().addScaledVector(fwd, -0.35 * iod), height: 2.55 * iod, width: 2.55 * iod },
      };

      loaded = true;
      ro = new ResizeObserver(resize);
      ro.observe(canvas);
      resize();
      applyPoseAt(track.stillT);
      renderOnce();
      startLoop();
      onState?.('ready');
      return true;
    } catch {
      if (!disposed) onState?.('fail', 'load-error');
      return false;
    }
  })();

  return {
    readyPromise,
    setText(nextText) {
      playing = false;
      track = buildMouthTrack(nextText);
      playT = track.stillT;
      applyPoseAt(playT);
      renderOnce();
      return track;
    },
    play(speed = 1) {
      if (!loaded || disposed) return;
      playSpeed = speed;
      playT = 0;
      lastNow = 0;
      playing = true;
      startLoop();
    },
    stop() {
      playing = false;
    },
    seek(u) {
      playing = false;
      playT = clamp01(u) * track.duration;
      applyPoseAt(playT);
      renderOnce();
    },
    setCamera(name) {
      placeCamera(name);
    },
    getTrack() {
      return track;
    },
    dispose() {
      disposed = true;
      playing = false;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      ro?.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      if (scene) {
        scene.traverse((o) => {
          if (!o.isMesh) return;
          o.geometry?.dispose?.();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => {
            if (!m) return;
            for (const v of Object.values(m)) {
              if (v && typeof v.dispose === 'function') v.dispose();
            }
            m.dispose?.();
          });
        });
        scene.environment?.dispose?.();
        backdropTex?.dispose?.();
      }
      renderer?.dispose?.();
      renderer = null;
      scene = null;
    },
  };
}
