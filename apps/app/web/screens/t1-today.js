// T1 · 오늘 (피그마 '오늘' 페이지 확정 화면)
// 오늘 연습 하나를 크게, 옆에 더 하고 싶을 때 다섯 줄, 아래에 이번 주와 소리 지도 선명도.
// 상황: 보통 · 기록이 없을 때(?state=empty) · 인터넷이 끊겼을 때(?state=offline) · 오늘 연습을 마쳤을 때(?state=done)
import { nHead, nButton, nRow, nWeek, nGauge, nSoundWave, nIcon, esc } from '../nd.js';
import { USER, TODAY, OPEN_METRICS } from '../data.js';
import { getSeason, loadProgress, isEpisodeDone } from './story-data.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { applyLearning, sessionToday } from '../learn-store.js';
import { isExhibit } from '../exhibit.js';
import { startHref } from '../learner.js';

export const nd = true;

const TITLE = 'ㅅ과 ㅈ 듣기';
const LINE = '비슷하게 들리는 두 소리를 골라요.';

function nextEpisode() {
  const prog = loadProgress();
  const season = getSeason(prog.lastSeason || 1);
  return { season, ep: season.episodes.find((e) => !isEpisodeDone(season.n, e.n)) || season.episodes[season.episodes.length - 1] };
}

function moreRows(state) {
  if (state === 'offline') {
    return [
      { icon: 'cards', label: '대화 카드 꺼내기', href: '#/cards' },
      { icon: 'talk', label: '마주 보고 글로 말하기', href: '#/cards/across' },
    ];
  }
  const { season, ep } = nextEpisode();
  const lips = { icon: 'lips', label: '입 모양 보기', note: '3분', href: '#/practice/lipread' };
  const talk = { icon: 'talk', label: '병원에서 말하기', note: '5분', href: '#/practice/situation?place=hospital' };
  const story = { icon: 'start', label: state === 'empty' ? '이야기 1화 보기' : `이야기 ${ep.n}화 이어 보기`, note: '5분', href: state === 'empty' ? '#/story/intro?s=1&ep=1' : `#/story/intro?s=${season.n}&ep=${ep.n}` };
  const twenty = { icon: 'play', label: '스무고개', note: '5분', href: '#/play/twenty' };
  // 전시 모드: 이야기(스토리)는 다시 설계 전까지 숨김(사장님 12-10)
  const rows = state === 'empty' ? [lips, talk, story, twenty, { icon: 'cards', label: '대화 카드 써 보기', note: '1분', href: '#/cards' }]
    : [{ icon: 'listen', label: '헷갈린 소리 다시 듣기', note: '3분', href: '#/practice/review' }, lips, talk, story, twenty];
  return isExhibit() ? rows.filter((r) => r !== story) : rows;
}

// 이름은 보이는 글자에서 나온다(보이는 글자와 이름이 어긋나지 않게). 소리 모양·자모 이름표는 그림이라 읽지 않는다
const soundRow = (syl, tone) => `<button type="button" class="nt-sound" data-syl="${esc(syl)}"><span class="nt-sound__syl n-t-practice">${esc(syl)}</span><span class="sr-only"> 듣기</span>${nSoundWave({ syl, tone, names: true }).replace(/ role="img" aria-label="[^"]*"/, ' aria-hidden="true"')}</button>`;

function body(state) {
  const done = state === 'done' ? (sessionToday('listen') ?? { count: 12, wrong: 2 }) : null;
  const empty = state === 'empty';
  const days = empty ? USER.week.map((d) => ({ ...d, state: d.state === 'done' ? 'none' : d.state })) : USER.week;
  const count = empty ? 0 : USER.weekDays;
  const on = Math.round(OPEN_METRICS.clarity / 5);
  const start = state === 'offline'
    ? nButton({ label: '인터넷이 연결되면 시작해요', kind: 'main', block: true, disabled: true })
    : nButton({ label: done ? '한 번 더 연습' : empty ? '첫 연습 5분 시작' : '5분 연습 시작', kind: done ? 'white' : 'main', block: true, href: startHref() });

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
    <section class="nt-more"><h2 class="nt-more__title">${state === 'offline' ? '인터넷 없이 할 수 있어요' : '더 하고 싶을 때'}</h2><div class="n-rows">${moreRows(state).map(nRow).join('')}</div></section>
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
