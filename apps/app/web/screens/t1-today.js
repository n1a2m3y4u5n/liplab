// T1 · 오늘 (피그마 '오늘' 페이지 확정 화면)
// 오늘 연습 하나를 크게, 옆에 더 하고 싶을 때 네 줄, 아래에 이번 주와 소리 지도 선명도.
// 상황: 보통 · 기록이 없을 때(?state=empty) · 인터넷이 끊겼을 때(?state=offline) · 오늘 연습을 마쳤을 때(?state=done)
import { nHead, nButton, nRow, nWeek, nGauge, nSoundWave, nIcon, esc } from '../nd.js';
import { USER, TODAY, OPEN_METRICS } from '../data.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { applyLearning, sessionToday } from '../learn-store.js';
import { startHref, severeStep, eyesFirst } from '../learner.js';
import { vibrationFor } from '../nd-listen.js';
import { hapticPattern } from '../motion.js';

export const nd = true;

const TITLE = 'ㅅ과 ㅈ 듣기';
const LINE = '비슷하게 들리는 두 소리를 골라요.';

/**
 * 오늘 연습의 초점. 'eyes': 입 모양 보기·대화 카드를 먼저(듣기가 어려운 날), 'severe': 고도 경로의 큰 차이 짝, null: 늘 하던 대로.
 * 청력 정보·기록으로 정한다(learner.js). 마친 날·인터넷 없는 날은 늘 하던 화면.
 */
function focusOf(state) {
  if (state === 'offline' || state === 'done') return null;
  if (eyesFirst()) return { kind: 'eyes', step: severeStep() };
  const step = severeStep();
  return step ? { kind: 'severe', step } : null;
}

function moreRows(state, focus) {
  if (focus?.kind === 'eyes') {
    return [
      { icon: 'cards', label: '대화 카드 꺼내기', note: '1분', href: '#/cards' },
      { icon: 'listen', label: '소리 알아차리기', note: '3분', href: startHref() },
      { icon: 'talk', label: '병원에서 말하기', note: '5분', href: '#/practice/situation?place=hospital' },
      { icon: 'talk', label: '마주 보고 글로 말하기', href: '#/cards/across' },
    ];
  }
  if (focus?.kind === 'severe') {
    return [
      { icon: 'lips', label: '입 모양 보기', note: '3분', href: '#/practice/lipread' },
      { icon: 'cards', label: '대화 카드 꺼내기', note: '1분', href: '#/cards' },
      { icon: 'talk', label: '병원에서 말하기', note: '5분', href: '#/practice/situation?place=hospital' },
      { icon: 'play', label: '스무고개', note: '5분', href: '#/play/twenty' },
    ];
  }
  if (state === 'offline') {
    return [
      { icon: 'cards', label: '대화 카드 꺼내기', href: '#/cards' },
      { icon: 'talk', label: '마주 보고 글로 말하기', href: '#/cards/across' },
    ];
  }
  const lips = { icon: 'lips', label: '입 모양 보기', note: '3분', href: '#/practice/lipread' };
  const talk = { icon: 'talk', label: '병원에서 말하기', note: '5분', href: '#/practice/situation?place=hospital' };
  const twenty = { icon: 'play', label: '스무고개', note: '5분', href: '#/play/twenty' };
  const rows = state === 'empty' ? [lips, talk, twenty, { icon: 'cards', label: '대화 카드 써 보기', note: '1분', href: '#/cards' }]
    : [{ icon: 'listen', label: '헷갈린 소리 다시 듣기', note: '3분', href: '#/practice/review' }, lips, talk, twenty];
  return rows;
}

// 이름은 보이는 글자에서 나온다(보이는 글자와 이름이 어긋나지 않게). 소리 모양·자모 이름표는 그림이라 읽지 않는다
const soundRow = (syl, tone, shown = syl) => `<button type="button" class="nt-sound${[...shown].length > 3 ? ' is-word' : ''}" data-syl="${esc(syl)}"><span class="nt-sound__syl n-t-practice">${esc(shown)}</span><span class="sr-only"> 듣기</span>${nSoundWave({ syl, tone, names: shown === syl, label: `${shown} 소리 모양` }).replace(/ role="img" aria-label="[^"]*"/, ' aria-hidden="true"')}</button>`;

function body(state) {
  const done = state === 'done' ? (sessionToday('listen') ?? { count: 12, wrong: 2 }) : null;
  const empty = state === 'empty';
  const days = empty ? USER.week.map((d) => ({ ...d, state: d.state === 'done' ? 'none' : d.state })) : USER.week;
  const count = empty ? 0 : USER.weekDays;
  const on = Math.round(OPEN_METRICS.clarity / 5);
  const focus = focusOf(state);
  const start = state === 'offline'
    ? nButton({ label: '인터넷이 연결되면 시작해요', kind: 'main', block: true, disabled: true })
    : focus?.kind === 'eyes' ? nButton({ label: '입 모양 보기 3분 시작', kind: 'main', block: true, href: '#/practice/lipread' })
      : nButton({ label: done ? '한 번 더 연습' : empty ? '첫 연습 5분 시작' : '5분 연습 시작', kind: done ? 'white' : 'main', block: true, href: startHref() });
  // 고도 경로: 짝의 보기마다 첫 소리(진짜 소리 모양), 눌러 들으면 진동도 함께
  const sev = focus?.kind === 'severe' ? focus.step : null;
  const sevRows = sev ? sev.pair.set.slice(0, 3).map((o, i) => { const it = sev.pair.items.find((x) => x.answer === o); return it ? soundRow(it.play, i ? 'point' : 'blue', o) : ''; }).join('') : '';
  const head = focus?.kind === 'eyes' ? ['입 모양 보기부터', '오늘은 눈으로 먼저 연습해요. 소리 알아차리기는 아래에 있어요.']
    : sev?.card ?? null;

  return `<div class="n-page nt-page" data-state="${state}">
    <div class="nt-top">
      ${nHead({ title: '오늘', me: true })}
      ${state === 'offline' ? `<div class="nt-notice" role="status">${nIcon('alert')}<span>인터넷이 끊겼어요</span><button type="button" id="nt-retry">다시 연결</button></div>` : ''}
    </div>
    <section class="n-card nt-today" aria-label="오늘 연습">
      <div class="nt-today__head">
        <div class="nt-today__text"><h2 class="n-t-card">${done ? '오늘 연습을 마쳤어요' : head ? esc(head[0]) : TITLE}</h2><p class="n-t-body n-c-sub">${done ? `${done.count}문제 중 ${done.count - done.wrong}문제를 맞혔어요.` : head ? esc(head[1]) : LINE}</p></div>
        ${done ? `<span class="nt-today__done" aria-hidden="true">${nIcon('check')}</span>` : ''}
      </div>
      ${focus?.kind === 'eyes' ? '' : `<div class="nt-today__sounds">${sev ? sevRows : `${soundRow(TODAY.pair[0], 'blue')}${soundRow(TODAY.pair[1], 'point')}`}</div>`}
      ${start}
    </section>
    <section class="nt-more"><h2 class="nt-more__title">${state === 'offline' ? '인터넷 없이 할 수 있어요' : '더 하고 싶을 때'}</h2><div class="n-rows">${moreRows(state, focus).map(nRow).join('')}</div></section>
    <section class="nt-week"><div class="nt-line"><h2 class="n-t-body-b">이번 주에 ${count}일 했어요</h2><span class="n-t-sub n-c-sub">${count >= USER.goalDays ? '목표를 채웠어요' : `목표 ${USER.goalDays}일`}</span></div>${nWeek(days)}</section>
    <section class="nt-clear"><div class="nt-line"><h2 class="n-t-body-b">소리 지도 선명도</h2>${empty ? '<span class="n-t-sub n-c-sub">아직 없어요</span>' : `<span class="n-t-body-b n-num">${OPEN_METRICS.clarity}%</span>`}</div><div class="nt-clear__body">${nGauge(empty ? 0 : on)}<p class="n-t-sub n-c-sub">${empty ? '첫 연습을 하면 채워져요' : `소리 20개 중 ${on}개가 익숙해요`}</p></div></section>
  </div>`;
}

function stateOf(ctx) {
  const q = ctx?.query?.get('state');
  if (['empty', 'offline', 'done'].includes(q)) return q;
  if (navigator.onLine === false) return 'offline';
  return sessionToday('listen') ? 'done' : 'normal';
}

export function render(ctx) {
  applyLearning();
  return body(stateOf(ctx));
}

export function mount(root, ctx) {
  preload([...TODAY.pair, ...(severeStep()?.pair.items.map((x) => x.play) ?? [])]);
  const onClick = (e) => {
    const row = e.target.closest('.nt-sound');
    if (row) {
      const vib = severeStep() ? vibrationFor(row.dataset.syl) : null;
      say(row.dataset.syl, { onStart: () => { if (vib?.length) hapticPattern(vib); } });
      return;
    }
    if (e.target.closest('#nt-retry')) redraw();
  };
  const redraw = () => { root.innerHTML = body(stateOf(ctx)); };
  root.addEventListener('click', onClick);
  window.addEventListener('online', redraw);
  window.addEventListener('offline', redraw);
  return () => {
    root.removeEventListener('click', onClick);
    window.removeEventListener('online', redraw);
    window.removeEventListener('offline', redraw);
    stopTts();
  };
}
