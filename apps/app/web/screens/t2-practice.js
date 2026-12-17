// T2 · 연습 첫 화면 — 피그마 '13 단계표·연습'의 연습 탭.
// 맨 위 '내 길 · N단계' 줄(6칸, 누르면 그 단계의 칸들로 바뀜) + 전체 지도 ›, 그 아래 ①②③④ 큰 그림 칸 4개(지금 칸 표시·통과 체크),
// 틀린 것 복습(개수 배지)·상황 대화. 칸을 누르면 그 칸 연습이 바로 시작된다(잠금 없음).
// 예전 주소(#/practice?t=listen&n=4)는 단계 화면(stage-page.js)으로 돌려보낸다. 보고 있는 단계는 주소(#/practice?s=4)에 남는다.
import { nHead, esc } from '../nd.js';
import { practiceArt } from './nd-practice-art.js';
import { applyLearning, migrateReview } from '../learn-store.js';
import { THEMES } from '../curriculum.js';
import { reviewStore } from '../review-store.js';
import { haptic, reducedMotion } from '../motion.js';
import { loadMap, rowChips, hrefOf, stateBadge, STATE_SR, SOUND_ONLY_ART, practiceMotion } from './path-parts.js';

export const nd = true;

const ART = { distinguish: () => practiceArt('listen'), lips: () => practiceArt('lips'), 'listen-only': () => SOUND_ONLY_ART, speak: () => practiceArt('speak') };
const fit = (svg, par = 'xMidYMid') => svg.replace('<svg class="np-art"', `<svg class="np-art" preserveAspectRatio="${par} meet"`);

function tile(cell) {
  const name = `${cell.mark} ${cell.short === '구별' ? '소리 구별' : cell.short === '말하기' ? '말해 보기' : cell.short}`;
  const sr = `${cell.n}단계 ${cell.row} ${cell.mark} ${cell.name}${STATE_SR[cell.state] ? `, ${STATE_SR[cell.state]}` : ''}`;
  const body = `<span class="npl-cell__pic" aria-hidden="true">${fit(ART[cell.col]())}</span><span class="npa-foot"><span class="npl-cell__name">${esc(name)}</span>${stateBadge(cell)}</span>`;
  const cls = `npl-cell npa-tile is-${cell.state}`;
  const area = `grid-area:c${cell.c}`;
  if (cell.status !== 'open') return `<div class="${cls}" style="${area}" role="img" aria-label="${esc(sr)}">${body}</div>`;
  return `<a class="${cls}" href="${esc(hrefOf(cell))}" style="${area}" data-cell="${cell.id}" aria-label="${esc(`${sr}, 시작`)}">${body}</a>`;
}

function reviewCount() { try { return reviewStore().counts('open').all; } catch { return 0; } }

function grid(map, on) {
  const row = map.rows[on - 1];
  const n = reviewCount();
  const review = `<a class="npl-cell npa-tile is-wide" href="#/practice/review" style="grid-area:rv" aria-label="${esc(`틀린 것 복습${n ? `, ${n}개` : ''}`)}"><span class="npl-cell__pic" aria-hidden="true">${fit(practiceArt('review'))}</span><span class="npa-foot"><span class="npl-cell__name">틀린 것 복습</span>${n ? `<span class="npa-pill is-red n-num">${n}개</span>` : ''}</span></a>`;
  const talk = `<a class="npl-cell npa-tile is-wide" href="#/practice/stages?t=talk" style="grid-area:tk" aria-label="상황 대화, 6단계"><span class="npl-cell__pic" aria-hidden="true">${fit(practiceArt(THEMES.talk.art))}</span><span class="npa-foot"><span class="npl-cell__name">상황 대화</span><span class="npa-pill is-line">6단계</span></span></a>`;
  return `<nav class="npa-grid" aria-label="${esc(`${row.n}단계 ${row.name} 연습`)}">${row.cells.map(tile).join('')}${review}${talk}</nav>`;
}

function pathCard(map, on) {
  const r = map.rows[on - 1];
  return `<section class="npa-path" aria-labelledby="npa-path-h">
    <div class="npa-path__top"><h2 class="npa-path__h" id="npa-path-h">내 길 · ${r.n}단계 ${esc(r.name)}</h2><a class="npa-more" href="#/practice/map${on !== map.curRow ? `?r=${on}` : ''}">전체 지도<span aria-hidden="true"> ›</span></a></div>
    ${rowChips(map, { on })}
  </section>`;
}

let st = null;
let moveTo = null;
const body = () => `${pathCard(st.map, st.on)}${grid(st.map, st.on)}`;

export function render(ctx) {
  const t = ctx?.query?.get('t');
  moveTo = t && THEMES[t] ? `#/practice/stages?${ctx.query.toString()}` : null;
  if (moveTo) return '<div class="n-page"></div>';
  migrateReview();
  applyLearning();
  const map = loadMap();
  const s = Number(ctx?.query?.get('s'));
  st = { map, on: s >= 1 && s <= 6 ? s : map.curRow };
  return `<div class="n-page npl-hubpage npa-page">
    ${nHead({ title: '연습' })}
    <div class="npa-body" id="npa-body">${body()}</div>
  </div>`;
}

export function mount(root) {
  if (moveTo) { location.replace(moveTo); return () => {}; }
  const host = root.querySelector('#npa-body');
  try { practiceMotion(host, reducedMotion()); } catch { /* 모션 없이 계속 */ }
  const onClick = (e) => {
    const chip = e.target.closest('[data-row]');
    if (!chip) return;
    st.on = Number(chip.dataset.row); haptic('select');
    host.innerHTML = body();
    try { practiceMotion(host, reducedMotion()); } catch { /* 계속 */ }
    try { history.replaceState(history.state, '', st.on === st.map.curRow ? '#/practice' : `#/practice?s=${st.on}`); } catch { /* 막힌 환경 */ }
    host.querySelector(`[data-row="${st.on}"]`)?.focus({ preventScroll: true });
  };
  host.addEventListener('click', onClick);
  return () => host.removeEventListener('click', onClick);
}
