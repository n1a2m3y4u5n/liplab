// 단계 고르기 안쪽 화면 — 연습 탭(#/practice/stages?t=listen)·놀이 탭(#/play/stages?g=quiz)이 같이 쓴다.
// 틀은 이번 주 랭킹전 입구(rank-entry.js)와 같다: 옆 메뉴 없는 전체 화면, 왼쪽 연한 파란 판에 큰 이름과 1~6단계 계단 막대
// (낮은 단계 → 높은 단계로 높아짐, 지금 단계는 진한 막대 위 얼굴), 오른쪽 흰 판에 고른 단계 이름·소주제 칩·안내 두 줄·시작 단추.
// 듣기는 '자동 섞기'가 기본(그 단계 소리 짝을 섞어 8문제). 칩으로 짝 하나만 고를 수도 있다. 보던 단계·짝은 주소(&n=4&p=L4-1)에 남는다.
// 상황 대화도 같은 '소주제 고르기' 칩: '자동 추천'(기본, 안 해 본 곳·덜 한 곳 위주) + 장소 칩 전부. 고른 장소는 주소(&pl=hospital)에 남는다.
import { nButton, nPick, nIcon, esc } from '../nd.js';
import { haptic } from '../motion.js';
import { THEMES, GAMES, rememberPick, ladderOf, ROWS6, listenLessons, wrongItems, passLine, mapOf } from '../curriculum.js';
import { pairDone } from '../learner.js';
import { stageInfo, stageArt, autoPlace, talkPlaces } from './curr-parts.js';
import { playStart, nRules, ME_HEAD } from './nd-play-parts.js';
import { pinPair } from '../learner.js';
import { applyLearning, migrateReview } from '../learn-store.js';
import { picOf } from './play-hub.js';

export const nd = true;
export const layout = 'focus';

let st = null;
/** 옛 유형 단계(n) → 지도 칸 id. 0 = 단계 없이 들어왔을 때 */
const TO_MAP = {
  lips: { 0: 's4.lips', 1: 's2.lips', 2: 's4.lips', 3: 's5.lips' },
  speak: { 0: 's1.speak', 1: 's1.speak', 2: 's1.speak', 3: 's1.speak', 4: 's2.speak', 5: 's5.speak' },
};
/** 듣기 n단계 통과 = 지도의 그 단계 듣기 칸(① 소리 구별·③ 소리만 듣기 중 열린 칸)이 모두 통과 */
const listenRowPassed = (map, n) => map.rows[n - 1].cells.filter((x) => x.src[0]?.from === 'listen').every((x) => x.state === 'passed');
const isPlay = (ctx) => String(ctx?.route?.path || '').startsWith('/play');


/** 왼쪽 계단 막대: 단계마다 하나, 누르면 그 단계를 고른다 */
function stairs(lad, on, listen = false, map = null) {
  const me = map ? map.curRow : lad.learning ? lad.start : lad.here;
  const passed = (s) => (map ? listenRowPassed(map, s.n) : s.state === 'passed');
  const N = lad.stages.length;
  return `<div class="npl-stairs is-league nst-stairs${N > 5 ? ' is-many' : ''}" role="group" aria-label="단계 고르기">${lad.stages.map((s, i) => {
    const isMe = s.n === me; const rec = listen ? passed(s) : s.n === lad.rec; // 듣기: 파란 막대 = 통과한 단계(피그마 stage-*)
    const tag = [isMe ? (lad.learning && !map ? '시작 위치' : '지금 여기') : '', rec && !listen ? '추천' : '', s.ready ? '' : '곧 열려요'].filter(Boolean).join(', ');
    return `<button type="button" class="npl-stair${isMe ? ' is-me' : ''}${rec && !isMe ? ' is-rec' : ''}${listen && passed(s) ? ' is-passed' : ''}${s.n === on ? ' is-on' : ''}${s.ready ? '' : ' is-soon'}" style="--s:${N > 1 ? ((i * 4) / (N - 1)).toFixed(3) : 0}" data-stage="${s.n}" aria-pressed="${s.n === on}" aria-label="${esc(`${s.n}단계 ${listen ? ROWS6[s.n - 1].name : s.name}${listen && passed(s) ? ', 통과' : ''}${tag ? `, ${tag}` : ''}`)}">${isMe ? `<span class="npl-stair__me">${ME_HEAD}</span>` : ''}<span class="npl-stair__body"><strong class="nst-stair__n n-num">${s.n}</strong>${listen && passed(s) ? `<span class="nst-stair__ok" aria-hidden="true">${nIcon('check')}</span>` : ''}<span class="npl-stair__foot"><span class="npl-stair__name">${esc(listen ? ROWS6[s.n - 1].name : s.name)}</span></span></span></button>`;
  }).join('')}</div>`;
}

function html() {
  const lad = ladderOf(st.key);
  const def = st.play ? GAMES[st.key] : THEMES[st.key];
  let map = null; if (st.key === 'listen') { try { map = mapOf(); } catch { map = null; } }
  const on = st.open && lad.stages[st.open - 1] ? st.open : map ? map.curRow : lad.rec; // 듣기는 지도의 지금 단계
  // 상황 대화: 칩으로 고른 장소, 아니면 자동 추천 장소(시작 주소에만 쓰고 단추 글엔 장소 이름을 넣지 않는다)
  const chosen = st.key === 'talk' && st.pick !== 'auto' ? talkPlaces().find((p) => p.id === st.pick) : null;
  const place = st.key === 'talk' ? (chosen || st.place) : null;
  const info = stageInfo(st.key, on, { pair: st.pair, place, lad });
  if (st.key === 'talk' && !chosen && info.s.ready) info.label = `${info.s.name} 시작`;
  const { s } = info;
  const listen = st.key === 'listen';
  let pos = lad.learning ? '내 단계 찾는 중' : lad.here ? `지금 ${lad.here}단계, 모두 ${lad.total}단계` : `${lad.total}단계 모두 익혔어요`;
  if (map) pos = map.cur ? `${map.curRow}단계 하는 중` : '모든 단계를 통과했어요';
  const why = on === lad.rec ? lad.why : '';
  // 듣기: 과 고르기(번호 붙은 소리 짝 + 자동 섞기 · 틀린 것만)
  const lessons = listen ? listenLessons(on) : [];
  const wrongN = listen ? wrongItems(on).length : 0;
  const wrong = listen && st.pair === 'wrong' && wrongN > 0;
  if (wrong) { info.href = `#/practice/listen?wrong=${on}`; info.label = `틀린 것만 ${wrongN}문제 시작`; info.mix = false; info.lp = null; }
  else if (listen && info.lp) { const l = lessons.find((x) => x.p.id === info.lp.id); if (l) info.label = `${l.label} 시작`; }
  else if (listen && info.mix) info.label = '자동 섞기 시작';
  // 가운데: 듣기는 소주제 칩, 상황 대화는 자동으로 고른 장소, 나머지는 단계 그림
  let mid;
  if (st.key === 'talk') {
    mid = `<div class="nst-art is-talk">${stageArt(st.key, on, { lad, place: chosen ? place : null })}</div><div><h2 class="npl-label">소주제 고르기</h2>${nPick({ id: 'nst-place', cls: 'npl-games nst-pairs', label: '소주제 고르기', value: chosen ? chosen.id : 'auto', options: [{ value: 'auto', label: '자동 추천' }, ...talkPlaces().map((p) => ({ value: p.id, label: p.name }))] })}</div>`;
  } else if (listen && lessons.length) {
    const opt = (v, label, on2, extra = '', dis = false) => `<button type="button" class="n-pick__opt nst-lesson" data-lesson="${v}" aria-pressed="${on2}"${dis ? ' disabled' : ''}>${extra}<span>${esc(label)}</span></button>`;
    const cur = wrong ? 'wrong' : info.mix ? 'mix' : info.lp?.id;
    mid = `<div><h2 class="npl-label">과 고르기</h2><div class="npl-games nst-pairs nst-lessons" role="group" aria-label="과 고르기">${lessons.map((l) => { const done = pairDone(l.p.id); return opt(l.p.id, l.label, cur === l.p.id, done ? `<span class="nst-lesson__ok" aria-hidden="true">${nIcon('check')}</span>` : ''); }).join('')}${lessons.length > 1 ? opt('mix', '자동 섞기', cur === 'mix') : ''}${opt('wrong', wrongN ? `틀린 것만 ${wrongN}` : '틀린 것만', cur === 'wrong', '', !wrongN)}</div></div>`;
  } else if (info.pairs.length) {
    mid = `<div><h2 class="npl-label">소주제 고르기</h2>${nPick({ id: 'nst-pair', cls: 'npl-games nst-pairs', label: '소주제 고르기', value: info.mix ? 'mix' : info.lp?.id, options: [{ value: 'mix', label: '자동 섞기' }, ...info.pairs.map((p) => ({ value: p.id, label: p.set.join('·') }))] })}</div>`;
  } else {
    mid = `<div class="nst-art">${stageArt(st.key, on, { lad, place: st.place, gamePic: st.gamePic, mix: info.mix, lp: info.lp })}</div>`;
  }
  let rules;
  if (listen) { const cell = map?.rows[on - 1].cells.find((x) => x.c === (info.lp || wrong ? 1 : 3) && x.src[0]?.from === 'listen') || map?.rows[on - 1].cells[0]; rules = [passLine(cell), '어느 단계든 눌러서 바로 할 수 있어요']; }
  else if (st.key === 'talk') rules = [s.line, chosen ? `${chosen.name}에서 나누는 대화예요` : '안 해 본 곳·덜 한 곳 위주로 골라요'];
  else rules = [s.line, why];
  rules = rules.filter(Boolean).slice(0, 2);
  const go = s.ready
    ? nButton({ label: info.label, kind: 'main', href: info.href, attrs: { 'data-go': on } })
    : nButton({ label: '곧 열려요', kind: 'main', disabled: true });
  const second = `<a class="n-btn" href="#/records">기록 보기</a>`;
  return playStart({
    title: def.name, exit: st.back, h: 374, ht: 660, cls: 'npl-rankin nst-rk',
    topSide: `<span class="npl-onlyphone n-t-body-b">${esc(pos)}</span>`,
    under: `<p class="npl-days npl-notphone n-t-body">${esc(pos)}</p>`,
    art: stairs(lad, on, listen, map),
    parts: [
      `<h2 class="npl-first nst-title n-t-title">${esc(s.name)}</h2>`,
      mid,
      `<div class="npl-go">${nRules(rules)}<div class="npl-acts is-lean">${go}${second}</div></div>`,
    ],
  });
}

export function render(ctx) {
  const play = isPlay(ctx);
  const key = ctx?.query?.get(play ? 'g' : 't');
  const def = play ? GAMES[key] : THEMES[key];
  if (!def) { st = { bad: play ? '#/play' : '#/practice' }; return '<div class="n-page"></div>'; }
  // CURR6: 독화·말하기 단계 화면은 내 길 지도(6단계 × 4칸)와 겹쳐 지도의 해당 칸으로 보낸다(예전 주소·링크는 그대로 동작).
  // 듣기(소주제 칩·자동 섞기)와 상황 대화(장소 고르기)는 지도에 없는 고르기라 이 화면을 그대로 쓴다.
  if (!play && TO_MAP[key]) { const n = Number(ctx.query.get('n')); st = { bad: `#/practice/map?c=${TO_MAP[key][n] || TO_MAP[key][0]}` }; return '<div class="n-page"></div>'; }
  if (!play) { migrateReview(); applyLearning(); }
  st = {
    key, play, back: play ? '#/play' : '#/practice',
    open: Number(ctx.query.get('n')) || null,
    pair: key === 'listen' ? ctx.query.get('p') : null,
    place: key === 'talk' ? autoPlace() : null,
    pick: key === 'talk' && talkPlaces().some((p) => p.id === ctx.query.get('pl')) ? ctx.query.get('pl') : 'auto',
    gamePic: play ? picOf(key) : '',
  };
  return `<div id="nst-slot">${html()}</div>`;
}

/** 보던 단계·고른 짝을 주소에 남긴다(화면을 다시 그리지 않게 replaceState) */
function markUrl() {
  const base = st.play ? `#/play/stages?g=${st.key}` : `#/practice/stages?t=${st.key}`;
  const p = st.key === 'listen' && st.pair && st.pair !== 'mix' && st.pair !== 'wrong' ? `&p=${st.pair}` : st.key === 'talk' && st.pick !== 'auto' ? `&pl=${st.pick}` : '';
  if (!location.hash.startsWith(base.split('?')[0])) return;
  try { history.replaceState(history.state, '', `${base}${st.open > 0 ? `&n=${st.open}` : ''}${p}`); } catch { /* 막힌 환경 */ }
}

export function mount(root) {
  if (st?.bad) { location.replace(st.bad); return () => {}; }
  rememberPick(st.play ? 'play' : 'practice', st.key);
  const slot = root.querySelector('#nst-slot');
  const redraw = (focusSel) => { slot.innerHTML = html(); markUrl(); if (focusSel) slot.querySelector(focusSel)?.focus({ preventScroll: true }); };
  const onClick = (e) => {
    const bar = e.target.closest('.nst-stairs [data-stage]');
    if (bar) { st.open = Number(bar.dataset.stage); haptic('select'); redraw(`.nst-stairs [data-stage="${st.open}"]`); return; }
    const les = e.target.closest('[data-lesson]');
    if (les && !les.disabled) { st.pair = les.dataset.lesson; haptic('select'); redraw(`[data-lesson="${st.pair}"]`); return; }
    const go = e.target.closest('[data-go]');
    // 내가 칩으로 고른 짝은 추천보다 앞선다(24시간, 예전 듣기 단원 화면과 같은 규칙)
    if (go && st.key === 'listen' && st.pair && st.pair !== 'mix' && st.pair !== 'wrong' && !(go.getAttribute('href') || '').includes('mix=')) pinPair(st.pair);
  };
  const onPick = (e) => {
    if (e.target.closest('#nst-place')) { st.pick = e.detail.value; haptic('select'); redraw(`#nst-place [data-value="${st.pick}"]`); return; }
    if (!e.target.closest('#nst-pair')) return;
    st.pair = e.detail.value; haptic('select');
    redraw(`#nst-pair [data-value="${st.pair}"]`);
  };
  slot.addEventListener('click', onClick);
  slot.addEventListener('n-pick', onPick);
  return () => { slot.removeEventListener('click', onClick); slot.removeEventListener('n-pick', onPick); };
}
