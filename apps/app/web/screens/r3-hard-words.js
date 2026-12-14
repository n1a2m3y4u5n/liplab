// R3 · 어려웠던 말 (피그마 '기록' 확정 시안 '가. 한 마디씩 크게')
// 한 마디를 크게 보고 다시 듣는다. 놓친 낱말에 하늘색 칸. '이제 알아요'를 누르면 모음에서 빠진다.
// 상황: 보통 · 기록이 없을 때(?state=empty, ?empty=1) · 모두 알게 됐을 때(목록이 비었거나 ?state=all)
import { nHead, nButton, nRound, nIcon, esc } from '../nd.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { haptic } from '../motion.js';
import { applyLearning } from '../learn-store.js';
import { store, saveShared } from './dc3-extra.js';
import { josa, recordState, blankCard } from './t4-records.js';

export const nd = true;

/* 시안에 처음부터 있던 말: 어느 낱말을 어떻게 놓쳤는지와 보이는 차례 */
const KNOWN = {
  '처방전은 어디서 받나요?': { word: 0, line: '처방전을 놓쳤어요', rank: 1 },
  '삼천오백 원': { word: 0, line: '사천오백 원으로 들었어요', rank: 2 },
  '2번 진료실로 들어오세요': { word: 0, line: '3번으로 들었어요', rank: 3 },
  '오이 / 우유': { text: '우유', word: 0, line: '오이로 봤어요', rank: 4 },
  '천천히 말씀해 주세요': { word: 0, line: '천천히를 놓쳤어요', rank: 5 },
  '소 / 조': { word: 0, line: '조로 들었어요', rank: 6 },
};
/** 모음의 말 → 화면에 보일 말. 'A / B' 는 A 를 B 로 들은 것 */
export function hardWords() {
  const first = store.hardWords.findIndex((w) => KNOWN[w.text]);
  return store.hardWords.map((w, i) => {
    const k = KNOWN[w.text];
    const [a, b] = String(w.text).split(' / ');
    const text = k?.text ?? a.trim();
    const line = w.line ?? k?.line ?? (b ? `${josa(b.trim(), '으로', '로')} ${w.kind === '독화' ? '봤어요' : '들었어요'}` : '어려웠던 말이에요');
    return { id: w.id, text, line, word: w.word ?? k?.word ?? (b ? -1 : null), rank: k ? k.rank : i < first ? 0 : 10, i };
  }).sort((x, y) => x.rank - y.rank || x.i - y.i);
}

/** 낱말마다 한 덩어리 물결. 놓친 낱말은 파랑 */
function waves(w) {
  const words = w.text.split(/\s+/).filter(Boolean).map((t) => [...t.replace(/[.,!]/g, '')]);
  const gap = 20; const W = 568; const H = 180;
  const n = words.reduce((a, c) => a + c.length, 0);
  const unit = Math.min(96, (W - gap * (words.length - 1)) / n);
  let x = (W - (unit * n + gap * (words.length - 1))) / 2;
  return `<svg class="nr-talk" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" fill="none" role="img" aria-label="${esc(w.text)} 소리 모양">${words.map((chars, k) => {
    const on = w.word === -1 || w.word === k; const x0 = x; x += chars.length * unit + gap;
    const amp = chars.map((c, i) => 58 + (((c.codePointAt(0) * 7919) % 97) / 97) * 14 + (i % 2 ? 0 : 16));
    const body = amp.map((a, i) => `<ellipse cx="${(x0 + unit * (i + 0.5)).toFixed(1)}" cy="90" rx="${(unit / 2 + 1).toFixed(1)}" ry="${a.toFixed(1)}"/>`).join('');
    const pts = []; const N = chars.length * 60;
    for (let i = 0; i <= N; i += 1) {
      const u = (i / N) * chars.length; const c = Math.min(chars.length - 1, Math.floor(u)); const f = u - c;
      const env = 0.1 + 0.9 * Math.sin(Math.PI * f);
      const turns = unit > 60 ? 8 : 5;
      pts.push(`${i ? 'L' : 'M'}${(x0 + u * unit).toFixed(1)} ${(90 - amp[c] * 0.8 * env * Math.sin(u * 2 * Math.PI * turns)).toFixed(1)}`);
    }
    return `<g class="${on && w.word !== null ? 'is-on' : ''}">${body}<path d="${pts.join('')}"/></g>`;
  }).join('')}</svg>`;
}

const big = (w) => {
  const words = w.text.split(/\s+/).filter(Boolean);
  return words.map((t, k) => (w.word === -1 || w.word === k ? `<mark>${esc(t)}</mark>` : `<span>${esc(t)}</span>`)).join(' ');
};
const listHtml = (list, id) => list.map((w) => `<button type="button" class="nr-pickword" data-w="${w.id}" aria-pressed="${w.id === id}">${esc(w.text)}</button>`).join('');
const cardHtml = (w) => `<div class="nr-word__say"><h2 class="nr-word__text n-t-title">${big(w)}</h2><p class="n-t-body-b">${esc(w.line)}</p></div>
  <div class="nr-word__wave">${waves(w)}</div>
  <div class="nr-word__acts">${nRound({ label: `${w.text} 듣기`, id: 'nr-play' })}${nButton({ label: '이제 알아요', icon: 'check', id: 'nr-know', cls: 'nr-line' })}</div>`;
const pagerHtml = (list, i) => `<button type="button" class="n-sq" data-step="-1" aria-label="앞의 말"${list.length < 2 ? ' disabled' : ''}>${nIcon('back')}</button><p class="n-t-body-b n-num" aria-live="polite">${list.length}개 중 ${i + 1}번째</p><button type="button" class="n-sq" data-step="1" aria-label="다음 말"${list.length < 2 ? ' disabled' : ''}>${nIcon('more')}</button>`;

const EMPTY = () => blankCard({ title: '놓친 말이 여기에 모여요', text: '연습하다 놓친 말을 <br class="nr-phone">다시 들어 볼 수 있어요', art: `<span class="nr-blank__art">${nIcon('hard', { size: 72 })}</span>` });
const ALL = () => blankCard({ title: '이제 모두 알아요', text: '새로 놓친 말이 생기면 여기에 모여요', art: `<span class="nr-blank__art">${nIcon('check', { size: 64 })}</span>`, start: false });

function body(ctx, id) {
  const state = recordState(ctx);
  if (state === 'empty') return EMPTY();
  const list = hardWords();
  if (state === 'all' || !list.length) return ALL();
  const i = Math.max(0, list.findIndex((w) => w.id === id)); const w = list[i];
  return `<div class="nr-r3__body"><section class="nr-word" id="nr-word" aria-live="polite">${cardHtml(w)}</section><div class="nr-words" role="group" aria-label="말 고르기">${listHtml(list, w.id)}</div><div class="nr-pager">${pagerHtml(list, i)}</div></div>`;
}

export function render(ctx) {
  applyLearning();
  return `<div class="n-page nr-page nr-r3">${nHead({ title: '어려웠던 말', back: '#/records' })}<div id="nr-r3" tabindex="-1">${body(ctx, null)}</div></div>`;
}

export function mount(root, ctx) {
  let id = hardWords()[0]?.id ?? null;
  const host = root.querySelector('#nr-r3');
  const now = () => hardWords().find((w) => w.id === id);
  if (now()) preload([now().text]);
  const show = (next, focus) => {
    stopTts(); id = next; host.innerHTML = body(ctx, id);
    if (now()) preload([now().text]);
    if (focus) (host.querySelector(focus) ?? host).focus({ preventScroll: true });
  };
  const play = (btn) => {
    if (btn.classList.contains('is-playing')) { stopTts(); btn.classList.remove('is-playing'); return; }
    const off = () => btn.classList.remove('is-playing');
    btn.classList.add('is-playing');
    Promise.resolve(say(now()?.text ?? '', { onEnd: off })).then((r) => { if (!r?.played) off(); }, off);
  };
  const onClick = (e) => {
    const p = e.target.closest('#nr-play'); if (p) { play(p); return; }
    const w = e.target.closest('[data-w]'); if (w) { haptic('select'); show(Number(w.dataset.w), `[data-w="${w.dataset.w}"]`); return; }
    const s = e.target.closest('[data-step]');
    if (s) { const l = hardWords(); const i = l.findIndex((x) => x.id === id); haptic('select'); show(l[(i + Number(s.dataset.step) + l.length) % l.length].id, `[data-step="${s.dataset.step}"]`); return; }
    if (e.target.closest('#nr-know')) {
      const l = hardWords(); const i = l.findIndex((x) => x.id === id);
      const at = store.hardWords.findIndex((x) => x.id === id);
      if (at >= 0) store.hardWords.splice(at, 1);
      saveShared(); haptic('ok');
      show((l[i + 1] ?? l[i - 1])?.id ?? null, '#nr-know');
    }
  };
  root.addEventListener('click', onClick);
  return () => { root.removeEventListener('click', onClick); stopTts(); };
}
