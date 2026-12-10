// GM1 공용 도우미 · CSS 로드, 합성 음성 + 소음 생성, 입모양 힌트, 개인 최고 기록, 카드 담기, 2D 도카 아바타, 리더보드 데이터
import { button, doka, icon, toast, esc } from '../components.js';
import { store, newCardId } from './dc3-extra.js';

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

/* ───────── 4. 합성 음성(tts-play.js 연동 · 미존재 시 speechSynthesis 얇은 대체) & 소음 생성기 ───────── */
let speechSafetyTimer = 0;
let ttsModPromise = null;

async function getTtsMod() {
  if (typeof window === 'undefined') return null;
  if (typeof window.liplabSay === 'function') {
    return {
      say: window.liplabSay,
      stop: typeof window.liplabStop === 'function' ? window.liplabStop : () => {},
      preload: typeof window.liplabPreload === 'function' ? window.liplabPreload : () => {},
    };
  }
  const hasScript = !!document.querySelector('script[src*="tts-play"]');
  if (!hasScript) return null;
  if (!ttsModPromise) {
    ttsModPromise = import(new URL('../tts-play.js', import.meta.url).href).catch(() => null);
  }
  return ttsModPromise;
}

export function stopSpeech() {
  clearTimeout(speechSafetyTimer);
  speechSafetyTimer = 0;
  try {
    if (typeof window !== 'undefined' && typeof window.liplabStop === 'function') {
      window.liplabStop();
    }
    if (ttsModPromise) {
      ttsModPromise.then((m) => m?.stop?.()).catch(() => {});
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch { /* ignore */ }
}

export function preloadSpeech(list = []) {
  if (!Array.isArray(list) || !list.length) return;
  getTtsMod().then((m) => m?.preload?.(list)).catch(() => {});
}

/**
 * tts-play.js의 say(text, { speaker, rate })를 우선 호출하고,
 * 모듈이 아직 없을 때만 브라우저 speechSynthesis로 얇게 대체한다.
 * 반환 Promise는 { duration } (초 단위 실제/추정 길이)를 돌려줘 3D 입모양 길이를 맞출 수 있게 한다.
 */
export function sayText(text, { speaker = 'ming_f_adult', rate = 1, onStart, onDuration, onEnd } = {}) {
  stopSpeech();
  const clean = String(text || '').trim();
  if (!clean) {
    onEnd?.();
    return Promise.resolve({ duration: 0 });
  }

  return getTtsMod().then((mod) => {
    if (mod && typeof mod.say === 'function') {
      onStart?.();
      const t0 = performance.now();
      const res = mod.say(clean, { speaker, rate });
      if (res && typeof res === 'object' && typeof res.duration === 'number' && res.duration > 0) {
        onDuration?.(res.duration);
      }
      return Promise.resolve(res).then((out) => {
        const dur = (typeof out === 'number' && out > 0)
          ? out
          : (out && typeof out.duration === 'number' && out.duration > 0)
            ? out.duration
            : Math.max(0.6, (performance.now() - t0) / 1000);
        onDuration?.(dur);
        onEnd?.();
        return { duration: dur };
      }).catch(() => {
        onEnd?.();
        return { duration: 0 };
      });
    }

    // tts-play.js 미존재 시 브라우저 speechSynthesis 얇은 대체
    const estSec = Math.max(1.1, (clean.length * 0.145) / Math.max(0.6, rate) + 0.35);
    onDuration?.(estSec);
    return new Promise((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(speechSafetyTimer);
        onEnd?.();
        resolve({ duration: estSec });
      };
      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
          const u = new SpeechSynthesisUtterance(clean);
          u.lang = 'ko-KR';
          u.rate = Math.max(0.6, Math.min(1.4, rate));
          const voices = window.speechSynthesis.getVoices?.() || [];
          const ko = voices.find((v) => /ko/i.test(v.lang));
          if (ko) u.voice = ko;
          u.onstart = () => onStart?.();
          u.onend = finish;
          u.onerror = finish;
          onStart?.();
          window.speechSynthesis.speak(u);
          speechSafetyTimer = window.setTimeout(finish, Math.round(estSec * 1000) + 1400);
          return;
        }
      } catch { /* fallback below */ }
      onStart?.();
      speechSafetyTimer = window.setTimeout(finish, Math.round(estSec * 1000));
    });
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

/* ───────── 6. 2D 도카 꾸미기 미니 아바타 (리더보드용) ───────── */
const DOKA_PALETTES = [
  ['#155DFC', '#193CB8'],
  ['#0F766E', '#115E59'],
  ['#3B7A0B', '#2F6308'],
  ['#C93B0B', '#9A3412'],
  ['#2563EB', '#1D4ED8'],
  ['#0E7490', '#155E75'],
];

export function dokaMiniAvatar(acc = 'none', { size = 38, paletteIdx = 0 } = {}) {
  const [fill, shade] = DOKA_PALETTES[Math.abs(paletteIdx) % DOKA_PALETTES.length];
  let accSvg = '';
  if (acc === 'cap') {
    accSvg = `<path d="M18 22 C 21 10 43 10 46 22 Z" fill="#0F766E"/><rect x="15" y="20" width="34" height="5" rx="2.5" fill="#0F766E"/>`;
  } else if (acc === 'glasses') {
    accSvg = `<circle cx="25" cy="34" r="6" fill="none" stroke="#101828" stroke-width="2.4"/><circle cx="39" cy="34" r="6" fill="none" stroke="#101828" stroke-width="2.4"/><line x1="31" y1="34" x2="33" y2="34" stroke="#101828" stroke-width="2.4"/>`;
  } else if (acc === 'scarf') {
    accSvg = `<rect x="16" y="48" width="32" height="8" rx="4" fill="#C93B0B"/><rect x="38" y="51" width="8" height="11" rx="3" fill="#C93B0B"/>`;
  } else if (acc === 'crown') {
    accSvg = `<path d="M22 20 L25 11 L32 16 L39 11 L42 20 Z" fill="#F59E0B" stroke="#D97706" stroke-width="1.5" stroke-linejoin="round"/>`;
  } else if (acc === 'leaf') {
    accSvg = `<path d="M32 20 Q 32 10 42 9 Q 41 18 32 20 Z" fill="#3B7A0B"/>`;
  } else if (acc === 'beret') {
    accSvg = `<ellipse cx="32" cy="18" rx="15" ry="6" fill="#1D4ED8"/><circle cx="32" cy="12" r="2.2" fill="#1D4ED8"/>`;
  }

  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">
    <rect x="12" y="18" width="40" height="39" rx="19" fill="${fill}"/>
    <path d="M18 52 A 19 19 0 0 0 51 29 A 20 20 0 0 1 18 52 Z" fill="${shade}" opacity="0.32"/>
    <circle cx="25" cy="34" r="2.8" fill="#101828"/>
    <circle cx="39" cy="34" r="2.8" fill="#101828"/>
    <path d="M26 41 Q 32 46 38 41" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round"/>
    ${accSvg}
  </svg>`;
}

/* ───────── 7. 독화 랭킹전 상태 & 30명 리그 리더보드 데이터 ───────── */
const NICK_ADJ = ['은빛', '맑은', '잔잔한', '푸른', '따뜻한', '고요한', '산뜻한', '포근한', '시원한', '단단한'];
const NICK_NOUN = ['물결', '바람', '아침', '파도', '산책', '구름', '햇살', '별빛', '소나무', '기포'];

export function generateNickname() {
  const a = NICK_ADJ[Math.floor(Math.random() * NICK_ADJ.length)];
  const b = NICK_NOUN[Math.floor(Math.random() * NICK_NOUN.length)];
  const n = 10 + Math.floor(Math.random() * 89);
  return `${a} ${b} ${n}`;
}

export function getRankNickname() {
  let nick = localStorage.getItem('liplab.rank.nick');
  if (!nick || !nick.trim()) {
    nick = '은빛 물결 37';
    localStorage.setItem('liplab.rank.nick', nick);
  }
  return nick;
}
export function setRankNickname(nick) {
  const clean = String(nick || '').trim().slice(0, 14);
  if (clean) localStorage.setItem('liplab.rank.nick', clean);
  return getRankNickname();
}
export function getRankJoined() {
  return localStorage.getItem('liplab.rank.join') === '1';
}
export function setRankJoined(on) {
  localStorage.setItem('liplab.rank.join', on ? '1' : '0');
}
export function getRankHideOthers() {
  return localStorage.getItem('liplab.rank.hideOthers') === '1';
}
export function setRankHideOthers(on) {
  localStorage.setItem('liplab.rank.hideOthers', on ? '1' : '0');
}
export function getRankLastScore() {
  const raw = localStorage.getItem('liplab.rank.last');
  const n = Number(raw);
  return raw !== null && Number.isFinite(n) ? n : 15;
}
export function setRankLastScore(n) {
  localStorage.setItem('liplab.rank.last', String(n));
  setBest('rank', n);
}
export function getRankBestScore() {
  return Math.max(getBest('rank', 16), getRankLastScore());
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

const ACC_LIST = ['cap', 'glasses', 'scarf', 'crown', 'leaf', 'beret', 'none'];

const SEEDED_PLAYERS = [
  { nick: '맑은 파도 12', score: 29, acc: 'crown', pal: 0 },
  { nick: '봄날 산책 44', score: 27, acc: 'cap', pal: 1 },
  { nick: '푸른 기포 08', score: 26, acc: 'beret', pal: 2 },
  { nick: '따뜻한 햇살 52', score: 25, acc: 'glasses', pal: 3 },
  { nick: '고요한 아침 19', score: 24, acc: 'leaf', pal: 4 },
  { nick: '시원한 바람 63', score: 22, acc: 'scarf', pal: 5 },
  { nick: '포근한 구름 31', score: 21, acc: 'cap', pal: 0 },
  { nick: '단단한 소나무 05', score: 20, acc: 'glasses', pal: 2 },
  { nick: '산뜻한 물결 77', score: 19, acc: 'none', pal: 1 },
  { nick: '은빛 별빛 28', score: 19, acc: 'leaf', pal: 4 },
  { nick: '잔잔한 호수 41', score: 18, acc: 'beret', pal: 5 },
  { nick: '맑은 풀잎 16', score: 17, acc: 'cap', pal: 2 },
  { nick: '따뜻한 차 84', score: 17, acc: 'scarf', pal: 3 },
  { nick: '푸른 하늘 23', score: 16, acc: 'glasses', pal: 0 },
  { nick: '고요한 등대 59', score: 15, acc: 'none', pal: 1 },
  { nick: '시원한 이슬 07', score: 14, acc: 'leaf', pal: 4 },
  { nick: '포근한 달빛 92', score: 14, acc: 'cap', pal: 5 },
  { nick: '산뜻한 미소 35', score: 13, acc: 'beret', pal: 0 },
  { nick: '잔잔한 들판 68', score: 13, acc: 'glasses', pal: 2 },
  { nick: '맑은 시냇물 11', score: 12, acc: 'scarf', pal: 3 },
  { nick: '은빛 새벽 46', score: 12, acc: 'none', pal: 1 },
  { nick: '따뜻한 저녁 73', score: 11, acc: 'leaf', pal: 4 },
  { nick: '푸른 언덕 20', score: 11, acc: 'cap', pal: 5 },
  { nick: '고요한 숲길 54', score: 10, acc: 'glasses', pal: 0 },
  { nick: '시원한 강물 89', score: 10, acc: 'beret', pal: 2 },
  { nick: '포근한 창가 15', score: 9, acc: 'none', pal: 1 },
  { nick: '산뜻한 꽃잎 62', score: 9, acc: 'leaf', pal: 3 },
  { nick: '잔잔한 빗소리 38', score: 8, acc: 'scarf', pal: 4 },
  { nick: '맑은 오솔길 71', score: 8, acc: 'cap', pal: 5 },
  { nick: '단단한 조약돌 26', score: 7, acc: 'none', pal: 0 },
];

export function getThisWeekLeague() {
  const joined = getRankJoined();
  const myNick = getRankNickname();
  const myAcc = localStorage.getItem('liplab.doka.acc') || 'cap';
  const myScore = getRankBestScore();

  const list = joined
    ? SEEDED_PLAYERS.slice(0, 29).map((p) => ({ ...p, isMe: false }))
    : SEEDED_PLAYERS.map((p) => ({ ...p, isMe: false }));

  if (joined) {
    list.push({ nick: myNick, score: myScore, acc: myAcc, pal: 0, isMe: true });
  }
  list.sort((a, b) => (b.score - a.score) || (a.isMe ? -1 : b.isMe ? 1 : 0));
  return list.map((item, idx) => ({
    ...item,
    rank: idx + 1,
    zone: idx < 5 ? 'up' : idx >= list.length - 5 ? 'keep' : 'mid',
  }));
}

export function getLastWeekLeague() {
  const myNick = getRankNickname();
  const myAcc = localStorage.getItem('liplab.doka.acc') || 'cap';
  const joined = getRankJoined();
  const base = SEEDED_PLAYERS.slice(0, joined ? 29 : 30).map((p, i) => ({
    nick: p.nick,
    score: Math.max(6, p.score + ((i % 3) - 1)),
    acc: ACC_LIST[(i + 2) % ACC_LIST.length],
    pal: (p.pal + 1) % DOKA_PALETTES.length,
    isMe: false,
  }));
  if (joined) {
    base.push({ nick: myNick, score: 14, acc: myAcc, pal: 0, isMe: true });
  }
  base.sort((a, b) => (b.score - a.score) || (a.isMe ? -1 : b.isMe ? 1 : 0));
  return base.map((item, idx) => ({
    ...item,
    rank: idx + 1,
    zone: idx < 5 ? 'up' : idx >= base.length - 5 ? 'keep' : 'mid',
  }));
}

export const HALL_OF_FAME = [
  { season: '12월 첫째 주', league: '별빛 리그 1위', nick: '맑은 파도 12', score: 34, acc: 'crown', pal: 0 },
  { season: '11월 넷째 주', league: '별빛 리그 1위', nick: '고요한 아침 19', score: 32, acc: 'beret', pal: 4 },
  { season: '11월 셋째 주', league: '별빛 리그 1위', nick: '따뜻한 햇살 52', score: 31, acc: 'glasses', pal: 3 },
  { season: '11월 둘째 주', league: '금 리그 1위', nick: '봄날 산책 44', score: 30, acc: 'cap', pal: 1 },
  { season: '11월 첫째 주', league: '금 리그 1위', nick: '푸른 기포 08', score: 29, acc: 'leaf', pal: 2 },
  { season: '10월 넷째 주', league: '은 리그 1위', nick: '시원한 바람 63', score: 28, acc: 'scarf', pal: 5 },
];
