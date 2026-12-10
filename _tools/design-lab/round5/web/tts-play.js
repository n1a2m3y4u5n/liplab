// 공용 음성 재생 모듈 (Ming-3.0 사전 생성 음원 /dev-tts/<sha1_16>.(m4a|ogg) + speechSynthesis 대체)
// - 사파리를 고려해 m4a(AAC)를 먼저 시도하고, 미지원 시 ogg(Opus)로, 파일이 없을 때만 speechSynthesis로 대체한다.
// - 속도 조절은 playbackRate + preservesPitch=true 로 음높이를 유지한다.
// - 자동 재생이 막히면 '소리 켜기' 안내를 한 번만 띄워 사용자 탭으로 풀어 준다.
// - window.liplabSay 로도 노출한다.

const TTS_BASE = '/dev-tts';

/** 순수 JS UTF-8 SHA-1 (HTTP/Tailscale 등 crypto.subtle 미지원 환경에서도 동기 동작) */
function sha1Hex(str) {
  const utf8 = unescape(encodeURIComponent(String(str)));
  const n = utf8.length;
  const words = [];
  for (let i = 0; i < n; i += 1) {
    words[i >> 2] |= (utf8.charCodeAt(i) & 0xff) << (24 - (i % 4) * 8);
  }
  words[n >> 2] |= 0x80 << (24 - (n % 4) * 8);
  const totalLen = (((n + 8) >> 6) + 1) * 16;
  words[totalLen - 1] = n * 8;

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Int32Array(80);

  for (let i = 0; i < totalLen; i += 16) {
    for (let j = 0; j < 16; j += 1) w[j] = words[i + j] | 0;
    for (let j = 16; j < 80; j += 1) {
      const t = w[j - 3] ^ w[j - 8] ^ w[j - 14] ^ w[j - 16];
      w[j] = (t << 1) | (t >>> 31);
    }
    let a = h0; let b = h1; let c = h2; let d = h3; let e = h4;
    for (let j = 0; j < 80; j += 1) {
      let f; let k;
      if (j < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (j < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (j < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const temp = (((a << 5) | (a >>> 27)) + f + e + k + w[j]) | 0;
      e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = temp;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
  }

  const hex = (v) => (v >>> 0).toString(16).padStart(8, '0');
  return hex(h0) + hex(h1) + hex(h2) + hex(h3) + hex(h4);
}

export function cleanText(text) {
  return String(text || '').trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
}

export function keyOf(text) {
  const clean = cleanText(text);
  return clean ? sha1Hex(clean).slice(0, 16) : '';
}

// 사전 생성된 음원 키 → 길이(초) 맵 (생성 완료 후 자동 갱신, 음원 파일은 /dev-tts 에서만 제공)
// __KNOWN_KEYS_START__
const KNOWN_KEYS = {};
// __KNOWN_KEYS_END__

const audioCache = new Map(); // key -> HTMLAudioElement
const missingKeys = new Set();
let activeAudio = null;
let activeCancel = null;
let unlockShown = false;
let unlockBannerEl = null;
let pendingRetry = null;

function isSilentPref() {
  try {
    const raw = localStorage.getItem('liplab.r5.prefs.v1');
    if (!raw) return false;
    const p = JSON.parse(raw);
    return !!p?.silent;
  } catch {
    return false;
  }
}

function preferredExt() {
  try {
    const a = document.createElement('audio');
    // 사파리 포함 대부분 브라우저에서 m4a(AAC) 우선
    if (a.canPlayType('audio/mp4; codecs="mp4a.40.2"') || a.canPlayType('audio/mp4')) return 'm4a';
    if (a.canPlayType('audio/ogg; codecs="opus"') || a.canPlayType('audio/ogg')) return 'ogg';
  } catch { /* ignore */ }
  return 'm4a';
}

function urlFor(key, ext = preferredExt()) {
  return `${TTS_BASE}/${key}.${ext}`;
}

function getOrCreateAudio(key, ext = preferredExt()) {
  const cacheKey = `${key}.${ext}`;
  let el = audioCache.get(cacheKey);
  if (!el) {
    el = document.createElement('audio');
    el.preload = 'auto';
    el.playsInline = true;
    el.hidden = true;
    el.dataset.liplabTts = key;
    el.src = urlFor(key, ext);
    if (document.body) document.body.appendChild(el);
    audioCache.set(cacheKey, el);
  }
  return el;
}

function setRatePreservePitch(audio, rate) {
  const r = Math.max(0.5, Math.min(2.0, Number(rate) || 1));
  try {
    if ('preservesPitch' in audio) audio.preservesPitch = true;
    if ('mozPreservesPitch' in audio) audio.mozPreservesPitch = true;
    if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true;
  } catch { /* ignore */ }
  audio.playbackRate = r;
  return r;
}

function removeUnlockBanner() {
  if (unlockBannerEl) {
    unlockBannerEl.remove();
    unlockBannerEl = null;
  }
}

function showUnlockPrompt(retryFn) {
  pendingRetry = retryFn;
  if (unlockShown || typeof document === 'undefined' || !document.body) return;
  unlockShown = true;

  if (!document.getElementById('liplab-tts-unlock-style')) {
    const st = document.createElement('style');
    st.id = 'liplab-tts-unlock-style';
    st.textContent = `
      .liplab-tts-unlock{
        position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;
        display:inline-flex;align-items:center;gap:10px;padding:12px 20px;border-radius:999px;
        border:1px solid rgba(16,24,40,.12);background:#101828;color:#fff;
        font:700 15px/1.2 -apple-system,BlinkMacSystemFont,"Pretendard","Malgun Gothic",sans-serif;
        box-shadow:0 16px 40px -12px rgba(16,24,40,.35);cursor:pointer;
      }
      .liplab-tts-unlock:hover{background:#1D2939;}
      .liplab-tts-unlock__dot{width:8px;height:8px;border-radius:999px;background:#60A5FA;}
    `;
    document.head.appendChild(st);
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'liplab-tts-unlock';
  btn.setAttribute('aria-label', '소리 켜기');
  btn.innerHTML = '<span class="liplab-tts-unlock__dot" aria-hidden="true"></span><span>소리 켜기</span>';
  btn.addEventListener('click', () => {
    removeUnlockBanner();
    const fn = pendingRetry;
    pendingRetry = null;
    fn?.();
  });
  document.body.appendChild(btn);
  unlockBannerEl = btn;
}

function pickBestKoreanVoice() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices?.() || [];
  const ko = voices.filter((v) => /^ko/i.test(v.lang || ''));
  if (!ko.length) return null;
  // 자연스러운 한국어 음성 우선 선택
  const score = (v) => {
    const n = `${v.name || ''} ${v.voiceURI || ''}`.toLowerCase();
    let s = 0;
    if (/natural|online|neural|google|siri|premium|enhanced/.test(n)) s += 10;
    if (/sunhi|injoon|seo-?hyeon|yuna|sora/.test(n)) s += 5;
    if (v.localService === false) s += 2;
    return s;
  };
  return [...ko].sort((a, b) => score(b) - score(a))[0];
}

function speakSynth(text, { rate = 1, onStart, onEnd } = {}) {
  return new Promise((resolve) => {
    const estDur = Math.max(0.6, (text.length * 0.16) / (Number(rate) || 1));
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      onEnd?.();
      resolve({ duration: estDur, played: false, source: 'silent', key: keyOf(text) });
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR';
      u.rate = Math.max(0.5, Math.min(1.6, Number(rate) || 1));
      const v = pickBestKoreanVoice();
      if (v) u.voice = v;
      let done = false;
      const t0 = performance.now();
      const finish = (played) => {
        if (done) return;
        done = true;
        if (activeCancel === cancel) activeCancel = null;
        const dur = played ? Math.max(0.3, (performance.now() - t0) / 1000) : estDur;
        onEnd?.();
        resolve({ duration: dur, played, source: 'synth', key: keyOf(text) });
      };
      const cancel = () => {
        try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
        finish(false);
      };
      activeCancel = cancel;
      u.onstart = () => onStart?.(estDur);
      u.onend = () => finish(true);
      u.onerror = () => finish(false);
      window.speechSynthesis.speak(u);
    } catch {
      onEnd?.();
      resolve({ duration: estDur, played: false, source: 'silent', key: keyOf(text) });
    }
  });
}

export function has(text) {
  const key = keyOf(text);
  if (!key || missingKeys.has(key)) return false;
  return Object.prototype.hasOwnProperty.call(KNOWN_KEYS, key);
}

export function getKnownDuration(text) {
  const key = keyOf(text);
  return key && KNOWN_KEYS[key] ? Number(KNOWN_KEYS[key]) : 0;
}

/** 3D 입모양(buildMouthTrack) 길이를 실제 음원 길이에 맞추기 위한 배속 계산 */
export function syncSpeed(trackDuration, audioDuration, rate = 1) {
  const td = Number(trackDuration) || 0;
  const ad = Number(audioDuration) || 0;
  const r = Number(rate) || 1;
  if (td <= 0 || ad <= 0) return r;
  return Math.max(0.35, Math.min(2.5, (td / ad) * r));
}

export function stop() {
  if (activeCancel) {
    const fn = activeCancel;
    activeCancel = null;
    fn();
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch { /* ignore */ }
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
}

export function preload(list = []) {
  if (typeof document === 'undefined' || location.protocol === 'file:') return;
  const ext = preferredExt();
  for (const item of list) {
    const text = typeof item === 'string' ? item : item?.text;
    const key = keyOf(text);
    if (!key || !has(text)) continue;
    const audio = getOrCreateAudio(key, ext);
    if (audio.readyState === 0) {
      try { audio.load(); } catch { /* ignore */ }
    }
  }
}

export function say(text, opts = {}) {
  const clean = cleanText(text);
  const { rate = 1, force = false, onDuration, onStart, onEnd } = opts || {};
  stop();
  if (!clean) {
    return Promise.resolve({ duration: 0, played: false, source: 'silent', key: '' });
  }
  if (!force && isSilentPref()) {
    const known = getKnownDuration(clean) || Math.max(0.6, clean.length * 0.16);
    onDuration?.(known);
    return Promise.resolve({ duration: known, played: false, source: 'silent', key: keyOf(clean) });
  }

  const key = keyOf(clean);
  const canUseFile = typeof document !== 'undefined' && location.protocol !== 'file:' && has(clean);

  if (!canUseFile) {
    return speakSynth(clean, { rate, onStart, onEnd });
  }

  const ext = preferredExt();
  const knownDur = getKnownDuration(clean);
  if (knownDur > 0) onDuration?.(knownDur);

  const playWithExt = (tryExt) => new Promise((resolve) => {
    const audio = getOrCreateAudio(key, tryExt);
    activeAudio = audio;
    const appliedRate = setRatePreservePitch(audio, rate);
    try { audio.currentTime = 0; } catch { /* ignore */ }

    let settled = false;
    const cleanupListeners = () => {
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onErr);
    };
    const finish = (result) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      if (activeAudio === audio) activeAudio = null;
      if (activeCancel === cancel) activeCancel = null;
      onEnd?.(result);
      resolve(result);
    };
    const cancel = () => {
      try { audio.pause(); audio.currentTime = 0; } catch { /* ignore */ }
      const dur = (Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : knownDur;
      finish({ duration: dur || 0, played: false, source: 'file', key, audio });
    };
    activeCancel = cancel;

    const onMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        KNOWN_KEYS[key] = Number(audio.duration.toFixed(3));
        onDuration?.(audio.duration);
      }
    };
    const onEnded = () => {
      const dur = (Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : knownDur;
      finish({ duration: dur || 0, played: true, source: 'file', key, audio });
    };
    const onErr = () => {
      cleanupListeners();
      if (activeAudio === audio) activeAudio = null;
      if (activeCancel === cancel) activeCancel = null;
      if (tryExt === 'm4a') {
        playWithExt('ogg').then(resolve);
      } else {
        missingKeys.add(key);
        speakSynth(clean, { rate: appliedRate, onStart, onEnd }).then(resolve);
      }
    };

    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onErr);

    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      onDuration?.(audio.duration);
    }

    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        removeUnlockBanner();
        const dur = (Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : knownDur;
        onStart?.(dur || 0, audio);
      }).catch((err) => {
        if (settled) return;
        const name = err?.name || '';
        if (name === 'NotAllowedError') {
          showUnlockPrompt(() => { say(clean, opts); });
          finish({ duration: knownDur || 0, played: false, blocked: true, source: 'file', key, audio });
        } else if (name === 'AbortError') {
          finish({ duration: knownDur || 0, played: false, source: 'file', key, audio });
        } else {
          onErr();
        }
      });
    } else {
      onStart?.(knownDur || 0, audio);
    }
  });

  return playWithExt(ext);
}

// 전역 노출: window.liplabSay (+ liplabStop, liplabPreload)
if (typeof window !== 'undefined') {
  const api = Object.assign(
    (text, opts) => say(text, opts),
    { say, stop, preload, has, keyOf, getKnownDuration, syncSpeed },
  );
  window.liplabSay = api;
  window.liplabStop = stop;
  window.liplabPreload = preload;
}
