// T1 · 오늘 (피그마 '오늘' 페이지 확정 화면)
// 오늘 연습 하나를 크게, 옆에 더 하고 싶을 때 네 줄, 아래에 이번 주와 소리 지도 선명도.
// 상황: 보통 · 기록이 없을 때(?state=empty) · 인터넷이 끊겼을 때(?state=offline) · 오늘 연습을 마쳤을 때(?state=done)
import { nHead, nButton, nWeek, nSoundWave, nIcon, esc } from '../nd.js';
import { USER, TODAY } from '../data.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { applyLearning, sessionToday } from '../learn-store.js';
import { startHref } from '../learner.js';

export const nd = true;

const TITLE = 'ㅅ과 ㅈ 듣기';
const LINE = '비슷하게 들리는 두 소리를 골라요.';


// 이름은 보이는 글자에서 나온다(보이는 글자와 이름이 어긋나지 않게). 소리 모양·자모 이름표는 그림이라 읽지 않는다
const soundRow = (syl, tone) => `<button type="button" class="nt-sound" data-syl="${esc(syl)}"><span class="nt-sound__syl n-t-practice">${esc(syl)}</span><span class="sr-only"> 듣기</span>${nSoundWave({ syl, tone, names: true }).replace(/ role="img" aria-label="[^"]*"/, ' aria-hidden="true"')}</button>`;

function body(state) {
  const done = state === 'done' ? (sessionToday('listen') ?? { count: 12, wrong: 2 }) : null;
  const empty = state === 'empty';
  const days = empty ? USER.week.map((d) => ({ ...d, state: d.state === 'done' ? 'none' : d.state })) : USER.week;
  const count = empty ? 0 : USER.weekDays;
  const start = state === 'offline'
    ? nButton({ label: '인터넷이 연결되면 시작해요', kind: 'main', block: true, disabled: true })
    : nButton({ label: done ? '한 번 더 연습' : '오늘의 학습', kind: done ? 'white' : 'main', block: true, href: startHref() });

  return `<div class="n-page nt-page" data-state="${state}">
    <div class="nt-top">
      ${nHead({ title: '오늘', me: true })}
      ${state === 'offline' ? `<div class="nt-notice" role="status">${nIcon('alert')}<span>인터넷이 끊겼어요</span><button type="button" id="nt-retry">다시 연결</button></div>` : ''}
    </div>
    <section class="n-card nt-today" aria-label="오늘 연습">
      <div class="nt-today__head">
        <div class="nt-today__text"><h2 class="n-t-card">${done ? '오늘 연습을 마쳤어요' : TITLE}</h2><p class="n-t-body n-c-sub">${done ? `${done.count}문제 중 ${done.count - done.wrong}문제를 맞혔어요.` : LINE}</p></div>
        ${done ? `<span class="nt-today__done" aria-hidden="true">${nIcon('check')}</span>` : ''}
      </div>
      <div class="nt-today__sounds">${soundRow(TODAY.pair[0], 'blue')}${soundRow(TODAY.pair[1], 'point')}</div>
      ${start}
    </section>
    <section class="nt-week"><div class="nt-line"><h2 class="n-t-body-b">이번 주에 ${count}일 했어요</h2><span class="n-t-sub n-c-sub">${count >= USER.goalDays ? '목표를 채웠어요' : `목표 ${USER.goalDays}일`}</span></div>${nWeek(days)}</section>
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
  preload(TODAY.pair);
  const onClick = (e) => {
    const row = e.target.closest('.nt-sound');
    if (row) { say(row.dataset.syl); return; }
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
