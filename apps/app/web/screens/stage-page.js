// 단계 고르기 안쪽 화면 — 연습 탭(#/practice/stages?t=listen)·놀이 탭(#/play/stages?g=quiz)이 같이 쓴다.
// 큰 칸을 누르면 이 화면으로 들어온다(뒤로 가기 = 탭으로). 예전 '듣기 단원' 안쪽 화면(피그마 '연습' 페이지)처럼 머리줄에 뒤로 단추.
// PC·태블릿은 왼쪽 1~6 단계 목록(지금 여기·추천), 오른쪽 고른 단계(그림·한 줄·시작). 폰은 목록이 위, 고른 단계가 아래.
// 듣기는 시작하면 그 단계 소리 짝을 자동으로 섞어 낸다(기본). 소리 짝을 직접 고르는 칩은 '소주제 직접 고르기' 안에 작게.
// 보던 단계는 주소(&n=4)에 남아서 문제를 풀고 돌아와도 그대로다.
import { nHead } from '../nd.js';
import { THEMES, GAMES, rememberPick } from '../curriculum.js';
import { currPanel, bindCurr, autoPlace } from './curr-parts.js';
import { pinPair } from '../learner.js';
import { applyLearning, migrateReview } from '../learn-store.js';
import { picOf } from './play-hub.js';

export const nd = true;

let st = null;
const isPlay = (ctx) => String(ctx?.route?.path || '').startsWith('/play');

export function render(ctx) {
  const play = isPlay(ctx);
  const key = ctx?.query?.get(play ? 'g' : 't');
  const def = play ? GAMES[key] : THEMES[key];
  if (!def) { st = { bad: play ? '#/play' : '#/practice' }; return '<div class="n-page"></div>'; }
  if (!play) { migrateReview(); applyLearning(); }
  st = {
    key, play, back: play ? '#/play' : '#/practice',
    open: Number(ctx.query.get('n')) || null,
    pair: key === 'listen' ? ctx.query.get('p') : null,
    place: key === 'talk' ? autoPlace() : null,
    gamePic: play ? picOf(key) : '',
  };
  return `<div class="n-page nst-page">
    ${nHead({ title: def.name, back: st.back })}
    <div class="nst" id="nst">${draw()}</div>
  </div>`;
}

const draw = () => currPanel({ key: st.key, open: st.open, place: st.place, pair: st.pair, gamePic: st.gamePic, uid: 'nst', split: true, bare: true });

/** 보던 단계·고른 짝을 주소에 남긴다(화면을 다시 그리지 않게 replaceState) */
function markUrl() {
  const base = st.play ? `#/play/stages?g=${st.key}` : `#/practice/stages?t=${st.key}`;
  const p = st.key === 'listen' && st.pair && st.pair !== 'mix' ? `&p=${st.pair}` : '';
  const url = `${base}${st.open > 0 ? `&n=${st.open}` : ''}${p}`;
  if (!location.hash.startsWith(base.split('?')[0])) return;
  try { history.replaceState(history.state, '', url); } catch { /* 막힌 환경 */ }
}

export function mount(root) {
  if (st?.bad) { location.replace(st.bad); return () => {}; }
  rememberPick(st.play ? 'play' : 'practice', st.key);
  const host = root.querySelector('#nst');
  const off = bindCurr(host, {
    get: () => st,
    set: (next) => { st = { ...st, ...next }; host.innerHTML = draw(); markUrl(); },
    // 내가 칩으로 고른 짝은 추천보다 앞선다(24시간, 예전 듣기 단원 화면과 같은 규칙)
    onGo: (s, n, href) => { if (s.key === 'listen' && s.pair && !href.includes('mix=')) pinPair(s.pair); },
  });
  // 폰: 단계 목록 아래에 고른 단계가 있으니, 줄을 누르면 시작 단추까지 보이게 내려 준다
  const narrow = window.matchMedia('(max-width: 767.98px)');
  const onRow = (e) => {
    if (!narrow.matches || !e.target.closest('.ncu-row__btn')) return;
    const go = host.querySelector('.ncu-pane .ncu-go');
    go?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  host.addEventListener('click', onRow);
  return () => { off(); host.removeEventListener('click', onRow); };
}
