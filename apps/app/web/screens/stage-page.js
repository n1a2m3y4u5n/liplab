// 단계 고르기 안쪽 화면 — 연습 탭 듣기·입 모양·말해 보기(#/practice/stages?c=1|2|4, cell-stage.js)·상황 대화(?t=talk)·놀이 탭(#/play/stages?g=quiz)이 같이 쓴다.
// CURR7: 옛 듣기 화면 주소(?t=listen, &mix, 알림·숙제 링크)와 옛 ③ 소리만(?c=3)은 듣기 화면(?c=1)으로 — ?c=3·&mix 는 '섞어서'를 고른 채.
// PRACT3: 단계는 연습 탭이 아니라 이 화면 안의 계단에서 고른다. 계단을 누르면 선택 테두리가 옮겨 가고 아래 내용이 교차 전환(200ms, 움직임 줄이기면 없음).
// 틀은 이번 주 랭킹전 입구(rank-entry.js)와 같다: 옆 메뉴 없는 전체 화면, 왼쪽 연한 파란 판에 큰 이름과 1~6단계 계단 막대
// (낮은 단계 → 높은 단계로 높아짐, 지금 단계는 진한 막대 위 얼굴), 오른쪽 흰 판에 고른 단계 이름·소주제 칩·안내 두 줄·시작 단추.
// 듣기는 '자동 섞기'가 기본(그 단계 소리 짝을 섞어 8문제). 칩으로 짝 하나만 고를 수도 있다. 보던 단계·짝은 주소(&n=4&p=L4-1)에 남는다.
// 상황 대화도 같은 '소주제 고르기' 칩: '자동 추천'(기본, 안 해 본 곳·덜 한 곳 위주) + 장소 칩 전부. 고른 장소는 주소(&pl=hospital)에 남는다.
import { nButton, nPick, nIcon, esc } from '../nd.js';
import { haptic, reducedMotion } from '../motion.js';
import { cellStageHtml, wrongRow, jamo, jamoBtn } from './cell-stage.js';
import { THEMES, GAMES, rememberPick, ladderOf, ROWS6, listenLessons, wrongItems, passLine, mapOf, colOfParam, colParam } from '../curriculum.js';
import { pairDone } from '../learner.js';
import { stageInfo, stageArt, autoPlace, talkPlaces } from './curr-parts.js';
import { playStart, nRules, ME_HEAD } from './nd-play-parts.js';
import { pinPair } from '../learner.js';
import { applyLearning, migrateReview } from '../learn-store.js';
import { picOf } from './play-hub.js';

export const nd = true;
export const layout = 'focus';

let st = null;
/** 옛 유형 단계(n) → 칸 id(옛 주소 ?t=lips·speak&n= 를 ②·④ 단계 화면의 그 단계로). 0 = 단계 없이 들어왔을 때 */
const TO_CELL = {
  lips: { 0: 's4.lips', 1: 's2.lips', 2: 's4.lips', 3: 's5.lips' },
  speak: { 0: 's1.speak', 1: 's1.speak', 2: 's1.speak', 3: 's1.speak', 4: 's2.speak', 5: 's5.speak' },
};
/** 듣기 n단계 통과 = 지도의 그 단계 듣기 칸이 통과(옛 ?t=listen 화면용, CURR7 부터는 ?c=1 로 넘겨서 쓰지 않음) */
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
    const opt = (v, label, on2, extra = '', dis = false) => `<button type="button" class="n-pick__opt nst-lesson" data-lesson="${v}" aria-pressed="${on2}"${dis ? ' disabled' : ''}>${extra}<span>${jamo(esc(label))}</span></button>`;
    const cur = wrong ? 'wrong' : info.mix ? 'mix' : info.lp?.id;
    mid = `<div><h2 class="npl-label">과 고르기</h2><div class="npl-games nst-pairs nst-lessons" role="group" aria-label="과 고르기">${lessons.map((l) => { const done = pairDone(l.p.id); return opt(l.p.id, l.label, cur === l.p.id, done ? `<span class="nst-lesson__ok" aria-hidden="true">${nIcon('check')}</span>` : ''); }).join('')}${lessons.length > 1 ? opt('mix', '자동 섞기', cur === 'mix') : ''}</div>${wrongRow(wrongN, cur === 'wrong')}</div>`;
  } else if (info.pairs.length) {
    mid = `<div><h2 class="npl-label">소주제 고르기</h2>${nPick({ id: 'nst-pair', cls: 'npl-games nst-pairs', label: '소주제 고르기', value: info.mix ? 'mix' : info.lp?.id, options: [{ value: 'mix', label: '자동 섞기' }, ...info.pairs.map((p) => ({ value: p.id, label: p.set.join('·') }))] })}</div>`;
  } else {
    mid = `<div class="nst-art">${stageArt(st.key, on, { lad, place: st.place, gamePic: st.gamePic, mix: info.mix, lp: info.lp })}</div>`;
  }
  let rules;
  if (listen) { const cell = map?.rows[on - 1].cells[0]; rules = [passLine(cell)]; }
  else if (st.key === 'talk') rules = [s.line, chosen ? `${chosen.name}에서 나누는 대화예요` : '안 해 본 곳·덜 한 곳 위주로 골라요'];
  else rules = [s.line, why];
  rules = rules.filter(Boolean).slice(0, 2);
  const go = s.ready
    ? nButton({ label: info.label, kind: 'main', href: info.href, attrs: { 'data-go': on } })
    : nButton({ label: '곧 열려요', kind: 'main', disabled: true });
  const second = `<a class="n-btn" href="#/records">기록 보기</a>`;
  return playStart({
    title: def.name, exit: st.back, h: 374, ht: 660, cls: 'npl-rankin nst-rk',
    topSide: `<span class="nst-pos npl-onlyphone">${esc(pos)}</span>`,
    under: `<p class="nst-pos-row npl-notphone"><span class="nst-pos">${esc(pos)}</span></p>`,
    art: stairs(lad, on, listen, map),
    parts: [
      `<h2 class="npl-first nst-title n-t-title">${esc(s.name)}</h2>`,
      mid,
      `<div class="npl-go">${nRules(rules)}<div class="npl-acts is-lean">${jamoBtn(go)}${second}</div></div>`,
    ],
  });
}

/**
 * 연습 칸 단계 화면(?c=1 듣기 · ?c=2 입 모양 · ?c=4 말해 보기). 옛 주소도 받는다(colOfParam):
 *  ?c=3(옛 소리만) → 듣기 '섞어서', ?t=listen(&n·&p·&mix) → 듣기, ?t=lips·speak → 입 모양·말해 보기(CURR6 의 지도 넘김을 되돌림)
 */
export function cellState(ctx, play) {
  if (play) return null;
  const q = ctx?.query; const t = q?.get('t');
  const byC = colOfParam(q?.get('c'));
  let col = byC?.c || 0; let open = Number(q?.get('n')) || null; let pick = q?.get('p') || byC?.pick || '';
  if (!col && t === 'listen') { col = 1; if (q.has('mix')) pick = 'mix'; }
  else if (!col && TO_CELL[t]) { const id = TO_CELL[t][open || 0] || TO_CELL[t][0]; col = t === 'lips' ? 2 : 3; open = q.get('n') ? Number(id.slice(1, 2)) : null; }
  if (!col) return null;
  return { cell: true, col, open: open >= 1 && open <= 6 ? open : null, pick, back: '#/practice' };
}

export function render(ctx) {
  const play = isPlay(ctx);
  const cs = cellState(ctx, play);
  if (cs) { migrateReview(); applyLearning(); st = cs; return `<div id="nst-slot">${cellStageHtml(st).html}</div>`; }
  const key = ctx?.query?.get(play ? 'g' : 't');
  const def = play ? GAMES[key] : THEMES[key];
  if (!def) { st = { bad: play ? '#/play' : '#/practice' }; return '<div class="n-page"></div>'; }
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
  if (st.cell) {
    if (!location.hash.startsWith('#/practice/stages')) return;
    try { history.replaceState(history.state, '', `#/practice/stages?c=${colParam(st.col)}${st.open ? `&n=${st.open}` : ''}${st.pick ? `&p=${encodeURIComponent(st.pick)}` : ''}`); } catch { /* 막힌 환경 */ }
    return;
  }
  const base = st.play ? `#/play/stages?g=${st.key}` : `#/practice/stages?t=${st.key}`;
  const p = st.key === 'listen' && st.pair && st.pair !== 'mix' && st.pair !== 'wrong' ? `&p=${st.pair}` : st.key === 'talk' && st.pick !== 'auto' ? `&pl=${st.pick}` : '';
  if (!location.hash.startsWith(base.split('?')[0])) return;
  try { history.replaceState(history.state, '', `${base}${st.open > 0 ? `&n=${st.open}` : ''}${p}`); } catch { /* 막힌 환경 */ }
}

export function mount(root) {
  if (st?.bad) { location.replace(st.bad); return () => {}; }
  if (!st.cell) rememberPick(st.play ? 'play' : 'practice', st.key);
  if (st.cell) markUrl(); // 옛 주소(?c=3 · ?t=listen)로 왔으면 새 주소로 바꿔 둔다(뒤로·새로 고침에 새 화면 그대로)
  const slot = root.querySelector('#nst-slot');
  const paint = () => (st.cell ? cellStageHtml(st).html : html());
  const redraw = (focusSel) => { slot.innerHTML = paint(); markUrl(); showPicked(slot); if (focusSel) slot.querySelector(focusSel)?.focus({ preventScroll: true }); };
  showPicked(slot);
  /** 단계 바꾸기: 선택 테두리가 새 막대로 옮겨 가고(FLIP), 오른쪽(폰은 아래) 내용은 교차 전환 200ms */
  const switchStage = (n) => {
    const reduced = reducedMotion();
    const oldOn = slot.querySelector('.nst-stairs .npl-stair.is-on .npl-stair__body');
    const oldSide = slot.querySelector('.npl-start__side');
    const from = !reduced && oldOn ? oldOn.getBoundingClientRect() : null;
    const ghost = !reduced && oldSide ? stageGhost(oldSide) : null;
    st.open = n; if (st.cell) st.pick = '';
    redraw(`.nst-stairs [data-stage="${n}"]`);
    if (reduced) return;
    const side = slot.querySelector('.npl-start__side');
    side?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    if (ghost) { document.body.appendChild(ghost); const a = ghost.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }); if (a) a.onfinish = () => ghost.remove(); else ghost.remove(); }
    const now = slot.querySelector('.nst-stairs .npl-stair.is-on .npl-stair__body');
    if (from && now) ringMove(now, from);
  };
  const onClick = (e) => {
    const bar = e.target.closest('.nst-stairs [data-stage]') || e.target.closest('[data-jump]');
    if (bar) { e.preventDefault(); haptic('select'); switchStage(Number(bar.dataset.stage || bar.dataset.jump)); return; }
    const les = e.target.closest('[data-lesson]');
    if (les && !les.disabled && st.cell) { st.pick = les.dataset.lesson; haptic('select'); redraw(`[data-lesson="${CSS.escape(st.pick)}"]`); return; }
    if (les && !les.disabled) { st.pair = les.dataset.lesson; haptic('select'); redraw(`[data-lesson="${st.pair}"]`); return; }
    const go = e.target.closest('[data-go]');
    // 내가 칩으로 고른 짝은 추천보다 앞선다(24시간, 예전 듣기 단원 화면과 같은 규칙)
    if (go && st.cell && go.dataset.pin) pinPair(go.dataset.pin);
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

/** 폰에서 과 칩이 가로로 넘어갈 때(FIXB) 고른 칩이 보이게 칩 줄만 옆으로 민다(화면은 움직이지 않음) */
function showPicked(slot) {
  const on = slot.querySelector('.nst-lessons [aria-pressed="true"]'); const box = on?.parentElement;
  if (!box || box.scrollWidth <= box.clientWidth + 1) return;
  const a = on.getBoundingClientRect(); const b = box.getBoundingClientRect();
  if (a.left < b.left || a.right > b.right) box.scrollLeft += a.left - b.left - 20;
}
/** 바뀌기 전 오른쪽 판을 그 자리에 덮어 두는 복사본(교차 전환용, 누를 수 없음) */
function stageGhost(side) {
  const r = side.getBoundingClientRect(); if (!r.width || !r.height) return null;
  const g = side.cloneNode(true);
  g.removeAttribute('id'); g.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
  g.setAttribute('aria-hidden', 'true'); g.inert = true;
  const cs = getComputedStyle(side);
  Object.assign(g.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', zIndex: '5', pointerEvents: 'none', background: cs.backgroundColor === 'rgba(0, 0, 0, 0)' ? 'var(--n-screen, #fff)' : cs.backgroundColor, boxSizing: 'border-box', overflow: 'hidden' });
  return g;
}
/** 선택 테두리 옮기기: 새 막대 위에 같은 테두리를 띄워 옛 막대 자리에서 미끄러져 오게 한다(transform 만) */
function ringMove(to, from) {
  const r = to.getBoundingClientRect(); if (!r.width || !from.width) return;
  const ring = document.createElement('span'); ring.className = 'nst-ring'; ring.setAttribute('aria-hidden', 'true');
  Object.assign(ring.style, { borderRadius: getComputedStyle(to).borderRadius, position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, transformOrigin: '0 0', pointerEvents: 'none', zIndex: '6' });
  document.body.appendChild(ring);
  const dx = from.left - r.left; const dy = from.top - r.top; const sx = from.width / r.width; const sy = from.height / r.height;
  to.classList.add('is-ringing');
  const a = ring.animate?.([{ transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  const done = () => { ring.remove(); to.classList.remove('is-ringing'); };
  if (a) a.onfinish = done; else done();
}
