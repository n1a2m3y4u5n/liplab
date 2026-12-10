// GM2 공용 엔진 — 음성·효과음 합성, buildMouthTrack 입모양·음절 동기화, 기본 2D 도카, 내 최고 기록, 어려웠던 말 카드 담기, 결과 화면
import { icon, esc, toast } from '../components.js';
import { bubbles, waterWave, haptic, reducedMotion, countUp } from '../motion.js';
import { prefs } from './dc1-extra.js';
import { store } from './dc3-extra.js';
import { buildMouthTrack } from './practice-3d.js';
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

/* ───────── 기본 2D 도카 렌더러 (스무고개 · 결과 화면 공용) ───────── */
let dokaSvgSeq = 0;
export function renderDokaFull({
  pose = 'base',
  size = 200,
  mouthPath = '',
  id = '',
  label = '2D 도카',
} = {}) {
  const uid = `gd2_${++dokaSvgSeq}`;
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
    <g aria-hidden="true">
      <rect x="0" y="0" width="360" height="248" rx="24" fill="rgba(255,255,255,0.68)" />
      <circle cx="58" cy="54" r="22" fill="#155DFC" fill-opacity="0.08" />
      <circle cx="308" cy="68" r="18" fill="#155DFC" fill-opacity="0.07" />
    </g>
    <g transform="translate(40 -6)">
      <ellipse cx="140" cy="226" rx="64" ry="10" fill="#101828" fill-opacity="0.09" />
      <g transform="rotate(${tilt} 140 142)">
        <path d="M68 134 C68 92 102 62 140 62 C178 62 212 92 212 134 V148 C212 188 180 216 140 216 C100 216 68 188 68 148 Z" fill="url(#${uid}b)" />
        <ellipse cx="110" cy="92" rx="30" ry="16" transform="rotate(-28 110 92)" fill="url(#${uid}h)" />
        <circle cx="94" cy="140" r="10" style="fill:var(--doka-cheek);fill-opacity:var(--doka-cheek-op)" />
        <circle cx="186" cy="140" r="10" style="fill:var(--doka-cheek);fill-opacity:var(--doka-cheek-op)" />
        ${eyes}
        <path class="gm2-doka-mouth" d="${mouthPath || defaultMouth}" fill="none" stroke="var(--doka-smile)" stroke-width="8.5" stroke-linecap="round" />
      </g>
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
