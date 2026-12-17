// T2 · 연습 첫 화면 — 피그마 23:6·23:103·23:204(practice5-phone·pc, CURR7).
// 제목 '연습' 하나 아래 타일 5개(듣기·입 모양·말해 보기 — 지금 단계 기준 통과 체크 — 그리고 틀린 것 복습(개수 배지)·상황 대화)가
// 화면을 꽉 채운다. 폰·태블릿 세로: 1줄 듣기(가로 꽉) / 2줄 입 모양·말해 보기 / 3줄 복습·상황 대화. 1024 이상 가로: 위 3칸 + 아래 2칸.
// 소제목·타일 이름 앞 번호 없음(PRACT4). 이 화면에는 단계를 고르는 것이 없다(PRACT3). 칸을 누르면 그 연습의 단계 화면
// (#/practice/stages?c=1|2|4, stage-page.js)이 지금 단계가 고른 상태로 열리고, 그 안의 계단(1~6)에서 단계를 바꾼다.
// 예전 주소(#/practice?t=listen&n=4)는 단계 화면으로 돌려보낸다. 예전 #/practice?s=N 은 받기만 하고 무시한다.
import { nHead, esc } from '../nd.js';
import { practiceArt } from './nd-practice-art.js';
import { applyLearning, migrateReview } from '../learn-store.js';
import { THEMES, colParam } from '../curriculum.js';
import { reviewStore, syncReview } from '../review-store.js';
import { reducedMotion } from '../motion.js';
import { loadMap, stateBadge, STATE_SR, practiceMotion } from './path-parts.js';

/** 칸(화면 순서 1 듣기 · 2 입 모양 · 3 말해 보기) → 그 연습의 단계 화면. 들어올 때마다 지금 단계로 시작한다 */
export const colHref = (c) => `#/practice/stages?c=${colParam(c)}`;

export const nd = true;

const ART = { listen: () => practiceArt('listen'), lips: () => practiceArt('lips'), speak: () => practiceArt('speak') };
const fit = (svg, par = 'xMidYMid') => svg.replace('<svg class="np-art"', `<svg class="np-art" preserveAspectRatio="${par} meet"`);

function tile(cell) {
  const name = cell.short; // 듣기 · 입 모양 · 말해 보기
  const sr = `${cell.n}단계 ${cell.row} ${cell.name}${STATE_SR[cell.state] ? `, ${STATE_SR[cell.state]}` : ''}`;
  const body = `<span class="npl-cell__pic" aria-hidden="true">${fit(ART[cell.col]())}</span><span class="npa-foot"><span class="npl-cell__name">${esc(name)}</span>${stateBadge(cell)}</span>`;
  const cls = `npl-cell npa-tile is-${cell.state}`;
  // 해당 없음·곧 열려요 칸도 누르면 그 연습의 단계 화면(안에서 다른 단계를 고를 수 있다)
  return `<a class="${cls}" href="${colHref(cell.c)}" style="grid-area:c${cell.c}" data-cell="${cell.id}" data-col="${cell.c}" aria-label="${esc(`${sr}, 단계 고르고 시작`)}">${body}</a>`;
}

function reviewCount() { try { return reviewStore().counts('open').all; } catch { return 0; } }
const reviewLabel = (n) => `틀린 것 복습${n ? `, ${n}개` : ''}`;
const reviewPill = (n) => (n ? `<span class="npa-pill is-red n-num">${n}개</span>` : '');
/* 복습 목록은 화면을 그린 뒤에 바뀔 수 있다(서버에서 받아 옴·기록 옮기기). 바뀌면 배지만 고친다(폰·PC 같음, 0개면 배지 없음) */
function paintReview(host) {
  const a = host.querySelector('[data-review]'); if (!a) return;
  const n = reviewCount(); const foot = a.querySelector('.npa-foot');
  foot.querySelector('.npa-pill')?.remove();
  if (n) foot.insertAdjacentHTML('beforeend', reviewPill(n));
  a.setAttribute('aria-label', reviewLabel(n));
}
let synced = false; // 앱을 켜고 처음 연습 탭에 올 때 한 번만 서버 복습 목록을 받아 온다(다른 기기에서 쌓인 것)

function grid(map, on) {
  const row = map.rows[on - 1];
  const n = reviewCount();
  const review = `<a class="npl-cell npa-tile is-wide" href="#/practice/review" style="grid-area:rv" data-review aria-label="${esc(reviewLabel(n))}"><span class="npl-cell__pic" aria-hidden="true">${fit(practiceArt('review'))}</span><span class="npa-foot"><span class="npl-cell__name">틀린 것 복습</span>${reviewPill(n)}</span></a>`;
  const talk = `<a class="npl-cell npa-tile is-wide" href="#/practice/stages?t=talk" style="grid-area:tk" aria-label="상황 대화, 6단계"><span class="npl-cell__pic" aria-hidden="true">${fit(practiceArt(THEMES.talk.art))}</span><span class="npa-foot"><span class="npl-cell__name">상황 대화</span><span class="npa-pill is-line">6단계</span></span></a>`;
  return `<nav class="npa-grid" aria-label="${esc(`연습, 지금 ${row.n}단계 ${row.name}`)}">${row.cells.map(tile).join('')}${review}${talk}</nav>`;
}

let st = null;
let moveTo = null;
const body = () => grid(st.map, st.on);

export function render(ctx) {
  const t = ctx?.query?.get('t');
  moveTo = t && THEMES[t] ? `#/practice/stages?${ctx.query.toString()}` : null;
  if (moveTo) return '<div class="n-page"></div>';
  migrateReview();
  applyLearning();
  const map = loadMap();
  st = { map, on: map.curRow }; // 타일은 언제나 지금 단계 기준(단계 고르기는 각 연습 안에서)
  return `<div class="n-page npl-hubpage npa-page">
    ${nHead({ title: '연습' })}
    <div class="npa-body" id="npa-body">${body()}</div>
  </div>`;
}

export function mount(root) {
  if (moveTo) { location.replace(moveTo); return () => {}; }
  const host = root.querySelector('#npa-body');
  try { practiceMotion(host, reducedMotion()); } catch { /* 모션 없이 계속 */ }
  let off = () => {};
  try { off = reviewStore().subscribe(() => paintReview(host)); } catch { /* 계속 */ }
  if (!synced) { synced = true; syncReview().then(() => paintReview(host)).catch(() => {}); }
  paintReview(host);
  return () => { off(); };
}
