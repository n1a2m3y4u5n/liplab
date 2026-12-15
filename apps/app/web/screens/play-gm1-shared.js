// GM1 공용 도우미 · CSS 로드, 합성 음성 + 소음 생성, 입모양 힌트, 개인 최고 기록, 카드 담기, 2D 도카 아바타, 리더보드 데이터
import { button, doka, icon, toast, esc } from '../components.js';
import { store, newCardId } from './dc3-extra.js';
import { say as ttsSay, stop as ttsStop, preload as ttsPreload, getKnownDuration as ttsKnownDuration } from '../tts-play.js';
import {
  RANK_GAMES,
  generateNickname,
  getRankNickname,
  setRankNickname,
  getRankHideOthers,
  setRankHideOthers,
  getGameRankJoined,
  setGameRankJoined,
  getGameRankRecord,
  saveGameRankResult,
  getGameLeague,
  getGameHallOfFame,
  getMyRankSummary,
} from './play-rank-data.js';

let gm1CssLoaded = false;
export function ensureGm1CSS() {
  if (gm1CssLoaded || document.querySelector('link[href*="play-gm1.css"]')) {
    gm1CssLoaded = true;
    return;
  }
  gm1CssLoaded = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('../play-gm1.css', import.meta.url).href;
  link.dataset.gm1Css = '1';
  document.head.appendChild(link);
}

/* ───────── 1. 한글 낱말 → 실제 독화에 도움이 되는 입모양 단서 생성 ───────── */
const ONSETS = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const VOWELS = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];

export function getLipShapeHint(word) {
  const chars = [...String(word || '').normalize('NFC')].filter((c) => {
    const code = c.codePointAt(0) ?? 0;
    return code >= 0xac00 && code <= 0xd7a3;
  });
  if (!chars.length) return '입술 모양의 변화를 천천히 살펴보세요.';

  const firstCode = chars[0].codePointAt(0) - 0xac00;
  const onset = ONSETS[Math.floor(firstCode / 588)];
  const vowel = VOWELS[Math.floor((firstCode % 588) / 28)];

  let onsetCue = '';
  if ('ㅁㅂㅃㅍ'.includes(onset)) onsetCue = '첫소리에서 두 입술이 닫혔다 열려요';
  else if ('ㅅㅆㅈㅉㅊ'.includes(onset)) onsetCue = '첫소리에서 윗니·아랫니가 살짝 보여요';
  else if ('ㄴㄷㄸㅌㄹ'.includes(onset)) onsetCue = '첫소리에서 혀끝이 윗니 뒤로 닿아요';
  else onsetCue = '첫소리는 입 안쪽에서 시작해요';

  let vowelCue = '';
  if ('ㅗㅛㅜㅠㅘㅝㅟ'.includes(vowel)) vowelCue = '입술을 동그랗게 내밀어요';
  else if ('ㅏㅑㅓㅕ'.includes(vowel)) vowelCue = '입을 시원하게 벌려요';
  else if ('ㅣㅐㅔㅖㅢ'.includes(vowel)) vowelCue = '입꼬리가 양옆으로 펴져요';
  else vowelCue = '입술을 편하게 옆으로 열어요';

  return `${onsetCue} · ${vowelCue}`;
}

/* ───────── 2. 내 최고 기록 (로컬 저장) ───────── */
export function getBest(key, fallback = 0) {
  const raw = localStorage.getItem(`liplab.best.${key}`);
  const n = Number(raw);
  return Number.isFinite(n) && raw !== null ? n : fallback;
}
export function setBest(key, val) {
  const cur = getBest(key, 0);
  if (val > cur) {
    localStorage.setItem(`liplab.best.${key}`, String(val));
    return true;
  }
  return false;
}

/* ───────── 3. 어려웠던 말 → 대화 카드·복습 모음에 담기 ───────── */
const SAVED_CARDS_KEY = 'liplab.gm1.savedCards';
export function getSavedCardSet() {
  try {
    return new Set(JSON.parse(localStorage.getItem(SAVED_CARDS_KEY) || '[]'));
  } catch {
    return new Set();
  }
}
export function saveWordToCards(text, kind = '놀이') {
  const clean = String(text || '').trim();
  if (!clean) return false;
  const set = getSavedCardSet();
  const isNew = !set.has(clean);
  set.add(clean);
  try {
    localStorage.setItem(SAVED_CARDS_KEY, JSON.stringify([...set]));
  } catch { /* ignore */ }
  if (!store.hardWords.some((w) => w.text === clean)) {
    const nextHwId = store.hardWords.reduce((m, w) => Math.max(m, w.id || 0), 0) + 1;
    store.hardWords.unshift({ id: nextHwId, text: clean, kind, note: '놀이에서 담음' });
  }
  if (!store.cards.some((c) => c.text === clean)) {
    store.cards.unshift({ id: newCardId(), text: clean, cat: '놀이 복습', pinned: false });
  }
  return isNew;
}

/* ───────── 4. 합성 음성(tts-play.js say() 전용 · speechSynthesis 직접 호출 금지) & 소음 생성기 ───────── */
export function stopSpeech() {
  try {
    ttsStop();
  } catch { /* ignore */ }
}

export function preloadSpeech(list = []) {
  if (!Array.isArray(list) || !list.length) return;
  try {
    ttsPreload(list);
  } catch { /* ignore */ }
}

/**
 * tts-play.js의 say(text, { speaker, rate })만 사용한다.
 * 반환 Promise는 { duration } (초 단위 실제/알려진 길이)를 돌려줘 3D 입모양 길이를 맞춘다.
 */
export function sayText(text, { speaker = 'ming_f_adult', rate = 1, onStart, onDuration, onEnd } = {}) {
  stopSpeech();
  const clean = String(text || '').trim();
  if (!clean) {
    onEnd?.();
    return Promise.resolve({ duration: 0 });
  }

  const known = ttsKnownDuration(clean);
  if (known > 0) onDuration?.(known / Math.max(0.5, Number(rate) || 1));

  const t0 = performance.now();
  return Promise.resolve(ttsSay(clean, {
    speaker,
    rate,
    onDuration(durSec) {
      if (durSec > 0) onDuration?.(durSec / Math.max(0.5, Number(rate) || 1));
    },
    onStart(durSec) {
      if (durSec > 0) onDuration?.(durSec / Math.max(0.5, Number(rate) || 1));
      onStart?.();
    },
  })).then((out) => {
    const rawDur = (out && typeof out.duration === 'number' && out.duration > 0)
      ? out.duration
      : known || Math.max(0.6, (performance.now() - t0) / 1000);
    const adjDur = rawDur / Math.max(0.5, Number(rate) || 1);
    onDuration?.(adjDur);
    onEnd?.();
    return { duration: adjDur };
  }).catch(() => {
    onEnd?.();
    return { duration: 0 };
  });
}

export function speakKorean(text, opts = {}) {
  return sayText(text, opts);
}

export function createAmbientNoise() {
  let ctx = null;
  let gainNode = null;
  let src = null;
  let running = false;

  const ensure = () => {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.015) * 0.45;
      }
      src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 680;
      filter.Q.value = 0.7;

      gainNode = ctx.createGain();
      gainNode.gain.value = 0;

      src.connect(filter);
      filter.connect(gainNode);
      gainNode.connect(ctx.destination);
      src.start();
      running = true;
      return true;
    } catch {
      return false;
    }
  };

  return {
    setLevel(level) {
      const target = [0, 0.02, 0.045, 0.075][Math.max(0, Math.min(3, level))] || 0;
      if (target === 0 && !ctx) return;
      if (!ensure()) return;
      try {
        if (ctx.state === 'suspended') ctx.resume();
        gainNode.gain.setTargetAtTime(target, ctx.currentTime, 0.12);
      } catch { /* ignore */ }
    },
    stop() {
      if (!ctx) return;
      try {
        if (gainNode) gainNode.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        if (running && src) src.stop();
        ctx.close();
      } catch { /* ignore */ }
      ctx = null;
      gainNode = null;
      src = null;
      running = false;
    },
  };
}

/* ───────── 5. 공통 결과 화면 부품 ───────── */
export function renderGameResult({
  type = 'listen',
  tag = '놀이 결과',
  title = '한 판 마쳤어요',
  scoreNum = 0,
  scoreUnit = '문제',
  bestNum = 0,
  bestUnit = scoreUnit,
  isNewBest = false,
  extraStatLabel = '',
  extraStatValue = '',
  hardHeading = '',
  hardWords = [],
  hardKind = '놀이',
  retryId = 'gm1-btn-retry',
  retryLabel = '다시 하기',
  secondaryHtml = '',
  backHref = '#/play',
  backLabel = '놀이로 돌아가기',
  pose = 'cheer',
}) {
  const savedSet = getSavedCardSet();
  const top3 = hardWords.slice(0, 3);
  const resolvedHardTitle = hardHeading || (top3.length ? `어려웠던 말 ${top3.length}개` : '어려웠던 말');
  const hardRows = top3.length
    ? top3.map((w, i) => {
      const saved = savedSet.has(w);
      return `<div class="gm1-hard-row">
        <span class="gm1-hard-row__txt">${esc(w)}</span>
        <button type="button" class="gm1-hard-btn${saved ? ' is-saved' : ''}" data-save-card="${esc(w)}" data-save-kind="${esc(hardKind)}" id="gm1-save-${i}">
          ${icon(saved ? 'check' : 'cards', { size: 'xs' })}
          <span>${saved ? '담았어요' : '카드에 담기'}</span>
        </button>
      </div>`;
    }).join('')
    : `<div class="gm1-hard-row"><span class="gm1-hard-row__txt">이번 판은 막힘없이 풀었어요</span></div>`;

  return `<div class="gm1-shell" data-gm1-result>
    <section class="gm1-hero-box" data-type="${esc(type)}" data-stagger aria-label="이번 기록">
      <span class="gm1-meta-line" data-tone="${esc(type)}">${esc(tag)}</span>
      ${doka({ pose, size: 112, label: '응원하는 도카' })}
      <h1 class="gm1-title">${esc(title)}</h1>
      <div class="gm1-result-score">
        <span class="gm1-result-num num">${esc(scoreNum)}</span>
        <span class="gm1-result-unit">${esc(scoreUnit)}</span>
      </div>
      ${isNewBest ? `<span class="gm1-new-badge">${icon('check-circle', { size: 'xs', fill: true })}<span>새 최고 기록!</span></span>` : ''}
      <div class="gm1-stat-pair">
        <div class="gm1-stat-box">
          <span class="gm1-stat-box__k">내 최고 기록</span>
          <span class="gm1-stat-box__v num">${esc(bestNum)}${esc(bestUnit)}</span>
        </div>
        <div class="gm1-stat-box">
          <span class="gm1-stat-box__k">${esc(extraStatLabel || '이번 기록')}</span>
          <span class="gm1-stat-box__v num">${esc(extraStatValue || `${scoreNum}${scoreUnit}`)}</span>
        </div>
      </div>
    </section>

    <section class="gm1-card" data-stagger aria-label="어려웠던 말과 다음 행동">
      <div style="display:flex;flex-direction:column;gap:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <h2 class="t-section">${esc(resolvedHardTitle)}</h2>
          <span class="t-meta" style="font-size:15px">카드로 복습</span>
        </div>
        <div class="gm1-hard-list">${hardRows}</div>
      </div>

      <div class="gm1-actions">
        ${button({ label: retryLabel, variant: 'primary', icon: 'replay', id: retryId, block: true })}
        ${secondaryHtml
          ? `<div class="gm1-actions-sub">${secondaryHtml}${button({ label: backLabel, variant: 'secondary', href: backHref, block: true })}</div>`
          : button({ label: backLabel, variant: 'secondary', href: backHref, block: true })}
      </div>
    </section>
  </div>`;
}

export function bindSaveCardButtons(root) {
  root.querySelectorAll('[data-save-card]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const text = btn.dataset.saveCard;
      const kind = btn.dataset.saveKind || '놀이';
      saveWordToCards(text, kind);
      btn.classList.add('is-saved');
      btn.innerHTML = `${icon('check', { size: 'xs' })}<span>담았어요</span>`;
      toast(`'${text}' 카드를 담았어요`, { icon: 'check-circle' });
    });
  });
}

/* ───────── 6. 기본 2D 도카 미니 얼굴 아바타 (리더보드용 · 색만 닉네임별로 다르게) ───────── */
const DOKA_PALETTES = [
  ['#155DFC', '#193CB8'],
  ['#0F766E', '#115E59'],
  ['#3B7A0B', '#2F6308'],
  ['#C93B0B', '#9A3412'],
  ['#2563EB', '#1D4ED8'],
  ['#0E7490', '#155E75'],
  ['#0284C7', '#0369A1'],
  ['#B45309', '#92400E'],
];

export function paletteFromNick(nick, fallback = 0) {
  const s = String(nick || '');
  if (!s) return Math.abs(fallback) % DOKA_PALETTES.length;
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % DOKA_PALETTES.length;
}

export function dokaMiniAvatar(nickOrUnused = '', { size = 38, paletteIdx } = {}) {
  const idx = Number.isFinite(paletteIdx) ? Math.abs(paletteIdx) % DOKA_PALETTES.length : paletteFromNick(nickOrUnused);
  const [fill, shade] = DOKA_PALETTES[idx];
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">
    <rect x="12" y="14" width="40" height="40" rx="19" fill="${fill}"/>
    <path d="M18 49 A 19 19 0 0 0 51 25 A 20 20 0 0 1 18 49 Z" fill="${shade}" opacity="0.32"/>
    <ellipse cx="24" cy="24" rx="7" ry="4" transform="rotate(-24 24 24)" fill="#FFFFFF" opacity="0.22"/>
    <circle cx="25" cy="33" r="2.9" fill="#101828"/>
    <circle cx="39" cy="33" r="2.9" fill="#101828"/>
    <path d="M26 40 Q 32 45 38 40" fill="none" stroke="#FFFFFF" stroke-width="2.7" stroke-linecap="round"/>
  </svg>`;
}

/* ───────── 7. 랭킹전 상태 & 30명 리그 리더보드 연동 (play-rank-data.js 위임) ───────── */
export {
  generateNickname,
  getRankNickname,
  setRankNickname,
  getRankHideOthers,
  setRankHideOthers,
};

export function getRankJoined() {
  return getGameRankJoined('lipread');
}
export function setRankJoined(on) {
  setGameRankJoined('lipread', on);
}
export function getRankLastScore() {
  const rec = getGameRankRecord('lipread');
  return rec.lastScore ?? 16;
}
export function setRankLastScore(n, meta = {}) {
  saveGameRankResult('lipread', n, 60, meta);
}
export function getRankBestScore() {
  const rec = getGameRankRecord('lipread');
  return rec.bestScore ?? 16;
}
export function getRankHardWords() {
  try {
    const arr = JSON.parse(localStorage.getItem('liplab.rank.hard') || '[]');
    if (Array.isArray(arr) && arr.length) return arr.slice(0, 3);
  } catch { /* ignore */ }
  return ['고지서', '수수료', '처방전'];
}
export function setRankHardWords(words) {
  try {
    localStorage.setItem('liplab.rank.hard', JSON.stringify(words.slice(0, 3)));
  } catch { /* ignore */ }
}

export function getThisWeekLeague(gameId = 'lipread') {
  return getGameLeague(gameId, 'this');
}

export function getLastWeekLeague(gameId = 'lipread') {
  return getGameLeague(gameId, 'last');
}

export const HALL_OF_FAME = getGameHallOfFame('lipread');

/** 랭킹전 결과 화면 공용: 리그 안 내 앞뒤 순위만 (강등·하위 강조 금지, 순위 숨기기 존중) */
export function renderRankNeighborsBlock(gameId) {
  const summary = getMyRankSummary(gameId);
  const cfg = RANK_GAMES[gameId] || RANK_GAMES.lipread;

  if (summary.hideOthers) {
    return {
      zoneText: '비공개',
      html: `<div class="gm1-optin-banner">
        <span style="font-size:15px;font-weight:700;color:var(--c-ink)">순위 숨기기가 켜져 있어 내 기록만 표시해요.</span>
      </div>`,
    };
  }
  if (!summary.participated) {
    return {
      zoneText: '참여 전',
      html: `<div class="gm1-optin-banner">
        <span style="font-size:15px;font-weight:700;color:var(--c-ink)">참여가 꺼져 있어 내 기록만 저장됐어요.</span>
        <a class="gm1-hard-btn" href="${esc(cfg.boardHref)}">리더보드에서 참여 켜기</a>
      </div>`,
    };
  }
  if (summary.inKeepZone) {
    return {
      zoneText: '그대로 자리',
      html: `<div class="gm1-optin-banner" style="flex-direction:column;align-items:flex-start;gap:6px">
        <strong style="font-size:16px;color:var(--c-ink)">강등 없이 이번 주 계속 도전할 수 있어요</strong>
        <span style="font-size:15px;color:var(--c-ink-2)">한 판 더 풀면 이번 주 최고 기록이 바로 올라가요.</span>
      </div>`,
    };
  }

  const zoneText = summary.rank <= 5 ? `올라가는 자리 · ${summary.rank}위` : `${summary.rank}위 / 30명`;
  const rows = summary.neighbors.map((p) => `
    <div class="gm1-lb-row${p.isMe ? ' is-me' : p.zone === 'up' ? ' is-up' : ''}">
      <span class="gm1-lb-row__rank num">${p.rank}</span>
      <span class="gm1-lb-row__avatar">${dokaMiniAvatar(p.nick, { size: 36, paletteIdx: p.pal })}</span>
      <span class="gm1-lb-row__nick">${esc(p.nick)}${p.isMe ? ' (나)' : ''}</span>
      <span class="gm1-lb-row__score num">${esc(cfg.formatScore(p.score, p.timeSec))}</span>
    </div>
  `).join('');
  return {
    zoneText,
    html: `<div class="gm1-hard-list" aria-label="내 리그 앞뒤 순위">${rows}</div>`,
  };
}
