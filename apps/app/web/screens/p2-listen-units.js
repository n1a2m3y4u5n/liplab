// P2 · 듣기 단계 상세 (피그마 '연습' 페이지, 가. 소리 짝을 모두 펼치기)
// 여섯 단계 중 하나를 고르면 그 단계의 소리 짝이 모두 펼쳐진다. 짝을 누르면 바로 듣기 문제로 간다.
import { nHead, nIcon, esc } from '../nd.js';
import { LISTEN_STEPS } from '../data.js';
import { haptic } from '../motion.js';
import { UNIT_CONTRASTS } from './practice-extra.js';
import STAGES from '../data/listen-stages.json' with { type: 'json' };
import { recommend, pinPair, learnerEnabled, pairDone } from '../learner.js';
import { isExhibit } from '../exhibit.js';
import { applyLearning } from '../learn-store.js';

// 소리가 다 있는 짝만 열린다(data/listen-stages.json 의 ready)
const readyOf = (id) => STAGES.pairs.find((p) => p.id === id)?.ready === true;

export const nd = true;

// 단계마다 들어 있는 단원(L0~L7)
const UNITS = { 1: ['L0', 'L1'], 2: ['L2'], 3: ['L3'], 4: ['L4', 'L7'], 5: ['L5'], 6: ['L6'] };
const stepOfUnit = (unit) => Number(Object.keys(UNITS).find((n) => UNITS[n].includes(unit))) || 0;
const firstStep = (ctx) => stepOfUnit(ctx.query.get('unit')) || LISTEN_STEPS.find((s) => s.state === 'now')?.n || 1;

const MARK = {
  done: `<span class="np-pair__mark" aria-hidden="true">${nIcon('check')}</span>`,
  now: `<span class="np-pair__mark" aria-hidden="true">${nIcon('start')}</span>`,
};

const stepButton = (s, on) => `<button type="button" class="np-step${s.state === 'done' ? ' is-done' : ''}" data-step="${s.n}" aria-pressed="${s.n === on}" aria-label="${esc(`${s.n} ${s.title}${s.state === 'done' ? ', 다 했어요' : ''}`)}"><span class="np-step__n n-num">${s.n}</span> ${s.state === 'done' ? nIcon('check', { cls: 'np-step__check' }) : ''}<span class="np-step__name">${esc(s.title)}</span></button>`; // 이름은 보이는 글자(숫자·단계 이름) 그대로

function pairCell(unit, it, stepDone, id, rec) {
  if (!readyOf(id)) {
    return `<div class="np-pair is-soon${it.set.some((x) => x.length > 1) ? ' is-words' : ''}" role="group" aria-label="${esc(`${it.set.join(', ')}, 곧 열려요`)}"><span class="np-pair__set">${it.set.map((x) => `<span>${esc(x)}</span>`).join(' ')}</span><span class="np-pair__soon n-t-sub">곧 열려요</span></div>`;
  }
  // 학습자 모델이 켜져 있으면 '지금 할 차례'는 모델 추천(또는 내가 고른 짝)이 정한다. 꺼져 있으면 예전 표시 그대로
  // 실제 모드의 '다 했어요'는 내 답(첫 시도 8답 85%)으로만 정한다. 시안에 박힌 done 표시는 전시 모드에서만
  const doneNow = isExhibit() ? it.done || stepDone : pairDone(id);
  const state = (rec ? rec.id === id : it.current && isExhibit()) ? 'now' : doneNow ? 'done' : '';
  const words = it.set.some((x) => x.length > 1);
  const say = `${it.set.join(', ')} 듣기${state === 'done' ? ', 다 했어요' : state === 'now' ? ', 지금 할 차례예요' : ''}`;
  return `<a class="np-pair${words ? ' is-words' : ''}${state ? ` is-${state}` : ''}" href="#/practice/listen?unit=${unit}&pair=${id}" data-pair="${id}" aria-label="${esc(say)}"><span class="np-pair__set">${it.set.map((x) => `<span>${esc(x)}</span>`).join(' ')}</span>${MARK[state] ?? ''}</a>`;
}
const pairs = (n) => {
  const rec = learnerEnabled() ? recommend() : null; // 한 번만 계산(칸마다 하지 않음)
  const stepDone = LISTEN_STEPS.find((s) => s.n === n)?.state === 'done';
  return UNITS[n].flatMap((u) => (UNIT_CONTRASTS[u] ?? []).map((it, i) => pairCell(u, it, stepDone, `${u}-${i}`, rec))).join('');
};
const nameOf = (n) => LISTEN_STEPS.find((s) => s.n === n)?.title ?? '';

export function render(ctx) {
  applyLearning(); // 소리 체크 시작점·내 기록으로 '지금 단계'를 다시 정한다
  const on = firstStep(ctx);
  return `<div class="n-page np-units">
    ${nHead({ title: '듣기', back: '#/practice' })}
    <div class="np-steps" role="group" aria-label="단계 고르기">${LISTEN_STEPS.map((s) => stepButton(s, on)).join('')}</div>
    <h2 class="np-units__now n-t-card" id="np-now">${esc(nameOf(on))}</h2>
    <div class="np-pairs" id="np-pairs" role="group" aria-labelledby="np-now">${pairs(on)}</div>
  </div>`;
}

export function mount(root) {
  const box = root.querySelector('.np-steps');
  const onClick = (e) => {
    const btn = e.target.closest('.np-step');
    if (!btn || btn.getAttribute('aria-pressed') === 'true') return;
    const n = Number(btn.dataset.step);
    box.querySelectorAll('.np-step').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    root.querySelector('#np-now').textContent = nameOf(n);
    root.querySelector('#np-pairs').innerHTML = pairs(n);
    haptic('select');
    // 문제를 풀고 뒤로 오면 보던 단계가 그대로 나오게 주소에 남긴다
    history.replaceState(history.state, '', `#/practice/listen/units?unit=${UNITS[n][0]}`);
  };
  // 짝을 내가 직접 고르면 그 선택이 추천보다 앞선다(24시간)
  const onPair = (e) => { const a = e.target.closest('a[data-pair]'); if (a) pinPair(a.dataset.pair); };
  box.addEventListener('click', onClick);
  root.addEventListener('click', onPair);
  return () => { box.removeEventListener('click', onClick); root.removeEventListener('click', onPair); };
}
