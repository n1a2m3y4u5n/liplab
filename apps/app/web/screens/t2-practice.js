// T2 · 연습 첫 화면 — 피그마 23:6·23:103·23:204(practice2-phone·pc).
// '연습' 아래 굵은 'N단계 이름'(누르면 내 길 지도) + 오른쪽 '단계 바꾸기 ›' → ①②③④ 큰 그림 칸 4개(지금 칸 표시·통과 체크)
// → 소제목 '언제든' → 틀린 것 복습(개수 배지)·상황 대화(단계와 상관없음). 칸을 누르면 그 칸 연습이 바로 시작된다(잠금 없음).
// 단계는 지도(#/practice/map?pick=1)에서 칸·단계를 골라 정한다(POLISH1: 예전 6칸 단계 줄은 뺌). 고른 단계는 이 기기에 남고,
// 지금 단계(curRow)가 바뀌면(새로 통과) 다시 지금 단계로 돌아온다. 주소 #/practice?s=4 도 그대로 받는다.
// 예전 주소(#/practice?t=listen&n=4)는 단계 화면(stage-page.js)으로 돌려보낸다.
import { nHead, esc } from '../nd.js';
import { practiceArt } from './nd-practice-art.js';
import { applyLearning, migrateReview } from '../learn-store.js';
import { THEMES } from '../curriculum.js';
import { reviewStore, syncReview } from '../review-store.js';
import { reducedMotion } from '../motion.js';
import { loadMap, hrefOf, stateBadge, STATE_SR, SOUND_ONLY_ART, practiceMotion } from './path-parts.js';

const PIN_KEY = 'liplab.practice.stage';
/** 지도에서 고른 단계(지금 단계가 그대로일 때만 유효) */
export function pinnedStage(curRow) { try { const v = JSON.parse(localStorage.getItem(PIN_KEY) || 'null'); return v && v.cur === curRow && v.s >= 1 && v.s <= 6 ? v.s : 0; } catch { return 0; } }
export function pinStage(s, curRow) { try { localStorage.setItem(PIN_KEY, JSON.stringify({ s, cur: curRow })); } catch { /* 이번 화면만 */ } }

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
  return `<nav class="npa-grid" aria-label="${esc(`${row.n}단계 ${row.name} 연습`)}">${row.cells.map(tile).join('')}<h2 class="npa-sub" style="grid-area:hd">언제든</h2>${review}${talk}</nav>`;
}

function stageHead(map, on) {
  const r = map.rows[on - 1]; const to = `#/practice/map?pick=1&r=${on}`;
  return `<div class="npa-stage"><a class="npa-stage__h" href="${to}"><h2>${r.n}단계 ${esc(r.name)}</h2></a><a class="npa-more" href="${to}" aria-label="단계 바꾸기, 지금 ${r.n}단계 ${esc(r.name)}">단계 바꾸기<span aria-hidden="true"> ›</span></a></div>`;
}

let st = null;
let moveTo = null;
const body = () => `${stageHead(st.map, st.on)}${grid(st.map, st.on)}`;

export function render(ctx) {
  const t = ctx?.query?.get('t');
  moveTo = t && THEMES[t] ? `#/practice/stages?${ctx.query.toString()}` : null;
  if (moveTo) return '<div class="n-page"></div>';
  migrateReview();
  applyLearning();
  const map = loadMap();
  const s = Number(ctx?.query?.get('s'));
  if (s >= 1 && s <= 6) pinStage(s, map.curRow);
  st = { map, on: s >= 1 && s <= 6 ? s : pinnedStage(map.curRow) || map.curRow };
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
