// GM2 공용 엔진 — 음성·효과음 합성, buildMouthTrack 입모양·음절 동기화, 2D 도카 60아이템(+미니 썸네일), 내 최고 기록, 어려웠던 말 카드 담기, 결과 화면
import { icon, esc, toast } from '../components.js';
import { bubbles, waterWave, haptic, reducedMotion, countUp } from '../motion.js';
import { prefs } from './dc1-extra.js';
import { store } from './dc3-extra.js';
import { buildMouthTrack } from './practice-3d.js';
import { DOKA_ITEMS } from './play-gm2-data.js';
import { say as ttsSay, stop as ttsStop, preload as ttsPreload, getKnownDuration as ttsKnownDuration } from '../tts-play.js';

let cssLoaded = false;
export function ensureGm2Css() {
  if (cssLoaded || document.querySelector('link[href*="play-gm2.css"]')) {
    cssLoaded = true;
    return;
  }
  cssLoaded = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('../play-gm2.css', import.meta.url).href;
  document.head.appendChild(link);
}

/** 화면 전환 시 이전 화면의 남은 토스트를 깔끔히 정리 */
export function clearStaleToasts() {
  try {
    document.querySelectorAll('#overlay-root .toast, .toast').forEach((el) => el.remove());
  } catch { /* ignore */ }
}

/* ───────── 내 최고 기록 (개인 기록만, 타인 비교 없음) ───────── */
export function getBest(key, fallback = 0) {
  try {
    const raw = localStorage.getItem(`liplab.best.gm2.${key}`);
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  } catch {
    return fallback;
  }
}

export function saveBest(key, score) {
  const prev = getBest(key, 0);
  const isNew = score > prev;
  const best = isNew ? score : prev;
  try {
    localStorage.setItem(`liplab.best.gm2.${key}`, String(best));
  } catch { /* ignore */ }
  return { best, isNew };
}

/* ───────── 어려웠던 말 카드에 담기 (R3 store.hardWords 연동) ───────── */
export function isHardWordSaved(word) {
  return store.hardWords.some((w) => w.text === word);
}

export function toggleSaveHardWord(word, note = '놀이') {
  const idx = store.hardWords.findIndex((w) => w.text === word);
  if (idx >= 0) {
    store.hardWords.splice(idx, 1);
    return false;
  }
  const maxId = store.hardWords.reduce((m, w) => Math.max(m, w.id || 0), 0);
  store.hardWords.unshift({ id: maxId + 1, text: word, kind: '놀이', note });
  return true;
}

/* ───────── 소리 합성 (브라우저 TTS + Web Audio 부드러운 효과음) ───────── */
let audioCtx = null;
function getAudioCtx() {
  if (prefs().silent) return null;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch {
    return null;
  }
}

export function playFeedbackTone(kind = 'ok') {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = kind === 'ok'
      ? [{ f: 523.25, t: 0, d: 0.14 }, { f: 659.25, t: 0.1, d: 0.22 }]
      : kind === 'fanfare'
        ? [{ f: 523.25, t: 0, d: 0.13 }, { f: 659.25, t: 0.1, d: 0.13 }, { f: 783.99, t: 0.2, d: 0.26 }]
        : [{ f: 349.23, t: 0, d: 0.16 }];
    notes.forEach((n) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.f, now + n.t);
      gain.gain.setValueAtTime(0.001, now + n.t);
      gain.gain.exponentialRampToValueAtTime(0.11, now + n.t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.02);
    });
  } catch { /* ignore */ }
}

/* ───────── Ming-3.0 tts-play.js 연동 (say · stop · preload · 실제 길이 맞춤 입모양 동기화) ───────── */
export function preloadKo(list = []) {
  if (!Array.isArray(list) || !list.length) return;
  try { ttsPreload(list); } catch { /* ignore */ }
}

export function stopSpeak() {
  try { ttsStop(); } catch { /* ignore */ }
}

/** 한국어 음성 재생(tts-play.js say() 사용) + 실제 음원 길이에 맞춘 buildMouthTrack 입모양/음절 동기화 */
export function speakKo(text, { speaker = 'ming_f_adult', rate = 0.95, onFrame, onSyllable, onEnd, silentAudio = false } = {}) {
  stopSpeak();
  const cleanText = String(text || '').trim();
  const track = buildMouthTrack(cleanText);
  const speed = Math.max(0.5, Math.min(1.3, Number(rate) || 0.95));
  const knownSec = ttsKnownDuration(cleanText);
  let targetDurationMs = Math.max(420, ((knownSec > 0 ? knownSec : track.duration) / speed) * 1000);
  let stopped = false;
  let rafId = 0;
  let timerId = 0;

  if (!prefs().silent && !silentAudio && cleanText) {
    try {
      const p = ttsSay(cleanText, {
        speaker,
        rate: speed,
        onDuration(durSec) {
          if (!stopped && durSec > 0.15) targetDurationMs = (durSec / speed) * 1000;
        },
        onStart(durSec) {
          if (!stopped && durSec > 0.15) targetDurationMs = (durSec / speed) * 1000;
        },
      });
      if (p && typeof p.then === 'function') {
        p.then((res) => {
          if (stopped) return;
          const durSec = res?.duration || 0;
          if (durSec > 0.15) targetDurationMs = (durSec / speed) * 1000;
        }).catch(() => {});
      }
    } catch { /* ignore */ }
  }

  if (reducedMotion()) {
    onSyllable?.(0);
    onFrame?.({ jaw: 0.24, width: 0.14, round: 0.12, closure: 0, progress: 1 });
    timerId = window.setTimeout(() => {
      if (!stopped) onEnd?.();
    }, 320);
    return () => {
      stopped = true;
      clearTimeout(timerId);
      stopSpeak();
    };
  }

  const start = performance.now();
  let lastSyl = -2;
  const tick = (now) => {
    if (stopped) return;
    const progress = Math.min(1, (now - start) / Math.max(300, targetDurationMs));
    const elapsedSec = progress * track.duration;
    const seg = track.segs.find((s) => elapsedSec >= s.t0 && elapsedSec < s.t1)
      || track.segs[track.segs.length - 1];
    if (seg) {
      onFrame?.({ ...seg.p, progress });
      if (seg.syl !== lastSyl) {
        lastSyl = seg.syl;
        onSyllable?.(seg.syl);
      }
    }
    if (progress < 1) {
      rafId = requestAnimationFrame(tick);
    } else {
      onSyllable?.(-1);
      onFrame?.({ jaw: 0.08, width: 0.05, round: 0, closure: 0, progress: 1 });
      onEnd?.();
    }
  };
  rafId = requestAnimationFrame(tick);

  return () => {
    stopped = true;
    cancelAnimationFrame(rafId);
    clearTimeout(timerId);
    stopSpeak();
  };
}

/** 소리 숨은그림용 Web Audio 환경음 합성 */
export function playSceneSound(label, cue, { subtitleOnly = false } = {}) {
  const ctx = subtitleOnly ? null : getAudioCtx();
  if (ctx) {
    try {
      const now = ctx.currentTime;
      const c = `${label} ${cue}`;
      if (/딩동|초인종|종|알림|타이머|벨/.test(c)) {
        [880, 659.25].forEach((f, i) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f, now + i * 0.24);
          g.gain.setValueAtTime(0.001, now + i * 0.24);
          g.gain.exponentialRampToValueAtTime(0.14, now + i * 0.24 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.24 + 0.45);
          osc.connect(g).connect(ctx.destination);
          osc.start(now + i * 0.24);
          osc.stop(now + i * 0.24 + 0.48);
        });
      } else if (/똑딱|시계|가위|딸깍|집게|스캐너|키보드/.test(c)) {
        [0, 0.22, 0.44, 0.66].forEach((t, i) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(i % 2 === 0 ? 1150 : 880, now + t);
          g.gain.setValueAtTime(0.12, now + t);
          g.gain.exponentialRampToValueAtTime(0.001, now + t + 0.055);
          osc.connect(g).connect(ctx.destination);
          osc.start(now + t);
          osc.stop(now + t + 0.06);
        });
      } else if (/짹짹|새|갈매기|귀뚜라미|호루라기/.test(c)) {
        [0, 0.26, 0.52].forEach((t) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(1600, now + t);
          osc.frequency.exponentialRampToValueAtTime(2450, now + t + 0.09);
          osc.frequency.exponentialRampToValueAtTime(1750, now + t + 0.16);
          g.gain.setValueAtTime(0.001, now + t);
          g.gain.linearRampToValueAtTime(0.1, now + t + 0.03);
          g.gain.exponentialRampToValueAtTime(0.001, now + t + 0.18);
          osc.connect(g).connect(ctx.destination);
          osc.start(now + t);
          osc.stop(now + t + 0.2);
        });
      } else if (/보글|물|파도|바람|쉬익|쏴아|빗|계곡|드라이어|세탁기/.test(c)) {
        const bufSize = Math.floor(ctx.sampleRate * 0.9);
        const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * 0.45;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(/보글|물/.test(c) ? 620 : 950, now);
        filter.Q.value = 1.6;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.14, now + 0.15);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
        src.connect(filter).connect(g).connect(ctx.destination);
        src.start(now);
      } else {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(560, now + 0.2);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.12, now + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        osc.connect(g).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.38);
      }
    } catch { /* ignore */ }
  }
}

/* ───────── 단어 단위 자연스러운 자막 음절 강조 + 입모양 단서 가이드 (buildMouthTrack) ───────── */
export function mouthShapeSummary(p = {}) {
  if ((p.closure ?? 0) > 0.7) return '입술 닫힘 (ㅁ·ㅂ·ㅍ)';
  if ((p.round ?? 0) > 0.45) return '입술 둥글게 (ㅗ·ㅜ)';
  if ((p.jaw ?? 0) > 0.34) return '턱 크게 열기 (ㅏ·ㅓ)';
  if ((p.width ?? 0) > 0.22) return '옆으로 펴기 (ㅣ·ㅡ)';
  return '자연스럽게 발음';
}

export function mouthPathsFromViseme(p = {}) {
  const jaw = Math.max(0, Math.min(1, p.jaw ?? 0.16));
  const width = Math.max(0, Math.min(1, p.width ?? 0.08));
  const round = Math.max(0, Math.min(1, p.round ?? 0.08));
  const closure = Math.max(0, Math.min(1, p.closure ?? 0));

  const halfW = 36 + width * 14 - round * 15;
  const openY = closure > 0.7 ? 2 : 5 + jaw * 24 + round * 5;
  const xL = 70 - halfW;
  const xR = 70 + halfW;
  const cy = 44;
  const upper = `M ${xL.toFixed(1)} ${cy} Q 70 ${(cy - openY * 0.7 - 5).toFixed(1)} ${xR.toFixed(1)} ${cy}`;
  const lower = `M ${xL.toFixed(1)} ${cy} Q 70 ${(cy + openY * 1.05 + 5).toFixed(1)} ${xR.toFixed(1)} ${cy}`;
  return { upper, lower, rx: Math.max(12, halfW * 0.78), ry: Math.max(4, openY * 0.72) };
}

/** 띄어쓰기를 살린 읽기 편한 어절·음절 강조 HTML */
function buildWordGroupedSyllables(rawText) {
  const words = String(rawText || '').trim().split(/\s+/).filter(Boolean);
  let sylIdx = 0;
  return words.map((word) => {
    const chars = [...word.normalize('NFC')].map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      const isHangul = (code >= 0xac00 && code <= 0xd7a3) || (code >= 0x3131 && code <= 0x3163);
      if (isHangul) {
        const html = `<span class="gm2-syl" data-syl="${sylIdx}">${esc(ch)}</span>`;
        sylIdx += 1;
        return html;
      }
      return `<span class="gm2-punct">${esc(ch)}</span>`;
    }).join('');
    return `<span class="gm2-word">${chars}</span>`;
  }).join(' ');
}

export function renderLipGuideHtml(text, { id = 'gm2-lip', active = false } = {}) {
  const initFrame = { jaw: 0.24, width: 0.12, round: 0.1, closure: 0 };
  const { upper, lower, rx, ry } = mouthPathsFromViseme(initFrame);
  return `<div class="gm2-lip-box${active ? ' is-active' : ''}" id="${id}" aria-label="입모양과 음절 안내">
    <div class="gm2-lip-head">
      <svg class="gm2-lip-mini" viewBox="0 0 140 88" aria-hidden="true">
        <rect x="4" y="4" width="132" height="80" rx="20" fill="#F4F6FA" />
        <ellipse class="gm2-lip-core" cx="70" cy="44" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="rgba(21, 93, 252, 0.12)" />
        <path class="gm2-lip-upper" d="${upper}" fill="none" stroke="#101828" stroke-width="4.5" stroke-linecap="round" />
        <path class="gm2-lip-lower" d="${lower}" fill="none" stroke="var(--c-type-lips)" stroke-width="4.5" stroke-linecap="round" />
      </svg>
      <div class="gm2-lip-meta">
        <span class="gm2-lip-badge" data-lip-cue>${esc(mouthShapeSummary(initFrame))}</span>
        <div class="gm2-lip-words" aria-label="음절 강조 자막">${buildWordGroupedSyllables(text)}</div>
      </div>
    </div>
  </div>`;
}

export function updateLipGuide(boxEl, frame, activeSyl) {
  if (!boxEl) return;
  if (frame) {
    const { upper, lower, rx, ry } = mouthPathsFromViseme(frame);
    const u = boxEl.querySelector('.gm2-lip-upper');
    const l = boxEl.querySelector('.gm2-lip-lower');
    const c = boxEl.querySelector('.gm2-lip-core');
    const cue = boxEl.querySelector('[data-lip-cue]');
    if (u) u.setAttribute('d', upper);
    if (l) l.setAttribute('d', lower);
    if (c) {
      c.setAttribute('rx', rx.toFixed(1));
      c.setAttribute('ry', ry.toFixed(1));
    }
    if (cue) cue.textContent = mouthShapeSummary(frame);
  }
  if (activeSyl !== undefined) {
    boxEl.querySelectorAll('.gm2-syl').forEach((sp) => {
      const idx = Number(sp.dataset.syl);
      sp.classList.toggle('is-now', idx === activeSyl);
      sp.classList.toggle('is-done', activeSyl >= 0 && idx < activeSyl);
    });
  }
}

/* ───────── 2D 도카 60개 아이템 상태, 미니 썸네일 & 멀티 슬롯 렌더러 ───────── */
const DOKA_UNLOCK_KEY = 'liplab.doka.unlocked.v2';
const DOKA_OUTFIT_KEY = 'liplab.doka.outfit.v2';
const DEFAULT_UNLOCKED_IDS = [
  'game-doka-001', 'game-doka-002', 'game-doka-004',
  'game-doka-013', 'game-doka-014', 'game-doka-017',
  'game-doka-025', 'game-doka-026', 'game-doka-031',
  'game-doka-037', 'game-doka-038', 'game-doka-041',
  'game-doka-049', 'game-doka-050', 'game-doka-052',
];
const DEFAULT_OUTFIT = {
  모자: 'game-doka-004',
  옷: '',
  장식: 'game-doka-025',
  소품: '',
  배경: 'game-doka-049',
};

export function getDokaUnlockedSet() {
  try {
    const raw = localStorage.getItem(DOKA_UNLOCK_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length) return new Set(arr);
    }
  } catch { /* ignore */ }
  return new Set(DEFAULT_UNLOCKED_IDS);
}

export function saveDokaUnlockedSet(set) {
  try {
    localStorage.setItem(DOKA_UNLOCK_KEY, JSON.stringify([...set]));
  } catch { /* ignore */ }
}

export function unlockNextDokaItem() {
  const unlocked = getDokaUnlockedSet();
  const locked = DOKA_ITEMS.find((it) => !unlocked.has(it.id));
  if (!locked) return null;
  unlocked.add(locked.id);
  saveDokaUnlockedSet(unlocked);
  return locked;
}

export function getDokaOutfit() {
  try {
    const raw = localStorage.getItem(DOKA_OUTFIT_KEY);
    if (raw) {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') return { ...DEFAULT_OUTFIT, ...obj };
    }
  } catch { /* ignore */ }
  return { ...DEFAULT_OUTFIT };
}

export function saveDokaOutfit(outfit) {
  try {
    localStorage.setItem(DOKA_OUTFIT_KEY, JSON.stringify(outfit));
    localStorage.setItem('liplab.doka.acc', outfit.모자 || 'none');
  } catch { /* ignore */ }
}

function itemColorFromName(name) {
  if (/노란|밀짚|금테|별빛|해바라기|가을|보름달/.test(name)) return ['#F59E0B', '#FEF3C7', '#B45309'];
  if (/분홍|벚꽃|꽃/.test(name)) return ['#EC4899', '#FCE7F3', '#9D174D'];
  if (/빨간|단풍|산호|딸기/.test(name)) return ['#DC2626', '#FEE2E2', '#991B1B'];
  if (/연두|초록|풀|숲|공원|새싹|산/.test(name)) return ['#16A34A', '#DCFCE7', '#166534'];
  if (/하늘|파란|바다|물결|우비|눈/.test(name)) return ['#0284C7', '#E0F2FE', '#075985'];
  if (/보라|밤|달/.test(name)) return ['#6366F1', '#E0E7FF', '#3730A3'];
  if (/갈색|카페|커피|체크|바리스타|전통|탐험|빵/.test(name)) return ['#92400E', '#FFEDD5', '#78350F'];
  if (/흰|요리사|약사|가운|진주/.test(name)) return ['#94A3B8', '#F1F5F9', '#334155'];
  if (/검정|선글라스|직장|재킷/.test(name)) return ['#1E293B', '#E2E8F0', '#0F172A'];
  return ['#0F766E', '#CCFBF1', '#115E59'];
}

function renderBgLayer(item) {
  if (!item) {
    return `<g aria-hidden="true">
      <rect x="0" y="0" width="360" height="248" rx="24" fill="rgba(255,255,255,0.68)" />
      <circle cx="58" cy="54" r="22" fill="#155DFC" fill-opacity="0.08" />
      <circle cx="308" cy="68" r="18" fill="#155DFC" fill-opacity="0.07" />
    </g>`;
  }
  const [main, soft, deep] = itemColorFromName(item.name);
  if (/산책로|공원|숲|단풍|봄|벚꽃/.test(item.name)) {
    return `<g aria-hidden="true">
      <rect x="0" y="0" width="360" height="248" rx="24" fill="${soft}" />
      <path d="M0 190 Q 95 162 185 184 T 360 176 L 360 248 L 0 248 Z" fill="${main}" fill-opacity="0.22" />
      <circle cx="56" cy="52" r="22" fill="${main}" fill-opacity="0.22" />
      <circle cx="306" cy="62" r="18" fill="${main}" fill-opacity="0.18" />
      <circle cx="272" cy="40" r="9" fill="#FFFFFF" fill-opacity="0.65" />
    </g>`;
  }
  if (/바다|해변|여름|파도/.test(item.name)) {
    return `<g aria-hidden="true">
      <rect x="0" y="0" width="360" height="248" rx="24" fill="#E0F2FE" />
      <circle cx="298" cy="52" r="22" fill="#FDE68A" />
      <path d="M0 182 Q 90 166 180 182 T 360 182 L 360 248 L 0 248 Z" fill="#38BDF8" fill-opacity="0.34" />
      <path d="M0 208 Q 90 194 180 208 T 360 208 L 360 248 L 0 248 Z" fill="#0284C7" fill-opacity="0.24" />
    </g>`;
  }
  if (/겨울|눈|달|밤/.test(item.name)) {
    return `<g aria-hidden="true">
      <rect x="0" y="0" width="360" height="248" rx="24" fill="${soft}" />
      <circle cx="58" cy="50" r="18" fill="${main}" fill-opacity="0.24" />
      <circle cx="288" cy="48" r="6" fill="#FFFFFF" />
      <circle cx="316" cy="86" r="5" fill="#FFFFFF" />
      <circle cx="50" cy="112" r="5" fill="#FFFFFF" />
      <path d="M0 198 Q 180 178 360 198 L 360 248 L 0 248 Z" fill="#FFFFFF" fill-opacity="0.78" />
    </g>`;
  }
  return `<g aria-hidden="true">
    <rect x="0" y="0" width="360" height="248" rx="24" fill="${soft}" />
    <rect x="30" y="34" width="66" height="52" rx="14" fill="#FFFFFF" fill-opacity="0.72" />
    <rect x="264" y="34" width="66" height="52" rx="14" fill="#FFFFFF" fill-opacity="0.72" />
    <path d="M0 198 L 360 198 L 360 248 L 0 248 Z" fill="${deep}" fill-opacity="0.1" />
  </g>`;
}

function renderClothesLayer(item) {
  if (!item) return '';
  const [main, soft, deep] = itemColorFromName(item.name);
  if (/앞치마/.test(item.name)) {
    return `<g aria-hidden="true">
      <path d="M96 164 L184 164 L190 212 Q140 222 90 212 Z" fill="${main}" />
      <rect x="122" y="182" width="36" height="20" rx="6" fill="${soft}" fill-opacity="0.85" />
    </g>`;
  }
  if (/한복|두루마기/.test(item.name)) {
    return `<g aria-hidden="true">
      <path d="M82 162 Q140 176 198 162 L202 206 Q140 222 78 206 Z" fill="${main}" />
      <path d="M114 164 L140 186 L166 164" fill="none" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round" />
      <path d="M144 182 L162 200" stroke="${deep}" stroke-width="5" stroke-linecap="round" />
    </g>`;
  }
  return `<g aria-hidden="true">
    <path d="M84 166 Q140 180 196 166 L200 206 Q140 222 80 206 Z" fill="${main}" />
    <path d="M118 168 Q140 182 162 168" fill="none" stroke="${soft}" stroke-width="5" stroke-linecap="round" />
    <circle cx="140" cy="186" r="3.5" fill="${soft}" />
    <circle cx="140" cy="199" r="3.5" fill="${soft}" />
  </g>`;
}

function renderAccLayer(item) {
  if (!item) return '';
  const [main, soft, deep] = itemColorFromName(item.name);
  if (/선글라스/.test(item.name)) {
    return `<g aria-hidden="true">
      <rect x="97" y="114" width="36" height="24" rx="10" fill="#101828" stroke="${deep}" stroke-width="3" />
      <rect x="147" y="114" width="36" height="24" rx="10" fill="#101828" stroke="${deep}" stroke-width="3" />
      <line x1="133" y1="125" x2="147" y2="125" stroke="#101828" stroke-width="4" />
    </g>`;
  }
  if (/안경/.test(item.name)) {
    return `<g aria-hidden="true">
      <circle cx="116" cy="126" r="17" fill="#FFFFFF" fill-opacity="0.22" stroke="${main}" stroke-width="4.5" />
      <circle cx="164" cy="126" r="17" fill="#FFFFFF" fill-opacity="0.22" stroke="${main}" stroke-width="4.5" />
      <line x1="133" y1="126" x2="147" y2="126" stroke="${main}" stroke-width="4.5" />
    </g>`;
  }
  if (/목도리|스카프|리본|넥타이|사원증|목걸이/.test(item.name)) {
    return `<g aria-hidden="true">
      <rect x="94" y="168" width="92" height="18" rx="9" fill="${main}" />
      <rect x="150" y="176" width="22" height="32" rx="8" fill="${deep}" />
      <rect x="130" y="178" width="20" height="24" rx="5" fill="${soft}" />
    </g>`;
  }
  return `<g aria-hidden="true">
    <circle cx="176" cy="164" r="13" fill="${main}" stroke="#FFFFFF" stroke-width="3" />
    <circle cx="176" cy="164" r="5" fill="${soft}" />
  </g>`;
}

function renderHatLayer(item) {
  if (!item) return '';
  const [main, soft, deep] = itemColorFromName(item.name);
  if (/왕관/.test(item.name)) {
    return `<g aria-hidden="true">
      <path d="M106 78 L116 46 L140 66 L164 46 L174 78 Z" fill="#F59E0B" stroke="#D97706" stroke-width="3.5" stroke-linejoin="round" />
      <circle cx="140" cy="64" r="4" fill="#FFFFFF" />
    </g>`;
  }
  if (/밀짚|탐험/.test(item.name)) {
    return `<g aria-hidden="true">
      <ellipse cx="140" cy="78" rx="68" ry="12" fill="${main}" />
      <path d="M100 76 C106 42 174 42 180 76 Z" fill="${main}" />
      <rect x="103" y="66" width="74" height="8" rx="4" fill="${deep}" />
    </g>`;
  }
  if (/머리띠|화관/.test(item.name)) {
    return `<g aria-hidden="true">
      <path d="M90 86 C102 44 178 44 190 86" fill="none" stroke="${main}" stroke-width="8" stroke-linecap="round" />
      <circle cx="116" cy="56" r="9" fill="${soft}" stroke="${main}" stroke-width="3" />
      <circle cx="140" cy="50" r="10" fill="${main}" />
      <circle cx="164" cy="56" r="9" fill="${soft}" stroke="${main}" stroke-width="3" />
    </g>`;
  }
  if (/요리사/.test(item.name)) {
    return `<g aria-hidden="true">
      <circle cx="116" cy="54" r="18" fill="#FFFFFF" stroke="#94A3B8" stroke-width="3" />
      <circle cx="140" cy="46" r="20" fill="#FFFFFF" stroke="#94A3B8" stroke-width="3" />
      <circle cx="164" cy="54" r="18" fill="#FFFFFF" stroke="#94A3B8" stroke-width="3" />
      <rect x="102" y="64" width="76" height="18" rx="7" fill="#FFFFFF" stroke="#94A3B8" stroke-width="3" />
    </g>`;
  }
  if (/털모자|복건/.test(item.name)) {
    return `<g aria-hidden="true">
      <circle cx="140" cy="38" r="11" fill="${soft}" stroke="${main}" stroke-width="3" />
      <path d="M96 80 C102 42 178 42 184 80 Z" fill="${main}" />
      <rect x="92" y="72" width="96" height="14" rx="7" fill="${deep}" />
    </g>`;
  }
  return `<g aria-hidden="true">
    <path d="M98 80 C104 44 176 44 182 80 Z" fill="${main}" />
    <rect x="90" y="74" width="108" height="14" rx="7" fill="${deep}" />
  </g>`;
}

function renderPropLayer(item) {
  if (!item) return '';
  const [main, soft, deep] = itemColorFromName(item.name);
  if (/꽃/.test(item.name)) {
    return `<g transform="translate(216 154)" aria-hidden="true">
      <line x1="0" y1="12" x2="0" y2="44" stroke="#16A34A" stroke-width="5" stroke-linecap="round" />
      <circle cx="-10" cy="4" r="9" fill="${main}" />
      <circle cx="10" cy="4" r="9" fill="${main}" />
      <circle cx="0" cy="-6" r="9" fill="${main}" />
      <circle cx="0" cy="6" r="7" fill="#FEF08A" />
    </g>`;
  }
  if (/등불|가방|컵|우산|책/.test(item.name)) {
    return `<g transform="translate(206 146)" aria-hidden="true">
      <rect x="4" y="14" width="34" height="38" rx="10" fill="${main}" stroke="#FFFFFF" stroke-width="3" />
      <path d="M12 14 C12 2 30 2 30 14" fill="none" stroke="${deep}" stroke-width="4" stroke-linecap="round" />
      <circle cx="21" cy="33" r="7" fill="${soft}" />
    </g>`;
  }
  return `<g transform="translate(208 152)" aria-hidden="true">
    <circle cx="20" cy="20" r="18" fill="${soft}" stroke="${main}" stroke-width="4" />
    <circle cx="20" cy="20" r="7" fill="${main}" />
  </g>`;
}

/** 옷장 카드용 44x44 아이템 미니 2D 일러스트 썸네일 */
export function renderDokaItemThumb(item) {
  const [, soft] = itemColorFromName(item.name);
  let vb = '66 28 148 76';
  let body = '';
  if (item.slot === '모자') {
    vb = '68 24 144 76';
    body = renderHatLayer(item);
  } else if (item.slot === '옷') {
    vb = '68 152 144 74';
    body = renderClothesLayer(item);
  } else if (item.slot === '장식') {
    vb = /목도리|스카프|리본|넥타이|사원증|목걸이/.test(item.name) ? '80 156 120 62' : /안경|선글라스/.test(item.name) ? '84 96 112 60' : '142 136 68 56';
    body = renderAccLayer(item);
  } else if (item.slot === '소품') {
    vb = '192 134 68 72';
    body = renderPropLayer(item);
  } else {
    vb = '0 0 360 248';
    body = renderBgLayer(item);
  }
  return `<span class="gm2-item-thumb" style="background:${soft}" aria-hidden="true">
    <svg viewBox="${vb}" preserveAspectRatio="xMidYMid meet">${body}</svg>
  </span>`;
}

let dokaSvgSeq = 0;
export function renderDokaFull({
  outfit = getDokaOutfit(),
  pose = 'base',
  size = 220,
  mouthPath = '',
  id = '',
  label = '내 2D 도카',
} = {}) {
  const uid = `gd2_${++dokaSvgSeq}`;
  const byId = (itemId) => (itemId ? DOKA_ITEMS.find((x) => x.id === itemId) : null);
  const bgItem = byId(outfit.배경);
  const clothItem = byId(outfit.옷);
  const accItem = byId(outfit.장식);
  const hatItem = byId(outfit.모자);
  const propItem = byId(outfit.소품);

  const eyeColor = 'var(--doka-eye)';
  const eyes = pose === 'happy'
    ? `<path d="M104 128 C109 115 123 115 128 128" fill="none" stroke="${eyeColor}" stroke-width="7.5" stroke-linecap="round"/>
       <path d="M152 128 C157 115 171 115 176 128" fill="none" stroke="${eyeColor}" stroke-width="7.5" stroke-linecap="round"/>`
    : pose === 'think'
      ? `<circle cx="120" cy="122" r="10" fill="${eyeColor}"/><circle cx="117" cy="119" r="3" fill="#FFFFFF"/>
         <circle cx="168" cy="122" r="10" fill="${eyeColor}"/><circle cx="165" cy="119" r="3" fill="#FFFFFF"/>`
      : `<circle cx="116" cy="126" r="10.5" fill="${eyeColor}"/><circle cx="112.5" cy="122.5" r="3.2" fill="#FFFFFF"/>
         <circle cx="164" cy="126" r="10.5" fill="${eyeColor}"/><circle cx="160.5" cy="122.5" r="3.2" fill="#FFFFFF"/>`;

  const defaultMouth = pose === 'cheer'
    ? 'M116 146 C124 166 156 166 164 146'
    : pose === 'think'
      ? 'M128 152 Q140 155 150 149'
      : 'M120 148 C128 164 152 164 160 148';

  const tilt = pose === 'cheer' ? -4 : pose === 'think' ? 4 : pose === 'happy' ? -2 : 0;

  return `<svg ${id ? `id="${id}"` : ''} class="gm2-doka-svg" viewBox="0 0 360 248" style="width:${Math.round(size * 1.45)}px;max-width:100%;height:auto" role="img" aria-label="${esc(label)}">
    <defs>
      <linearGradient id="${uid}b" x1="68" y1="68" x2="212" y2="212" gradientUnits="userSpaceOnUse">
        <stop offset="0%" style="stop-color:var(--doka-top)" />
        <stop offset="100%" style="stop-color:var(--doka-bottom)" />
      </linearGradient>
      <radialGradient id="${uid}h" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0%" stop-color="#FFFFFF" style="stop-opacity:var(--doka-hl)" />
        <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
      </radialGradient>
    </defs>
    ${renderBgLayer(bgItem)}
    <g transform="translate(40 -6)">
      <ellipse cx="140" cy="226" rx="64" ry="10" fill="#101828" fill-opacity="0.09" />
      <g transform="rotate(${tilt} 140 142)">
        <path d="M68 134 C68 92 102 62 140 62 C178 62 212 92 212 134 V148 C212 188 180 216 140 216 C100 216 68 188 68 148 Z" fill="url(#${uid}b)" />
        <ellipse cx="110" cy="92" rx="30" ry="16" transform="rotate(-28 110 92)" fill="url(#${uid}h)" />
        <circle cx="94" cy="140" r="10" style="fill:var(--doka-cheek);fill-opacity:var(--doka-cheek-op)" />
        <circle cx="186" cy="140" r="10" style="fill:var(--doka-cheek);fill-opacity:var(--doka-cheek-op)" />
        ${eyes}
        <path class="gm2-doka-mouth" d="${mouthPath || defaultMouth}" fill="none" stroke="var(--doka-smile)" stroke-width="8.5" stroke-linecap="round" />
        ${renderClothesLayer(clothItem)}
        ${renderAccLayer(accItem)}
        ${renderHatLayer(hatItem)}
      </g>
      ${renderPropLayer(propItem)}
    </g>
  </svg>`;
}

/* ───────── 공통 정답/오답 시각 반응 ───────── */
export function celebrateHit(el) {
  if (el) {
    el.classList.add('is-gm2-ok');
    bubbles(el, { count: 9 });
  }
  playFeedbackTone('ok');
  haptic('ok');
}

export function gentleRetry(el) {
  if (el) {
    el.classList.add('is-gm2-retry');
    waterWave(el);
    window.setTimeout(() => el.classList.remove('is-gm2-retry'), 650);
  }
  playFeedbackTone('soft');
  haptic('select');
}

/* ───────── 공통 결과 화면 ───────── */
export function renderResultScreen({
  title,
  score,
  unit,
  best,
  isNewBest,
  type = 'listen',
  hardWords = [],
  unlockedItem = null,
}) {
  const words = hardWords.slice(0, 3);
  const wordsHtml = words.length
    ? words.map((w) => {
      const saved = isHardWordSaved(w);
      return `<div class="gm2-hw-row">
        <span class="gm2-hw-row__word">${esc(w)}</span>
        <button type="button" class="gm2-hw-btn${saved ? ' is-saved' : ''}" data-save-hw="${esc(w)}" aria-pressed="${saved}" data-ripple>
          ${icon(saved ? 'check' : 'plus', { size: 'xs' })}
          <span>${saved ? '담았어요' : '카드에 담기'}</span>
        </button>
      </div>`;
    }).join('')
    : `<div class="gm2-hw-empty">이번 판은 모두 막힘없이 잘 풀었어요</div>`;

  const rewardHtml = unlockedItem
    ? `<a class="gm2-reward-bar" href="#/play/doka" data-ripple>
        ${renderDokaItemThumb(unlockedItem)}
        <span class="gm2-reward-bar__txt">새 도카 아이템 <strong>${esc(unlockedItem.name)}</strong>을 받았어요</span>
        ${icon('caret-right', { size: 'xs' })}
      </a>`
    : '';

  return `<div class="gm2-result">
    <section class="gm2-result__hero v4-wash" data-type="${type}" aria-label="놀이 결과">
      <div class="gm2-result__doka">${renderDokaFull({ pose: isNewBest ? 'cheer' : 'happy', size: 158, label: '축하하는 도카' })}</div>
      <div class="gm2-result__stats">
        <span class="gm2-tag" data-type="${type}">${esc(title)} 완료</span>
        <div class="gm2-result__nums">
          <span class="v4-big-num num" id="gm2-res-score">${score}</span>
          <span class="v4-big-unit">${esc(unit)}</span>
        </div>
        <div class="gm2-result__best-row">
          <span class="gm2-best-pill num">내 최고 기록 ${best}${esc(unit)}</span>
          ${isNewBest ? `<span class="gm2-new-pill">새 최고 기록</span>` : ''}
        </div>
      </div>
    </section>

    <section class="gm2-result__panel" aria-label="어려웠던 말과 다음 행동">
      ${rewardHtml}
      <div class="gm2-hw-box">
        <div class="gm2-hw-box__head">
          <h2 class="gm2-h2">어려웠던 말</h2>
          <a class="btn btn-head-link" href="#/records/hard-words">모음 보기 ${icon('caret-right', { size: 'xs' })}</a>
        </div>
        <div class="gm2-hw-list">${wordsHtml}</div>
      </div>

      <div class="gm2-result__actions">
        <button type="button" class="btn btn-primary" id="gm2-btn-replay" data-ripple>
          ${icon('replay', { size: 'sm' })}
          <span>다시 하기</span>
        </button>
        <a class="btn btn-secondary" href="#/play" data-ripple>
          <span>놀이로 돌아가기</span>
        </a>
      </div>
    </section>
  </div>`;
}

export function bindResultScreen(root, { score, note, onReplay }) {
  const numEl = root.querySelector('#gm2-res-score');
  if (numEl && Number.isFinite(score)) {
    countUp(numEl, score, { duration: 420 });
  }
  playFeedbackTone('fanfare');

  root.querySelectorAll('[data-save-hw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const word = btn.dataset.saveHw;
      const added = toggleSaveHardWord(word, note || '놀이');
      btn.classList.toggle('is-saved', added);
      btn.setAttribute('aria-pressed', String(added));
      btn.innerHTML = `${icon(added ? 'check' : 'plus', { size: 'xs' })}<span>${added ? '담았어요' : '카드에 담기'}</span>`;
      haptic('select');
    });
  });

  root.querySelector('#gm2-btn-replay')?.addEventListener('click', () => {
    haptic('select');
    onReplay?.();
  });
}

/* ───────── 세션 항목 선택 ───────── */
export function pickSessionItems(pool, count, startOffset = 0) {
  const arr = [...pool];
  const out = [];
  const step = Math.max(1, Math.floor(arr.length / Math.max(1, count)));
  const used = new Set();
  for (let i = 0; i < count && out.length < arr.length; i++) {
    let idx = (startOffset + i * step) % arr.length;
    while (used.has(idx)) idx = (idx + 1) % arr.length;
    used.add(idx);
    out.push(arr[idx]);
  }
  return out;
}
