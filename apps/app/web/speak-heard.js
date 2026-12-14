// 말한 것 확인: 브라우저 음성 인식으로 '이렇게 들렸어요'를 얻고, 적힌 문장과 낱말마다 견준다.
// - 점수·퍼센트는 만들지 않는다. 같게 들린 낱말과 다르게 들린 낱말만 알려 준다('참고').
// - 소리는 기기·브라우저 밖에 남기지 않는다. 인식은 브라우저가 한다(기기에 따라 브라우저 제공 업체의 인식 서비스를 쓸 수 있다).

import { unitsOf } from './speak-numbers.js';

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
export const heardSupported = () => !!SR;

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

/**
 * 듣기 시작. 끝나면 onEnd({ text, confidence, error }) 를 한 번 부른다.
 * error: 'denied'(마이크 허용 안 함) · 'nomic' · 'unsupported' · 'network' · 없음
 * 반환: { stop() 말을 마치고 결과 받기, cancel() 결과 없이 닫기 }
 */
export function listen({ onEnd }) {
  if (!SR) { queueMicrotask(() => onEnd({ text: '', error: 'unsupported' })); return { stop() {}, cancel() {} }; }
  const rec = new SR();
  rec.lang = 'ko-KR'; rec.continuous = false; rec.interimResults = true; rec.maxAlternatives = 1;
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
    else if (k === 'network') error = 'network';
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
