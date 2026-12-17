// DC2 · 실시간 3D 얼굴 엔진 (P3 독화 문제 · P4 독화 비교/아무 말 입모양 · P9 대화 공용)
// - apps/web/src (Head3DMover, headScene, look, avatar-motion METAHUMAN_RIG/table) 기반
// - 같은 출처의 /dev-model/mh_head_web.glb와 보조 의상·헤어(/dev-model/mh_outfit_web.glb)를 받아 three.js(MIT)로 그린다.
// - 파일이 없거나 WebGL이 지원되지 않으면 즉시 fallback으로 넘겨 ia.md '3D 미지원' 상태를 띄운다.

import { openGate, whenGateClear } from '../loading.js';
import { reducedMotion } from '../motion.js';

const HEAD_LITE_URL = '/dev-model/mh_head_lite.glb';
const HEAD_HQ_URL = '/dev-model/mh_head_hq.glb';
const MODEL_URL = '/dev-model/mh_head_web.glb';
const OUTFIT_HQ_URL = '/dev-model/mh_outfit_hq.glb';
const OUTFIT_MOBILE_URL = '/dev-model/mh_outfit_web.glb';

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

// ── 기기 품질 단계 ──────────────────────────────────────────────
// high = PC(지금 그대로: 경량판으로 먼저 띄우고 뒤에서 고화질로 교체), mid = 태블릿(아이패드 기준),
// low = 휴대폰·약한 기기. 주소 ?q=high|mid|low 로 강제 지정(시험·전시 운영용).
// cap = 픽셀 비율 상한, budget = 캔버스 한 장의 최대 픽셀 수(칸 크기 × 비율²이 넘으면 비율을 줄인다), upgrade = 고화질판 교체 여부.
const TIERS = {
  high: { cap: 2, budget: 4500000, upgrade: true },
  mid: { cap: 1.75, budget: 2300000, upgrade: false },
  low: { cap: 2, budget: 1200000, upgrade: false },
};
// 실행 중 자동 낮춤 사다리(한 칸씩): 픽셀 비율 상한 · 픽셀 예산 배율 · 더 가벼운 GLB 사용 여부
const LADDER = [
  { cap: 2, budgetK: 1, light: false },
  { cap: 1.75, budgetK: 0.8, light: false },
  { cap: 1.5, budgetK: 0.6, light: true },
  { cap: 1.25, budgetK: 0.45, light: true },
  { cap: 1, budgetK: 0.3, light: true },
];

function readQualityOverride() {
  try {
    const qs = new URLSearchParams(location.search);
    const hashQ = new URLSearchParams((location.hash.split('?')[1]) || '');
    const v = String(qs.get('q') || hashQ.get('q') || '').toLowerCase();
    return TIERS[v] ? v : null;
  } catch {
    return null;
  }
}

/** ?qstep=0..4 : 자동 낮춤 사다리의 시작 칸(시험·전시 운영용, ?q= 와 함께 쓰면 고정) */
function readStepOverride() {
  try {
    const qs = new URLSearchParams(location.search);
    const hashQ = new URLSearchParams((location.hash.split('?')[1]) || '');
    const v = Number(qs.get('qstep') ?? hashQ.get('qstep'));
    return Number.isInteger(v) && v >= 0 && v < LADDER.length ? v : 0;
  } catch {
    return 0;
  }
}

function detectDeviceKind() {
  try {
    const ua = navigator.userAgent || '';
    const touch = (navigator.maxTouchPoints || 0) > 1;
    // 아이패드(iPadOS 13+)는 UA가 Macintosh라서 터치 점 수로 가린다
    if (/iPad|Tablet/i.test(ua) || (/Macintosh/i.test(ua) && touch)) return 'tablet';
    if (/Android/i.test(ua) && !/Mobile/i.test(ua)) return 'tablet';
    if (/iPhone|iPod|Android|Mobile/i.test(ua)) return 'phone';
    const coarse = window.matchMedia?.('(pointer: coarse)')?.matches;
    const minSide = Math.min(window.innerWidth, window.innerHeight);
    if (coarse && minSide < 600) return 'phone';
    if (coarse && minSide < 1100) return 'tablet';
    return (navigator.hardwareConcurrency || 4) >= 4 ? 'desktop' : 'phone';
  } catch {
    return 'phone';
  }
}

let tierName = null;
export function getQualityTier() {
  if (tierName) return tierName;
  const forced = readQualityOverride();
  if (forced) tierName = forced;
  else {
    const k = detectDeviceKind();
    tierName = k === 'desktop' ? 'high' : k === 'tablet' ? 'mid' : 'low';
  }
  return tierName;
}

/** 단계 설정. 코어가 8개 이상인 태블릿(M1 아이패드 에어·프로 등)은 한가할 때 고화질판으로 올린다(실기기 확인 필요). */
export function getTierConfig() {
  const key = getQualityTier();
  const t = { ...TIERS[key], key };
  if (key === 'mid' && !readQualityOverride() && (navigator.hardwareConcurrency || 4) >= 8) {
    t.upgrade = true;
    t.idleUpgrade = true;
  }
  return t;
}

function isDesktopHQ() {
  return getTierConfig().upgrade;
}

/** 이 기기가 처음부터 고화질판을 쓰는지(LOADGATE: 들어간 뒤 품질 교체를 하지 않으므로 최종 품질판을 로딩 중에 받는다).
 *  PC만 고화질. 태블릿(코어 8개 이상)은 fps를 보고 올리던 기기라 가벼운 판으로 고정한다. */
function startsHQ() {
  const t = getTierConfig();
  return !!t.upgrade && !t.idleUpgrade && readStepOverride() < 2 && !!pickUpgradeOutfitUrl();
}

const yieldToMain = () => new Promise((r) => setTimeout(r, 0));
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
// 화면 전환(뷰 트랜지션·들어오는 움직임)이 도는 동안 무거운 일(셰이더 링크·텍스처 올리기)을 하면 전환이 멈춰 보인다 → 끝날 때까지(최대 900ms) 미룬다
async function waitTransitionsQuiet(maxMs = 900) {
  if (typeof document === 'undefined') return;
  const t0 = performance.now();
  const busy = () => {
    if (document.documentElement.classList.contains('mo-vt-active')) return true;
    const view = document.getElementById('view');
    if (!view?.classList.contains('is-entering')) return false;
    try { return document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getTiming?.().iterations !== Infinity && view.contains(a.effect?.target ?? null)); } catch { return false; }
  };
  while (busy() && performance.now() - t0 < maxMs) await nextFrame();
  await new Promise((r) => ('requestIdleCallback' in window ? window.requestIdleCallback(() => r(), { timeout: 250 }) : setTimeout(r, 50)));
}

function pickInitialOutfitUrl() {
  return getOutfitOverride() || OUTFIT_MOBILE_URL;
}

function pickUpgradeOutfitUrl() {
  const ov = getOutfitOverride();
  if (ov) return null;
  return isDesktopHQ() ? OUTFIT_HQ_URL : null;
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

/** 같은 글자의 입 움직임은 한 번만 만든다. 다음 문제 것을 미리 만들어 두는 데도 쓴다(prefetchTrack) */
const TRACKS = new Map();
export function trackFor(text) {
  const key = String(text ?? '');
  let tr = TRACKS.get(key);
  if (!tr) { tr = buildMouthTrack(key); TRACKS.set(key, tr); if (TRACKS.size > 96) TRACKS.delete(TRACKS.keys().next().value); }
  return tr;
}
export const prefetchTrack = (text) => { trackFor(text); };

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

/**
 * 가벼운 얼굴(lite) 보정. lite GLB 에는 고화질판에 있는 '짝 보정 모프'(mouthFunnel__mouthPucker 등)가 없다.
 * 'ㅗ·ㅜ·ㅛ·ㅠ'처럼 오므림(pucker)과 깔때기(funnel)를 같이 켜면 두 모프의 이동이 그냥 더해져
 * 입술이 과하게 앞으로 나오고 구멍이 뚫리며 이가 나비넥타이처럼 오므라든 채 입술 밖으로 떠 보인다.
 * 고화질판이 짝 모프로 하는 일(깔때기를 줄이고 입술을 살짝 더 맞물림)을 같은 비율로 어림해 준다.
 */
function compensateLite(m) {
  const p = m.mouthPucker ?? 0;
  const f = m.mouthFunnel ?? 0;
  if (p <= 0 || f <= 0) return m;
  m.mouthFunnel = f * (1 - 0.7 * p);
  m.mouthClose = Math.max(m.mouthClose ?? 0, 0.4 * p * f);
  return m;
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

const glbCacheMap = new Map();
const glbProgressMap = new Map(); // url -> { loaded, total, listeners: Set }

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

function fetchGlbCached(url, { priority = 'high' } = {}) {
  if (!canFetchDevModel()) return Promise.resolve({ ok: false, reason: 'missing' });
  if (glbCacheMap.has(url)) return glbCacheMap.get(url);

  let prog = glbProgressMap.get(url);
  if (!prog) {
    prog = { loaded: 0, total: 0, done: false, listeners: new Set() };
    glbProgressMap.set(url, prog);
  }
  const emit = () => {
    for (const fn of prog.listeners) fn(prog.loaded, prog.total, prog.done);
  };

  const p = (async () => {
    try {
      const opts = { credentials: 'same-origin' };
      try { opts.priority = priority; } catch {}
      const res = await fetch(url, opts);
      if (!res.ok) return { ok: false, reason: 'missing' };
      const total = Number(res.headers.get('content-length') || 0);
      prog.total = total;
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
        for (const c of chunks) {
          merged.set(c, offset);
          offset += c.byteLength;
        }
        buf = merged.buffer;
      } else {
        buf = await res.arrayBuffer();
        prog.loaded = buf.byteLength;
        if (!prog.total) prog.total = buf.byteLength;
      }
      prog.done = true;
      emit();

      const magic = buf.byteLength >= 4 ? new DataView(buf).getUint32(0, true) : 0;
      if (magic !== 0x46546c67) return { ok: false, reason: 'missing' };
      return { ok: true, buf, url };
    } catch {
      glbCacheMap.delete(url);
      return { ok: false, reason: 'offline' };
    }
  })();

  glbCacheMap.set(url, p);
  return p;
}

export function loadHeadBuffer({ hq = false, priority = 'high' } = {}) {
  const url = hq ? HEAD_HQ_URL : HEAD_LITE_URL;
  return fetchGlbCached(url, { priority }).then((r) => {
    if (!r.ok && url !== MODEL_URL) return fetchGlbCached(MODEL_URL, { priority });
    return r;
  });
}

function loadOutfitBuffer({ hq = false, priority = 'high' } = {}) {
  const url = hq ? (pickUpgradeOutfitUrl() || OUTFIT_HQ_URL) : pickInitialOutfitUrl();
  return fetchGlbCached(url, { priority }).then((r) => {
    if (!r.ok && url !== OUTFIT_MOBILE_URL) return fetchGlbCached(OUTFIT_MOBILE_URL, { priority: 'high' });
    return r;
  });
}

// 페이지 모듈 로드 즉시 이 기기가 쓸 두상·의상(PC는 고화질판) 미리 받기 시작
if (typeof window !== 'undefined' && canFetchDevModel() && hasWebGL()) {
  const hq = startsHQ();
  loadHeadBuffer({ hq });
  loadOutfitBuffer({ hq });
}

let lipLoaderStyleInjected = false;
const FACE_SIL = '<svg class="ll3d-wait__sil" viewBox="0 0 366 480" aria-hidden="true"><path d="M183 0C254 0 311 58 311 142C311 232 262 326 242 326V366C242 384 256 390 276 396C330 412 366 440 366 480H0C0 440 36 412 90 396C110 390 124 384 124 366V326C104 326 55 232 55 142C55 58 112 0 183 0Z"/></svg>';
// 3D 칸 자리에 같은 크기로 먼저 보이는 로딩 판. 흰 단색 + 얼굴 실루엣(n-facebox 안이면 이미 있는 실루엣을 그대로 쓴다) + 가는 진행 막대.
// 받는 동안은 받은 만큼 차고, 받은 뒤(조립·셰이더 준비)는 짧은 조각이 오간다. 얼굴이 실제로 한 번 그려진 뒤에 걷힌다(교차 페이드 240ms).
function mountLipLoaderOverlay(canvas) {
  const parent = canvas?.parentElement;
  if (!parent || typeof document === 'undefined') return { setProgress() {}, busy() {}, done() {}, destroy() {} };

  if (!lipLoaderStyleInjected) {
    lipLoaderStyleInjected = true;
    const st = document.createElement('style');
    st.textContent = `
      .ll3d-wait{position:absolute;inset:0;z-index:6;pointer-events:none;background:var(--n-screen,#FFFFFF);transition:opacity 240ms ease;}
      .ll3d-wait.is-bare{background:transparent;}
      .ll3d-wait__sil{position:absolute;left:50%;bottom:0;height:88%;width:auto;max-width:100%;transform:translateX(-50%);fill:var(--n-line,#E5E7EB);}
      .ll3d-wait.is-bare .ll3d-wait__sil{display:none;}
      .ll3d-wait__bar{position:absolute;left:50%;bottom:20px;width:120px;height:4px;margin-left:-60px;border-radius:2px;background:#FFFFFF;overflow:hidden;}
      .ll3d-wait__fill{position:absolute;inset:0;background:var(--n-blue,#155DFC);transform-origin:0 50%;transform:scaleX(.06);transition:transform 160ms ease-out;}
      .ll3d-wait.is-busy .ll3d-wait__fill{transition:none;transform:translateX(-100%) scaleX(.4);animation:ll3dSlide 1.1s cubic-bezier(.45,0,.55,1) infinite;}
      .ll3d-wait.is-done{opacity:0;}
      .n-facebox .n-face{transition:opacity 240ms ease;}
      @keyframes ll3dSlide{0%{transform:translateX(-45%) scaleX(.4);}100%{transform:translateX(105%) scaleX(.4);}}
      @media (prefers-reduced-motion:reduce){.ll3d-wait,.n-facebox .n-face{transition:none;}.ll3d-wait.is-busy .ll3d-wait__fill{animation:none;transform:scaleX(1);opacity:.5;}}
    `;
    document.head.appendChild(st);
  }

  if (getComputedStyle(parent).position === 'static') {
    parent.style.position = 'relative';
  }
  const el = document.createElement('div');
  // 새 디자인 얼굴 칸(n-facebox)은 같은 자리에 실루엣이 이미 있으니 막대만 얹는다
  const bare = !!parent.querySelector(':scope > .n-face');
  el.className = `ll3d-wait${bare ? ' is-bare' : ''}`;
  el.setAttribute('role', 'progressbar');
  el.setAttribute('aria-label', '얼굴 준비 중');
  el.innerHTML = `${bare ? '' : FACE_SIL}<div class="ll3d-wait__bar"><div class="ll3d-wait__fill"></div></div>`;
  parent.appendChild(el);
  const fill = el.querySelector('.ll3d-wait__fill');
  let removed = false;
  const remove = () => { if (!removed) { removed = true; el.remove(); } };

  return {
    setProgress(pct) {
      if (removed || el.classList.contains('is-busy')) return;
      const p = Math.max(0, Math.min(100, Math.round(pct)));
      if (fill) fill.style.transform = `scaleX(${Math.max(0.06, p / 100)})`;
      el.setAttribute('aria-valuenow', String(p));
    },
    /** 받기는 끝났고 조립·셰이더 준비 중: 막대가 오간다(메인 스레드가 멈춰도 합성기에서 돈다) */
    busy() {
      if (removed) return;
      if (fill) fill.style.transform = '';
      el.classList.add('is-busy');
      el.removeAttribute('aria-valuenow');
    },
    done() {
      if (removed) return;
      el.classList.add('is-done');
      setTimeout(remove, 260);
    },
    destroy: remove,
  };
}

let threeModPromise = null;
function loadThreeModules() {
  if (!threeModPromise) {
    threeModPromise = Promise.all([
      import('./lib/three/three.module.js'),
      import('./lib/three/GLTFLoader.js'),
      import('./lib/three/RoomEnvironment.js'),
      import('./lib/three/meshopt_decoder.module.js'),
      import('./lib/three/SkeletonUtils.js'),
    ]).then(([THREE, { GLTFLoader }, { RoomEnvironment }, { MeshoptDecoder }, SkeletonUtils]) => ({
      THREE, GLTFLoader, RoomEnvironment, MeshoptDecoder, SkeletonUtils,
    }));
  }
  return threeModPromise;
}

/**
 * 한가할 때 미리 받아 두기(탭 첫 화면 → 연습·독화 화면 들어가기 전). three 모듈 + 이 기기에 맞는 GLB만 받고, 그리지는 않는다.
 * 저전력(데이터 절약·2G)에서는 하지 않는다.
 */
export function prefetch3D() {
  try {
    if (!canFetchDevModel() || !hasWebGL()) return;
    const conn = navigator.connection;
    if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))) return;
    loadThreeModules();
    const hq = startsHQ();
    loadHeadBuffer({ hq });
    loadOutfitBuffer({ hq });
    // 받은 뒤 한가할 때 이 기기가 쓸 두상·의상을 미리 풀어(파싱·텍스처 디코딩) 둔다 → 화면에 들어갈 때 조립만 하면 된다.
    // 한 번에 하나씩, 한가한 틈마다. 풀어 둔 것은 주소별 템플릿 캐시에 남고(GPU 자원은 아직 안 씀) 화면이 그대로 가져다 쓴다.
    const idle = () => new Promise((r) => ('requestIdleCallback' in window ? window.requestIdleCallback(() => r(), { timeout: 4000 }) : setTimeout(r, 300)));
    const warm = async (resP, kind) => {
      const [res, mods] = await Promise.all([resP, loadThreeModules()]);
      if (!res?.ok || tplCache.has(res.url)) return;
      await idle();
      if (tplCache.has(res.url)) return;
      const e = await acquireTemplate(res, kind, mods);
      releaseTemplate(e); // 참조만 돌려준다(GPU 해제 아님): 템플릿은 캐시에 남는다
    };
    (async () => {
      await warm(loadHeadBuffer({ hq }), 'head');
      await warm(loadOutfitBuffer({ hq }), 'outfit');
    })().catch(() => {});
  } catch { /* 미리 받기는 실패해도 괜찮다 */ }
}

// 파싱한 GLB(지오메트리·재질·텍스처)를 주소별로 한 번만 만들어 두고, 화면마다 복제본만 쓴다.
// → 화면을 다시 들어와도 파싱·텍스처 디코딩을 다시 하지 않고, 메모리는 주소 개수(최대 4개)로 고정된다.
const tplCache = new Map(); // url -> { url, refs, root, promise }
let sharedGltfLoader = null;

function acquireTemplate(res, kind, mods) {
  let e = tplCache.get(res.url);
  if (!e) {
    e = { url: res.url, refs: 0, root: null, promise: null };
    const entry = e;
    e.promise = (async () => {
      const { THREE, GLTFLoader, MeshoptDecoder } = mods;
      if (!sharedGltfLoader) sharedGltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const g = await sharedGltfLoader.parseAsync(res.buf.slice(0), '');
      if (kind === 'outfit') tuneOutfitMaterials(g.scene, THREE);
      entry.root = g.scene;
      return entry;
    })();
    e.promise.catch(() => { if (tplCache.get(res.url) === entry) tplCache.delete(res.url); });
    tplCache.set(res.url, e);
  }
  e.refs += 1; // 파싱이 끝나기 전에 올려 두어야 동시에 들어온 화면이 같은 것을 쓴다
  return e.promise.then(() => e, (err) => { e.refs = Math.max(0, e.refs - 1); throw err; });
}

function freeGpuOf(root) {
  root?.traverse?.((o) => {
    if (!o.isMesh) return;
    o.geometry?.dispose?.();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      if (!m) return;
      for (const v of Object.values(m)) if (v && typeof v.dispose === 'function') v.dispose();
      m.dispose?.();
    });
  });
}

function releaseTemplate(e, { freeGpu = false } = {}) {
  if (!e) return;
  e.refs = Math.max(0, e.refs - 1);
  if (freeGpu && e.refs === 0 && e.root) freeGpuOf(e.root);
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
  for (const t of [mat.map, mat.normalMap, tanMap]) if (t) { t.anisotropy = Math.max(t.anisotropy || 1, 8); t.needsUpdate = true; }

  mat.customProgramCacheKey = () => `liplab-kajiya-hair-${softPass ? 'soft' : 'core'}-${tanMap ? 1 : 0}`;
  mat.onBeforeCompile = (shader) => {
    if (tanMap) shader.uniforms.uHairTanMap = { value: tanMap };
    if (!softPass) {
      // 머리카락 끝 톱니(2026-12-15): 가닥 알파 질감이 거칠어 그대로 자르면 끝이 톱니·점으로 갈라진다. 알파만 한 단계 흐린 밉맵에서 읽어 잘라 낸다(alphaToCoverage는 점박이가 돼 버려 쓰지 않음)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `#ifdef USE_ALPHATEST
        float hairA = texture2D( map, vMapUv, 1.25 ).a;
        if ( hairA < alphaTest ) discard;
        #endif`,
      );
    } else {
      // 부드러운 겹(끝 0~0.34 구간)은 코어가 이미 덮은 곳을 건너뛴다: 같은 자리에 값비싼 조명 계산을 두 번 하지 않고, 끝만 반투명으로 채운다
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `#ifdef USE_ALPHATEST
        if ( diffuseColor.a < alphaTest || texture2D( map, vMapUv, 1.25 ).a >= 0.34 ) discard;
        #endif`,
      );
    }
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
        // 1차 큐티클 하이라이트 (은은하고 맑은 자연 흑갈색 광택)
        vec3 T1 = normalize(T + geometryNormal * (-0.08 + tanTex.g * 0.16));
        float d1 = clamp(dot(T1, H0), -1.0, 1.0);
        float s1 = pow(sqrt(max(0.0, 1.0 - d1 * d1)), 96.0);
        // 2차 투과 하이라이트 (뿌리 쪽으로 시프트된 은은한 따뜻한 갈색 광택)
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
        // 테두리 림 산란 광택 (과도한 은발빛 없이 윤곽만 부드럽게 유지)
        float fres = pow(1.0 - max(0.0, dot(geometryNormal, V)), 3.8);
        reflectedLight.indirectSpecular += vec3(0.018, 0.012, 0.008) * fres * hairAO;
      }
      #endif`,
    );
  };
  return mat;
}

function hairSoftOn() {
  try {
    if (/[?&#]hairsoft=1/.test(location.search + location.hash)) return true;
    return getQualityTier() !== 'low';
  } catch { return true; }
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
      // 끝 0~0.34 구간 겹은 화면에 보이는 면적이 작아 값비싼 물리 재질 대신 가벼운 램버트로 그린다(휴대폰 프레임 보호)
      const softMat = new THREE.MeshLambertMaterial({
        map: src.map || null, vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false,
        alphaTest: 0.02, opacity: 0.92, envMapIntensity: 0.5,
      });
      softMat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <alphatest_fragment>',
          `#ifdef USE_ALPHATEST
          if ( diffuseColor.a < alphaTest || texture2D( map, vMapUv, 1.25 ).a >= 0.34 ) discard;
          #endif`,
        );
      };
      softMat.customProgramCacheKey = () => 'liplab-hair-soft-lambert';
      if (softMat.map) { softMat.map.anisotropy = Math.max(softMat.map.anisotropy || 1, 8); }
      o.material = coreMat;
      o.renderOrder = 3;
      // 2패스: 부드러운 잔머리·가닥 끝 반투명 층 (동일 지오메트리 공유)
      const softMesh = new THREE.Mesh(o.geometry, softMat);
      softMesh.name = 'hair_cards_soft';
      softMesh.frustumCulled = false;
      softMesh.position.copy(o.position); softMesh.quaternion.copy(o.quaternion); softMesh.scale.copy(o.scale); // 원본 가닥 메시의 변환을 그대로(안 맞추면 겹이 엉뚱한 곳에 그려져 안 보임)
      softMesh.renderOrder = 5;
      // 휴대폰(low 등급)은 소프트웨어 렌더 실측에서 프레임이 10% 넘게 떨어져 끝 겹을 건너뛴다(?hairsoft=1 로 강제로 켜 볼 수 있음). 데스크톱·태블릿만 적용.
      if (hairSoftOn()) toAdd.push({ parent: o.parent, mesh: softMesh });
      src.dispose?.();
    } else if (o.name === 'hair_scalp_shell') {
      // 두피 머리색 셸 2패스: 불투명 코어(피부 비침 0% + 깊이 기록) + 이마 헤어라인 부드러운 페이드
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
      softScalp.position.copy(o.position); softScalp.quaternion.copy(o.quaternion); softScalp.scale.copy(o.scale);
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
        // 사장님 12-10 '자꾸 몸이 옷을 뚫고 나와': 목·어깨 피부와 니트가 거의 같은 깊이라 섬처럼 번갈아 보였다(z-fighting).
        // 니트를 깊이에서 몇 mm 앞으로 당겨 늘 피부를 덮게 한다.
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -8,
      });
      o.material = clothMat;
      o.renderOrder = 2;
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
  backdrop = true, // false: 배경 없이 얼굴만 (새 디자인은 화면 바탕색 위에 바로 놓는다)
  onState,
  onProgress,
  gate = true, // LOADGATE: 화면 전체 물 차오름 로딩 화면으로 덮고, 다 준비된 뒤에 걷는다(false 면 3D 칸 안 로딩 판)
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
  let track = trackFor(text);
  let trackText = String(text ?? '');
  let clipSeq = 0; // 시험용: 입 움직임을 새로 정할 때마다 올라가는 번호
  let raf = 0;
  let ro = null;
  let loaded = false;
  let playing = false;
  let playSpeed = 1;
  let playT = track.stillT;
  let lastNow = 0;

  // 품질 단계: 기기 판별 + 실행 중 자동 낮춤(?q= 로 강제하면 고정)
  const tierKey = getQualityTier();
  const tier = getTierConfig();
  const qualityForced = !!readQualityOverride();
  let ladderStep = readStepOverride();
  let inView = true;
  let io = null;
  let lockedLight = LADDER[ladderStep].light && tier.upgrade; // 더 가벼운 GLB로 내려간 뒤에는 고화질 교체를 하지 않는다
  const useHQ = startsHQ(); // PC: 처음부터 고화질판(들어간 뒤 교체 없음)
  let mods = null;
  const tpls = { head: null, outfit: null };
  const t0m = performance.now();
  const mk = (n) => { stats.marks[n] = Math.round(performance.now() - t0m); };
  const stats = { marks: {}, tier: tierKey, step: 0, dpr: 0, w: 0, h: 0, renders: 0, head: '', forced: qualityForced };
  if (typeof window !== 'undefined') window.__ll3d = stats;
  // 자동 낮춤: 로딩 게이트가 덮고 있는 동안에만 fps를 재어 해상도·판을 정한다(들어간 뒤에는 바꾸지 않는다)
  const MIN_FPS = 45;
  const rafWait = () => new Promise((r) => requestAnimationFrame(r));
  /** 프레임 간격이 세 번 잇달아 50ms 안이 될 때까지(최대 maxMs) 기다린다 */
  const settleFrames = async (maxMs) => {
    const t0 = performance.now();
    let last = await rafWait(); let ok = 0;
    while (!disposed && ok < 3 && performance.now() - t0 < maxMs) {
      const now = await rafWait();
      ok = now - last < 50 ? ok + 1 : 0;
      last = now;
    }
  };
  /** ms 동안 rAF 횟수로 fps를 어림한다 */
  const measureFps = async (ms) => {
    const t0 = await rafWait(); let n = 0; let now = t0;
    while (!disposed && now - t0 < ms) { now = await rafWait(); n += 1; }
    return now > t0 ? (n * 1000) / (now - t0) : 60;
  };

  // 자연스러운 생동감 상태 (3~6초 무작위 깜빡임 · 미세 시선 · 호흡/고개 미세 흔들림)
  // 움직임 줄이기: OS 설정과 앱 설정(data-reduce-motion) 둘 다, 매 프레임 다시 본다(중간에 바꿔도 반영, QAA11Y 4)
  const reduceMotion = () => typeof window !== 'undefined' && reducedMotion();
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
    if (combos.length === 0) compensateLite(morphs);
    for (const [k, list] of bindings) {
      const v = morphs[k] ?? 0;
      for (const b of list) b.infl[b.idx] = v;
    }
    for (const c of combos) {
      let w = 1;
      for (const part of c.parts) w *= Math.max(0, morphs[part] ?? 0);
      c.infl[c.idx] = w;
    }
    // 시험용 값: 입 모프의 크기를 남겨 두면 자동 시험(_qa/quiz-face.mjs)이 입이 실제로 움직이는지 잴 수 있다
    stats.pose = { t: tSec, dur: track.duration, playing, jaw: morphs.jawOpen ?? 0, n: (stats.pose?.n ?? 0) + 1, text: trackText, seq: clipSeq };
    const u = track.duration > 0 ? clamp01(tSec / track.duration) : 0;
    onProgress?.({ u, t: tSec, duration: track.duration, syl, playing });
  };

  const applyIdleTransform = (t) => {
    if (!headRig || reduceMotion()) return;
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
    stats.renders += 1;
  };

  const startLoop = () => {
    // 움직임 줄이기여도 입은 움직인다(말하는 입은 내용이지 장식이 아니다). 깜빡임·시선·흔들림만 끈다.
    if (disposed || raf || document.hidden || !inView) return;
    lastNow = 0;
    raf = requestAnimationFrame(loop);
  };

  let lastRenderNow = 0;

  const loop = (now) => {
    if (disposed) { raf = 0; return; }
    // 탭이 숨겨졌거나 화면 밖이면 루프를 완전히 멈춘다(다시 보이면 visibility/IntersectionObserver가 깨운다)
    if (document.hidden || !inView) {
      raf = 0;
      lastNow = 0;
      return;
    }
    // 쉴 때는 30fps, 말할 때는 최대 60fps(120Hz 화면에서도 60으로 묶어 아이패드 프로 발열을 줄인다)
    if (now - lastRenderNow < (playing ? 15 : 33)) {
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
    if (reduceMotion()) { /* 깜빡임 없음 */ } else if (blinkActiveT >= 0) {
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
    if (!reduceMotion() && idleTime >= nextGazeAt) {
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
        raf = reduceMotion() ? 0 : requestAnimationFrame(loop); // 움직임 줄이기: 끝나면 루프를 멈춘다
        return;
      }
    }

    applyPoseAt(playT, { blink, gx: gazeX, gy: gazeY });
    applyIdleTransform(idleTime);
    renderOnce();
    raf = reduceMotion() && !playing ? 0 : requestAnimationFrame(loop);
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
    const step = LADDER[ladderStep];
    const cap = Math.min(window.devicePixelRatio || 1, tier.cap, step.cap);
    const fit = Math.sqrt((tier.budget * step.budgetK) / (w * h));
    const dpr = Math.max(0.75, Math.round(Math.min(cap, fit) * 20) / 20);
    if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr);
    if (stats.w !== w || stats.h !== h || stats.dpr !== dpr) renderer.setSize(w, h, false);
    stats.w = w; stats.h = h; stats.dpr = dpr; stats.step = ladderStep;
    cam.aspect = w / h;
    placeCamera(curCamName);
  };

  let swapModels = null;
  const restoreStep = () => {
    if (disposed || ladderStep <= 0) return;
    ladderStep -= 1;
    resize();
  };
  const onVisibility = () => {
    if (!document.hidden) startLoop();
  };

  const onContextLost = (e) => {
    e.preventDefault();
    if (!disposed) onState?.('fail', 'webgl-lost');
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  // 로딩 표시: 화면 전체 게이트(기본) 또는 3D 칸 안 로딩 판. 둘 다 setProgress(0~100)·busy·done·destroy 를 같은 모양으로 쓴다
  const lipLoader = gate ? (() => {
    const h = openGate();
    return { setProgress(pct) { h.set(pct / 100); }, busy() {}, done() { h.done(); }, destroy() { h.cancel(); } };
  })() : mountLipLoaderOverlay(canvas);
  const stage = (p) => lipLoader.setProgress(p); // 받은 뒤 단계별 진행률(%)

  const readyPromise = (async () => {
    if (forceNo3d || !hasWebGL()) {
      lipLoader.destroy();
      onState?.('fail', 'no-webgl');
      return false;
    }

    // 이 기기가 쓸 두상·의상(PC는 고화질판)의 받은 바이트를 진행률로 쓴다. 게이트에서는 받기가 0~70%, 조립·준비가 70~100%
    const initHeadUrl = useHQ ? HEAD_HQ_URL : HEAD_LITE_URL;
    const initOutfitUrl = useHQ ? pickUpgradeOutfitUrl() : pickInitialOutfitUrl();
    const progState = useHQ ? { hL: 0, hT: 5250000, oL: 0, oT: 3380000 } : { hL: 0, hT: 1970000, oL: 0, oT: 1340000 };
    const DL_SHARE = gate ? 70 : 96;
    const updateLoaderPct = () => {
      const tot = Math.max(1, progState.hT + progState.oT);
      const cur = Math.min(tot, progState.hL + progState.oL);
      lipLoader.setProgress((cur / tot) * DL_SHARE);
    };
    const unsubH = trackUrlProgress(initHeadUrl, (l, t) => {
      progState.hL = l;
      if (t > 0) progState.hT = t;
      updateLoaderPct();
    });
    const unsubO = trackUrlProgress(initOutfitUrl, (l, t) => {
      progState.oL = l;
      if (t > 0) progState.oT = t;
      updateLoaderPct();
    });

    const [modelRes, outfitRes, threeMods] = await Promise.all([
      loadHeadBuffer({ hq: useHQ }),
      loadOutfitBuffer({ hq: useHQ }),
      loadThreeModules(),
    ]);
    unsubH();
    unsubO();
    mk('fetched');
    lipLoader.busy();
    stage(DL_SHARE);
    // 화면 전환 움직임이 끝난 뒤에 조립·셰이더 준비를 시작한다(전환과 겹치면 전환이 멈칫한다). 게이트가 덮고 있으면 기다릴 것 없다
    if (!gate) await waitTransitionsQuiet();
    else await yieldToMain();
    mk('quiet');
    if (disposed) {
      lipLoader.destroy();
      return false;
    }
    if (!modelRes.ok) {
      lipLoader.destroy();
      onState?.('fail', modelRes.reason);
      return false;
    }
    try {
      mods = threeMods;
      const { THREE, RoomEnvironment } = threeMods;
      if (disposed) {
        lipLoader.destroy();
        return false;
      }

      mk('renderer0');
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.toneMappingExposure = 1.04;

      scene = new THREE.Scene();
      if (backdrop) {
        backdropTex = createStudioBackdropTexture(THREE);
        scene.background = backdropTex;
      }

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

      mk('env');
      stage(73);
      await yieldToMain();
      const headTpl = await acquireTemplate(modelRes, 'head', threeMods);
      mk('headParsed');
      stage(80);
      await yieldToMain();
      tpls.head = headTpl;
      stats.head = headTpl.url.split('/').pop();
      if (disposed) {
        lipLoader.destroy();
        return false;
      }

      const pivotY = 1.45;
      headRig = new THREE.Group();
      headRig.position.set(0, pivotY, 0);
      scene.add(headRig);

      torsoRig = new THREE.Group();
      scene.add(torsoRig);

      // 복제본은 지오메트리·재질·텍스처를 템플릿과 나눠 쓰므로 떼어 내기만 한다(GPU 해제는 releaseTemplate)
      const detach = (obj) => { obj?.parent?.remove(obj); };

      const morphKeys = Object.keys(toMetaHumanMorphs(REST));
      const bindHeadMorphs = (headRoot) => {
        bindings = new Map();
        combos = [];
        headRoot.traverse((o) => {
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
      };

      let curHeadRoot = threeMods.SkeletonUtils.clone(headTpl.root);
      curHeadRoot.position.set(0, -pivotY, 0);
      headRig.add(curHeadRoot);
      bindHeadMorphs(curHeadRoot);

      let curOutfitHead = null;
      let curOutfitTorso = null;
      const attachOutfitScene = (oScene) => {
        const headAttach = oScene.getObjectByName('HeadAttach');
        const torsoAttach = oScene.getObjectByName('TorsoAttach');
        if (headAttach) {
          headAttach.position.y -= pivotY;
          headRig.add(headAttach);
          curOutfitHead = headAttach;
        }
        if (torsoAttach) {
          torsoRig.add(torsoAttach);
          curOutfitTorso = torsoAttach;
        }
        if (!headAttach && !torsoAttach) {
          oScene.position.y -= pivotY;
          headRig.add(oScene);
          curOutfitHead = oScene;
        }
      };

      if (outfitRes.ok) {
        try {
          const outfitTpl = await acquireTemplate(outfitRes, 'outfit', threeMods);
          tpls.outfit = outfitTpl;
          mk('outfitParsed');
          stage(86);
          if (!disposed) attachOutfitScene(threeMods.SkeletonUtils.clone(outfitTpl.root));
        } catch {
          // 의상·헤어 보조 파일 로드 실패 시 두상만으로 정상 계속
        }
      }

      mk('attached');
      // 셰이더 컴파일을 브라우저 병렬 컴파일에 맡겨 첫 그리기에서 메인 스레드가 길게 멈추지 않게 한다
      try { if (renderer.compileAsync) await renderer.compileAsync(scene, cam); } catch { /* 컴파일 선행 실패는 첫 그리기에서 처리된다 */ }
      mk('compiled');
      stage(91);
      if (disposed) {
        lipLoader.destroy();
        return false;
      }
      // 텍스처(피부·머리카락·옷)를 GPU에 미리 다 올린다: 첫 그리기 뒤에 하나씩 늦게 붙는 일이 없게
      {
        const texs = new Set();
        scene.traverse((o) => {
          if (!o.isMesh) return;
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) for (const v of Object.values(m || {})) if (v?.isTexture) texs.add(v);
        });
        let i = 0;
        for (const t of texs) {
          if (disposed) break;
          try { renderer.initTexture(t); } catch { /* 첫 그리기에서 올린다 */ }
          i += 1;
          stage(91 + (6 * i) / Math.max(1, texs.size));
          await yieldToMain();
        }
        stats.texs = texs.size;
        mk('textures');
      }
      if (disposed) {
        lipLoader.destroy();
        return false;
      }
      const root = curHeadRoot;
      scene.updateMatrixWorld(true);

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

      // 모델 교체(고화질 올리기·더 가벼운 판으로 내리기): 새 것을 모두 파싱해 둔 뒤 한 번에 바꾸고 바로 그려서 깜빡임이 없다
      swapModels = async (headRes, outfitRes, { upgrade = false } = {}) => {
        const nh = headRes?.ok ? await acquireTemplate(headRes, 'head', threeMods) : null;
        let no = null;
        if (outfitRes?.ok) {
          try { no = await acquireTemplate(outfitRes, 'outfit', threeMods); } catch { no = null; }
        }
        if (disposed || (upgrade && lockedLight)) {
          releaseTemplate(nh);
          releaseTemplate(no);
          return;
        }
        // 새 모델의 셰이더·텍스처를 바꾸기 전에 미리 준비한다. 준비 없이 바꾸면 바꾼 첫 그리기에서
        // 셰이더 링크를 기다리느라 얼굴이 1~2초 멈춘다(PC 고화질 교체에서 잰 값).
        const nextHead = nh && nh !== tpls.head ? threeMods.SkeletonUtils.clone(nh.root) : null;
        const nextOutfit = no && no !== tpls.outfit ? threeMods.SkeletonUtils.clone(no.root) : null;
        if (nextHead || nextOutfit) {
          const warm = new THREE.Group();
          if (nextHead) warm.add(nextHead);
          if (nextOutfit) warm.add(nextOutfit);
          try { if (renderer.compileAsync) await renderer.compileAsync(warm, cam, scene); } catch { /* 첫 그리기에서 처리된다 */ }
          const texs = new Set();
          warm.traverse((o) => {
            if (!o.isMesh) return;
            for (const m of Array.isArray(o.material) ? o.material : [o.material]) for (const v of Object.values(m || {})) if (v?.isTexture) texs.add(v);
          });
          for (const t of texs) { if (disposed) break; try { renderer.initTexture(t); } catch { /* */ } await yieldToMain(); }
          // 남은 준비(입 모양 변형 텍스처 만들기·올리기, 병렬 컴파일이 없는 기기의 링크 대기)는 한 번에 200ms 남짓 걸린다
          // → 말하는 중이면 끝날 때까지 미루고(최대 15초), 화면 밖 4x4 판에 한 번 그려 두어 바꾸는 순간에는 아무것도 기다리지 않게 한다
          if (upgrade) await new Promise((r) => setTimeout(r, 1200)); // 얼굴이 막 드러나는 교차 페이드와 겹치지 않게
          const t0 = performance.now();
          while (!disposed && playing && performance.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 200));
          await new Promise((r) => ('requestIdleCallback' in window ? window.requestIdleCallback(() => r(), { timeout: 600 }) : setTimeout(r, 50)));
          if (!disposed && renderer && scene && cam) {
            const hidden = [curHeadRoot, curOutfitHead, curOutfitTorso].filter(Boolean);
            // 같은 화면(캔버스)에 1픽셀만 잘라 그린다: 렌더 타깃에 그리면 출력 방식이 달라 셰이더를 또 컴파일한다
            scene.add(warm);
            hidden.forEach((o) => { o.visible = false; });
            try {
              renderer.setScissorTest(true);
              renderer.setScissor(0, 0, 1, 1);
              renderer.render(scene, cam);
            } catch { /* */ } finally {
              renderer.setScissorTest(false);
              hidden.forEach((o) => { o.visible = true; });
              scene.remove(warm);
              renderOnce(); // 같은 작업 안에서 원래 얼굴로 다시 그려 깜빡임이 없다
            }
            await nextFrame();
          }
          if (nextHead) warm.remove(nextHead);
          if (nextOutfit) warm.remove(nextOutfit);
        }
        if (disposed || (upgrade && lockedLight)) {
          releaseTemplate(nh);
          releaseTemplate(no);
          return;
        }
        if (nh) {
          if (nh === tpls.head) releaseTemplate(nh);
          else {
            const next = nextHead;
            next.position.set(0, -pivotY, 0);
            detach(curHeadRoot);
            headRig.add(next);
            curHeadRoot = next;
            bindHeadMorphs(next);
            releaseTemplate(tpls.head, { freeGpu: true });
            tpls.head = nh;
            stats.head = nh.url.split('/').pop();
          }
        }
        if (no) {
          if (no === tpls.outfit) releaseTemplate(no);
          else {
            detach(curOutfitHead);
            detach(curOutfitTorso);
            curOutfitHead = null;
            curOutfitTorso = null;
            attachOutfitScene(nextOutfit);
            releaseTemplate(tpls.outfit, { freeGpu: true });
            tpls.outfit = no;
          }
        }
        applyPoseAt(playT, { gx: gazeX, gy: gazeY });
        renderOnce();
      };

      mk('shots');
      loaded = true;
      ro = new ResizeObserver(resize);
      ro.observe(canvas);
      if (typeof IntersectionObserver !== 'undefined') {
        io = new IntersectionObserver((entries) => {
          const last = entries[entries.length - 1];
          const was = inView;
          inView = !!last?.isIntersecting;
          if (inView && !was) startLoop();
        });
        io.observe(canvas);
      }
      document.addEventListener('visibilitychange', onVisibility);
      resize();
      applyPoseAt(track.stillT);
      mk('preRender');
      renderOnce();
      mk('firstRender');
      // 첫 그리기 명령이 GPU에서 끝나 화면에 나갈 때까지 두 프레임 기다린 뒤 걷는다
      // → 로딩 판이 걷힌 다음에 얼굴이 멈칫하는 일(셰이더 링크 대기)이 없다
      await nextFrame();
      if (disposed) { lipLoader.destroy(); return false; }
      renderOnce();
      await nextFrame();
      if (disposed) { lipLoader.destroy(); return false; }
      mk('firstFrame');
      stage(98);
      if (gate) {
        // FIXB(QAA11Y 3): 덮개는 첫 그리기 직후 걷는다(예전엔 프레임 안정·fps 재기까지 약 2.4초 더 덮었다).
        // 프레임 안정·fps 재기·해상도 낮추기는 들어간 뒤 뒤에서 한다. 더 가벼운 얼굴로 바꾸기는 아주 느릴 때만(한 번 바뀔 수 있음).
        lipLoader.done();
        await whenGateClear();
        if (disposed) return false;
        mk('entered');
        startLoop();
        onState?.('ready');
        (async () => {
          await settleFrames(1200);
          mk('stable');
          if (!qualityForced && !reduceMotion() && !disposed) {
            let prevFps = 0;
            for (let i = 0; i < 2 && !disposed; i++) {
              const fps = await measureFps(500);
              stats.fps = Math.round(fps);
              if (fps >= MIN_FPS) break;
              if (i > 0 && fps < prevFps * 1.1) { restoreStep(); break; }
              if (ladderStep >= LADDER.length - 1) break;
              prevFps = fps;
              ladderStep += 1;
              resize();
            }
            if (!disposed && LADDER[ladderStep].light && useHQ && !lockedLight) {
              lockedLight = true;
              const [h, o] = await Promise.all([loadHeadBuffer({ hq: false }), loadOutfitBuffer({ hq: false })]);
              if (!disposed) await swapModels(h, o);
            }
            mk('adapted');
          }
        })().catch(() => { /* 품질 조정은 못 해도 얼굴은 그대로 */ });
      } else {
        lipLoader.done();
        startLoop();
        onState?.('ready');
      }
      return true;
    } catch {
      lipLoader.destroy();
      if (!disposed) onState?.('fail', 'load-error');
      return false;
    }
  })();

  return {
    readyPromise,
    setText(nextText) {
      playing = false;
      track = trackFor(nextText);
      trackText = String(nextText ?? '');
      clipSeq += 1;
      playT = track.stillT;
      applyPoseAt(playT);
      renderOnce();
      return track;
    },
    /** from(0~1): 재생 바를 끌어 둔 자리부터 이어서 말한다 */
    play(speed = 1, from = 0) {
      if (!loaded || disposed) return;
      playSpeed = speed;
      playT = clamp01(from) * track.duration;
      lastNow = 0;
      playing = true;
      (stats.plays ||= []).push({ text: trackText, ts: Math.round(performance.now()) }); // 시험용: 재생이 시작된 순간과 그때의 말
      if (stats.plays.length > 200) stats.plays.shift();
      startLoop();
    },
    stop() {
      playing = false;
    },
    /** 문제가 바뀔 때: 재생을 멈추고 입을 다문 중립 얼굴(0초 지점)로 돌린다. 이전 입 모양이 남지 않게 */
    neutral() {
      playing = false;
      playT = 0;
      applyPoseAt(0);
      renderOnce();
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
      lipLoader.destroy();
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      ro?.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      // 모델은 주소별 템플릿을 여러 화면이 나눠 쓴다: 마지막 사용자가 놓을 때만 GPU 자원을 해제한다
      releaseTemplate(tpls.head, { freeGpu: true });
      releaseTemplate(tpls.outfit, { freeGpu: true });
      tpls.head = null;
      tpls.outfit = null;
      if (scene) {
        scene.environment?.dispose?.();
        backdropTex?.dispose?.();
      }
      const r = renderer;
      r?.dispose?.();
      // 캔버스가 화면에서 빠졌다면 WebGL 컨텍스트도 돌려준다(사파리는 컨텍스트 수 제한이 있다)
      if (r) setTimeout(() => { if (!canvas.isConnected) r.forceContextLoss?.(); }, 0);
      renderer = null;
      scene = null;
    },
  };
}
