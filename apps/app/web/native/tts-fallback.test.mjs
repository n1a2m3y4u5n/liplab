// 음원이 없는 문장: 제품 빌드는 브라우저 기본 음성(speechSynthesis)을 한 번도 부르지 않고, 서버 실시간 생성 → 글자 말풍선 순서로 간다.
import assert from 'node:assert/strict';

let synthCalls = 0; const fetches = []; const warns = []; let bubbles = 0; let liveOk = false;
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.location = { protocol: 'http:', search: '', hash: '' };
const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {} }, setAttribute() {}, appendChild() {}, remove() { bubbles -= 1; }, addEventListener() {}, removeEventListener() {}, canPlayType: () => 'maybe', set textContent(v) { this._t = v; }, get textContent() { return this._t; } });
globalThis.document = { createElement: () => { const e = el(); bubbles += 0; return e; }, getElementById: () => null, head: { appendChild() {} }, body: { appendChild(e) { if (e.className === 'liplab-tts-bubble') bubbles += 1; } } };
globalThis.window = globalThis;
globalThis.SpeechSynthesisUtterance = class {};
globalThis.speechSynthesis = { speak(u) { synthCalls += 1; setTimeout(() => u.onend?.(), 0); }, cancel() {}, getVoices: () => [] };
globalThis.dispatchEvent = () => true; globalThis.CustomEvent = class { constructor(t, o) { this.type = t; this.detail = o?.detail; } };
globalThis.URL.createObjectURL = () => 'blob:x';
globalThis.Audio = class { constructor(src) { this.src = src; this.listeners = {}; } addEventListener(t, f) { this.listeners[t] = f; } pause() {} play() { setTimeout(() => this.listeners.ended?.(), 0); return Promise.resolve(); } set playbackRate(v) {} };
globalThis.fetch = async (url, init) => { fetches.push([url, init?.method]); return liveOk ? { ok: true, blob: async () => ({ size: 5 }) } : { ok: false, status: 503 }; };
console.warn = (...a) => warns.push(a.join(' '));

const { say } = await import('../tts-play.js');
const odd = '아직 한 번도 만든 적 없는 문장이에요';

// 1) 서버도 못 쓸 때: 기계 음성 0, 글자 말풍선, 경고와 빠진 문장 기록
let r = await say(odd);
assert.equal(synthCalls, 0, '제품 빌드에서 speechSynthesis 호출 0');
assert.equal(r.source, 'text');
assert.ok(fetches.some(([u, m]) => u === '/api/v1/tts' && m === 'POST'), '서버 실시간 생성을 먼저 시도');
assert.ok(warns.some((w) => w.includes('[tts] 음원 없음')), '콘솔 경고');
assert.ok(JSON.parse(store.get('liplab.tts.missing.v1') || '[]').some((x) => x.t === odd), '빠진 문장 기록');
assert.equal(bubbles, 1, '글자 말풍선');

// 2) 서버가 소리를 주면: 그 소리를 재생(기계 음성 0)
liveOk = true;
const odd2 = '서버가 만들어 주는 다른 문장이에요';
r = await say(odd2);
assert.equal(r.source, 'live');
assert.equal(synthCalls, 0);

// 3) 개발 서버(import.meta.env.DEV)나 ?tts=synth 일 때만 기계 음성 허용
liveOk = false;
globalThis.location.search = '?tts=synth';
await say('개발에서만 기계 음성 문장이에요');
assert.equal(synthCalls, 1, '?tts=synth 에서는 허용');
console.log('PASS tts-fallback: 제품 빌드 speechSynthesis 호출 0');
