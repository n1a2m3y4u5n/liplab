// P7 · 복습 (피그마 '연습' 페이지, 가. 헷갈린 짝이 한눈에)
// 헷갈린 짝 여섯 칸을 한눈에 보고, 칸마다 두 소리를 이어서 비교해 듣는다 → '복습 시작'은 듣기 문제 화면(?go=1) 그대로.
// ?empty=1 은 복습할 짝이 없을 때를 본다.
import { nHead, nButton, nIcon, esc } from '../nd.js';
import { listenSpeed } from '../nd-listen.js';
import { haptic } from '../motion.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { REVIEW_ITEMS } from './practice-extra.js';
import { createListenQuiz } from './p1-listen.js';
import { isExhibit } from '../exhibit.js';
import { reviewItems } from '../learn-store.js';

export const nd = true;
export const layout = 'sub'; // 메뉴가 있는 화면. 문제를 푸는 동안(?go=1)만 render 에서 'focus' 로 바꾼다

const HERE = '#/practice/review';
const ITEMS = REVIEW_ITEMS.map((it) => ({ answer: it.answer, options: it.options.length === 2 ? it.options : it.pair }));
/** 실제 모드: 예시 짝 대신 내가 듣기에서 틀린 짝으로 채운다(퀴즈는 같은 배열을 보므로 제자리에서 바꾼다) */
function refresh() { if (!isExhibit()) { ITEMS.length = 0; ITEMS.push(...reviewItems()); } }
const quiz = createListenQuiz({ kind: 'review', items: ITEMS, exit: HERE, done: '#/practice/complete?from=review' });

/** 여러 소리를 차례로 들려준다. steps: [() => Promise], onStep(i): 지금 나오는 것(-1 이면 끝). 돌려주는 함수를 부르면 멈춘다 */
export function playSteps(steps, { onStep, onEnd, gap = 260 } = {}) {
  let dead = false;
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  (async () => {
    for (let i = 0; i < steps.length; i += 1) {
      if (dead) return;
      onStep?.(i);
      await steps[i]();
      if (dead) return;
      await wait(gap);
    }
    if (!dead) { dead = true; onStep?.(-1); onEnd?.(); }
  })();
  return () => { if (dead) return; dead = true; stopTts(); onStep?.(-1); onEnd?.(); };
}
/** 한 소리 들려주기. 소리를 못 내는 때(소리 끔·막힘)에도 그 길이만큼 기다려 글자 표시는 움직인다 */
export const sayStep = (text) => async () => {
  const r = await say(text, { rate: Number(listenSpeed()) || 1 });
  if (r && !r.played) await new Promise((ok) => { setTimeout(ok, Math.max(500, (r.duration || 0.7) * 1000)); });
};

const pairCell = (it, i) => {
  const [a, b] = it.options;
  return `<li class="nrev-pair" data-i="${i}"><p class="nrev-pair__text n-t-practice"><span>${esc(a)}</span><span>${esc(b)}</span></p><button type="button" class="nrev-pair__play" aria-label="${esc(`${a}, ${b} 비교해 듣기`)}">${nIcon('start', { cls: 'n-round__go' })}${nIcon('stop', { cls: 'n-round__stop' })}</button></li>`;
};

const calmWave = () => {
  let d = '';
  for (let x = 0; x <= 560; x += 5) d += `${x ? 'L' : 'M'}${x} ${(32 - 14 * Math.sin((Math.PI * x) / 560) * Math.sin((2 * Math.PI * x) / 140)).toFixed(1)}`;
  return `<svg class="nrev-none__wave" viewBox="0 0 560 64" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
};

const isEmpty = (ctx) => ctx.query.get('empty') === '1' || !ITEMS.length;

export function render(ctx) {
  refresh();
  if (ctx.query.get('go') === '1' && !isEmpty(ctx)) {
    document.getElementById('app').dataset.layout = 'focus';
    return quiz.render(ctx);
  }
  if (isEmpty(ctx)) {
    return `<div class="n-page nrev is-none">${nHead({ title: '복습', back: '#/practice' })}
      <section class="nrev-none">${calmWave()}<p class="n-t-title">오늘은 복습할 짝이 없어요</p>${nButton({ label: '듣기 연습하기', kind: 'main', href: '#/practice/listen', cls: 'nrev-none__go' })}</section></div>`;
  }
  return `<div class="n-page nrev">${nHead({ title: '복습', back: '#/practice' })}
    <ul class="nrev-pairs" aria-label="헷갈린 짝">${ITEMS.map(pairCell).join('')}</ul>
    ${nButton({ label: '복습 시작', kind: 'main', href: `${HERE}?go=1`, cls: 'nrev-start' })}</div>`;
}

export function mount(root, ctx) {
  if (root.querySelector('.lq')) return quiz.mount(root, ctx);
  // 길잡이 표에 이 화면의 메뉴가 없어서 여기서 '연습'을 켠다
  document.querySelectorAll('[data-tab="practice"]').forEach((el) => { el.classList.add('is-active'); el.setAttribute('aria-current', 'page'); });
  const list = root.querySelector('.nrev-pairs');
  if (!list) return undefined;
  preload(ITEMS.flatMap((x) => x.options));

  let halt = null; let now = null;
  const stop = () => { halt?.(); halt = null; now = null; };
  const onClick = (e) => {
    const btn = e.target.closest('.nrev-pair__play');
    if (!btn) return;
    const cell = btn.closest('.nrev-pair');
    const same = now === cell;
    stop();
    haptic('select');
    if (same) return;
    now = cell;
    const it = ITEMS[Number(cell.dataset.i)];
    const words = [...cell.querySelectorAll('.nrev-pair__text > span')];
    const label = btn.getAttribute('aria-label');
    cell.classList.add('is-now'); btn.classList.add('is-playing'); btn.setAttribute('aria-label', '멈추기');
    halt = playSteps(it.options.map(sayStep), {
      onStep: (i) => words.forEach((w, k) => w.classList.toggle('is-now', k === i)),
      onEnd: () => { cell.classList.remove('is-now'); btn.classList.remove('is-playing'); btn.setAttribute('aria-label', label); if (now === cell) now = null; },
    });
  };
  list.addEventListener('click', onClick);
  return () => { stop(); stopTts(); list.removeEventListener('click', onClick); };
}
