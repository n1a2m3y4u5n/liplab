// 말한 것 확인: '이렇게 들렸어요'를 얻고, 적힌 문장과 낱말마다 견준다.
// - 점수·퍼센트는 만들지 않는다. 같게 들린 낱말과 다르게 들린 낱말만 알려 준다('참고').
// - 소리는 우리 밖으로 나가지 않는다(결정 0021). 인식 방법은 둘뿐이다.
//   1) 우리 서버 인식기(desk GPU, 서버가 'ready'일 때) — 내 목소리만 우리 서버로 보낸다
//   2) 브라우저의 기기 안 인식(processLocally 가 되는 브라우저에서만)
//   둘 다 안 되면 'none': 들린 글자를 보이지 않는다. 브라우저 기본 인식(소리가 브라우저 회사 서버로 감)은 쓰지 않는다.

import { unitsOf } from './speak-numbers.js';

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
/** 이 브라우저가 '기기 안 인식'을 말할 수 있는 모양인가(processLocally 가 없으면 소리가 밖으로 나갈 수 있어 쓰지 않는다) */
const LOCAL_CAPABLE = !!SR && typeof SR.available === 'function' && 'processLocally' in SR.prototype;
export const heardSupported = () => LOCAL_CAPABLE;

const MAX_MS = 12000;

/** 낱말 비교용으로 다듬기: 기호·공백 없이 한글·영문·숫자만 */
export const norm = (s) => String(s ?? '').toLowerCase().replace(/[^가-힣a-z0-9]/g, '');
export const wordsOf = (s) => String(s ?? '').replace(/[.,?!~…'"‘’“”]/g, ' ').split(/\s+/).filter(Boolean);

function lev(a, b) {
  const m = a.length; const n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
/** 같은 낱말로 볼지: 같거나(띄어쓰기·기호 무시), 네 글자 이상이고 한 글자 안팎만 다를 때 */
export function sameWord(a, b) {
  const x = norm(a); const y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (/\d/.test(x) || /\d/.test(y)) return false; // 숫자가 들어 있으면 한 글자만 달라도 다른 말(23000 ≠ 24000)
  const long = Math.max(x.length, y.length);
  return long >= 4 && 1 - lev(x, y) / long >= 0.75;
}

/**
 * 적힌 문장(expected)과 들린 문장(heard)을 낱말마다 견준다.
 * 반환: { words:[{ text, ok }], missed:[낱말], same:boolean }  (ok 가 false 인 낱말이 '다르게 들린 낱말')
 */
export function compare(expected, heard) {
  // 숫자 말(삼십 분 · 30분)은 하나로 묶어 같은 값이면 같은 말로 본다
  const eu = unitsOf(expected); const hu = unitsOf(heard);
  const e = eu.map((u) => u.key); const h = hu.map((u) => u.key);
  const joined = norm(h.join(''));
  if (e.length && norm(e.join('')) === joined) return { words: eu.map((u) => ({ text: u.text, ok: true })), missed: [], same: true }; // 띄어쓰기·숫자 쓰는 법만 다른 경우
  // 낱말끼리 최장 공통 순서(LCS)로 짝짓기
  const dp = Array.from({ length: e.length + 1 }, () => Array(h.length + 1).fill(0));
  for (let i = e.length - 1; i >= 0; i -= 1) {
    for (let j = h.length - 1; j >= 0; j -= 1) dp[i][j] = sameWord(e[i], h[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const hit = new Set();
  let i = 0; let j = 0;
  while (i < e.length && j < h.length) {
    if (sameWord(e[i], h[j])) { hit.add(i); i += 1; j += 1; } else if (dp[i + 1][j] >= dp[i][j + 1]) i += 1; else j += 1;
  }
  const words = eu.map((u, k) => ({ text: u.text, ok: hit.has(k) || (!/\d/.test(u.key) && norm(u.key).length >= 2 && joined.includes(norm(u.key))) }));
  const missed = words.filter((w) => !w.ok).map((w) => w.text);
  return { words, missed, same: missed.length === 0 };
}

/** 인식 결과가 쓸 만한지: 비었거나 신뢰도가 아주 낮으면 '잘 안 들렸어요' */
export function usable(res) {
  if (!res || !norm(res.text)) return false;
  if (typeof res.confidence === 'number' && res.confidence > 0 && res.confidence < 0.35) return false;
  return true;
}

const withTimeout = (p, ms, fallback) => Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms))]);

async function localReady() {
  if (!LOCAL_CAPABLE) return false;
  try { return (await withTimeout(SR.available({ langs: ['ko-KR'], processLocally: true }), 1500, 'timeout')) === 'available'; } catch { return false; }
}

let serverSeen = { at: 0, ok: false };
async function serverReady() {
  if (Date.now() - serverSeen.at < 60000) return serverSeen.ok;
  let ok = false;
  try {
    const res = await withTimeout(fetch('/api/v1/health', { cache: 'no-store', credentials: 'same-origin' }), 2500, null);
    ok = !!res && res.ok && (await res.json())?.recognizer === 'ready';
  } catch { ok = false; }
  serverSeen = { at: Date.now(), ok };
  return ok;
}

/**
 * 화면을 열 때 '말해서 적기' 단추를 보일지: 서버 인식기가 ready 이거나 이 브라우저가 기기 안 인식을 말할 수 있는 모양이면 보인다.
 * SpeechRecognition.available() 은 부르지 않는다(화면 없는 Chromium 은 그 호출에 렌더러가 죽는다). 진짜 가능한지는 누를 때 heardMode() 로 확인한다.
 */
export async function heardPossible() {
  return (await serverReady()) || LOCAL_CAPABLE;
}

/** 지금 쓸 수 있는 인식(누른 뒤에 부른다): 'server'(우리 서버 인식기) · 'local'(기기 안 인식) · 'none'(들린 글자를 보이지 않는다) */
export async function heardMode() {
  if (await serverReady()) return 'server';
  if (await localReady()) return 'local';
  return 'none';
}

/**
 * 서버 판정을 화면 종류로: 'same'(적힌 말과 같게 들림) · 'differ'(다르게 들린 낱말을 보임) · 'low'(잘 안 들렸어요, 한 번 더) · 'quiet'(서버 인식 없이 이어감).
 * 틀렸다고 단정하지 않는다: 확실치 않으면 'low', 서버는 '다르게'라는데 낱말 견줌이 같게 보이면 'low'. 맞게 들림은 서버가 고른 후보 문장을 보인다.
 */
export function verdictView(res, target) {
  if (!res || res.engine !== 'server') return null; // 기기 안 인식은 예전 방식(견줌만)
  if (res.error === 'network') return { kind: 'quiet' };
  if (res.error) return null;
  if (!norm(res.text)) return { kind: 'low' };
  if (res.verdict === 'match') {
    const said = (Number.isInteger(res.best) && res.expected?.[res.best]) || target;
    return { kind: 'same', heard: said, cmp: compare(said, said) };
  }
  if (res.verdict === 'differ') {
    const cmp = compare(target, res.text);
    return cmp.same ? { kind: 'low' } : { kind: 'differ', heard: res.text, cmp };
  }
  return { kind: 'low' }; // unsure 이거나 판정이 없을 때
}

/** 서버에 물을 기대 문장: 공백 정리·80자·중복 없이 최대 5개 */
export function cleanExpected(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : [list]) {
    const t = String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= 5) break;
  }
  return out;
}

/** 서버 답을 화면이 쓰는 모양으로. 철자로 쓴 글(whisper)만 보인다. CTC 읽기·점검 불가는 '쓸 수 없음'(error:'network') */
export function fromServer(res) {
  const r = res?.ok ? res.data?.recognition : null;
  if (!r) return { text: '', error: 'network' };
  if (r.status === 'heard' && r.engine === 'whisper' && r.heard?.form === 'spelled' && typeof r.heard.text === 'string') {
    return { text: r.heard.text.trim(), confidence: null, error: '', engine: 'server', verdict: r.expected?.verdict ?? null, best: Number.isInteger(r.expected?.best) ? r.expected.best : null };
  }
  if (r.status === 'abstain' && ['no_speech', 'too_short', 'unclear'].includes(r.abstain)) return { text: '', error: '', engine: 'server' };
  return { text: '', error: 'network' };
}

/** 서버에 답을 기다리는 시간(운영 실측: 한가할 때도 말 끝→화면 1.4초, 부하가 겹치면 p95 1.4초 → 2.5초). 넘으면 조용히 포기한다(화면은 '들린 글자 없이' 이어진다) */
export const SERVER_BUDGET_MS = 2500;

async function askServer(bytes, expected) {
  const { api, ensureLearner } = await import('./api-client.js');
  const who = await ensureLearner();
  if (!who?.id) return { text: '', error: 'network', quiet: true };
  const list = cleanExpected(expected);
  const q = list.map((e) => `expected=${encodeURIComponent(e)}`).join('&');
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), SERVER_BUDGET_MS);
  try {
    const out = fromServer(await api(`/learners/${who.id}/speaking/heard${q ? `?${q}` : ''}`, { method: 'POST', rawBody: bytes, contentType: 'audio/wav', signal: ctl.signal }));
    return { ...out, expected: list, quiet: out.error === 'network' };
  } finally { clearTimeout(to); }
}

/** 우리 서버 인식: 마이크 → 녹음 → 16kHz WAV → /speaking/heard. 소리는 저장하지 않는다. */
function listenServer({ onEnd, expected }) {
  let done = false; let cancelled = false; let session = null; let rec = null; let wantStop = false; let started = false;
  const finish = (r) => { if (done || cancelled) return; done = true; onEnd(r); };
  const stop = async () => {
    if (!session) { wantStop = true; return; }
    const s = session; session = null;
    try { const out = await s.stop(); if (cancelled) return; finish(await askServer((await rec.toWav16k(out.blob)).bytes, expected)); } catch { finish({ text: '', error: 'network', quiet: true }); }
  };
  (async () => {
    try {
      rec = await import('./speak-rec.js');
      const mic = await rec.openMic();
      if (cancelled) { mic.stream?.getTracks().forEach((t) => t.stop()); return; }
      if (mic.error) { finish({ text: '', error: mic.error === 'denied' ? 'denied' : mic.error === 'nomic' ? 'nomic' : 'unsupported' }); return; }
      try { session = rec.startRecording(mic.stream, { onAutoStop: stop }); } catch { mic.stream.getTracks().forEach((t) => t.stop()); finish({ text: '', error: 'nomic' }); return; }
      started = true;
      if (wantStop) stop();
    } catch { finish({ text: '', error: 'network' }); }
  })();
  return {
    stop,
    expectsWait: true, // 멈춘 뒤 서버 답을 기다리는 인식이다(화면이 '듣고 있어요'를 보일 수 있다)
    cancel() { cancelled = true; try { session?.cancel(); } catch { /* 이미 멈춤 */ } session = null; },
    get started() { return started; },
  };
}

/**
 * 듣기 시작. 끝나면 onEnd({ text, confidence, error, engine?, verdict? }) 를 한 번 부른다.
 * mode: heardMode() 의 답('server' | 'local'). 그 밖이면 'unsupported'. expected: 서버 인식에 알려 줄 기대 문장(문장 하나 또는 목록).
 * error: 'denied'(마이크 허용 안 함) · 'nomic' · 'unsupported' · 'network' · 없음
 * 반환: { stop() 말을 마치고 결과 받기, cancel() 결과 없이 닫기 }
 */
export function listen({ onEnd, mode = 'local', expected = [] }) {
  if (mode === 'server') return listenServer({ onEnd, expected });
  if (mode !== 'local' || !LOCAL_CAPABLE) { queueMicrotask(() => onEnd({ text: '', error: 'unsupported' })); return { stop() {}, cancel() {} }; }
  const rec = new SR();
  rec.lang = 'ko-KR'; rec.continuous = false; rec.interimResults = true; rec.maxAlternatives = 1;
  rec.processLocally = true; // 소리가 기기 밖으로 나가지 않게
  let text = ''; let conf = null; let error = ''; let done = false; let started = false;
  const timer = setTimeout(() => { try { rec.stop(); } catch { /* 이미 멈춤 */ } }, MAX_MS);
  const finish = () => {
    if (done) return; done = true; clearTimeout(timer);
    onEnd({ text: text.trim(), confidence: conf, error });
  };
  rec.onstart = () => { started = true; };
  rec.onresult = (e) => {
    let t = ''; let c = 0; let n = 0;
    for (let k = 0; k < e.results.length; k += 1) {
      const r = e.results[k]; t += r[0].transcript;
      if (r.isFinal && typeof r[0].confidence === 'number') { c += r[0].confidence; n += 1; }
    }
    text = t; conf = n ? c / n : conf;
  };
  rec.onerror = (e) => {
    const k = e.error || '';
    if (k === 'not-allowed' || k === 'service-not-allowed') error = 'denied';
    else if (k === 'audio-capture') error = 'nomic';
    else if (k === 'language-not-supported') error = 'unsupported';
    else if (k !== 'no-speech' && k !== 'aborted') error = 'network';
  };
  rec.onend = finish;
  try { rec.start(); } catch { error = 'network'; finish(); }
  return {
    stop() { try { rec.stop(); } catch { finish(); } },
    cancel() { done = true; clearTimeout(timer); try { rec.abort(); } catch { /* 이미 멈춤 */ } },
    get started() { return started; },
  };
}
