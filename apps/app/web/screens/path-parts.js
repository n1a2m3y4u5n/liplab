// 내 길(6단계 × 3칸) 화면 부품 — 연습 탭(t2-practice.js)·내 길 지도(path-map.js)가 같이 쓰고, 오늘 탭 '내 길 줄'도 pathRow() 로 쓸 수 있다.
// 계산은 curriculum.js(mapOf·todayPlan), 여기는 그리기만.
import { esc, nIcon } from '../nd.js';
import { mapOf, migrateLegacy, notePasses, cellHref, confusedOf } from '../curriculum.js';

/** 지도 계산: 옛 단계 통과를 한 번 옮기고(기록은 그대로), 새로 통과한 칸을 날짜와 저장한 뒤 지도를 돌려준다 */
export function loadMap() {
  try { migrateLegacy(); } catch { /* 옮기지 못해도 지도는 보인다 */ }
  let map; try { map = mapOf(); } catch { map = mapOf({ events: [], rounds: [], passes: {} }); }
  try { notePasses(map); } catch { /* 저장 못 해도 계속 */ }
  return map;
}

/** 줄(단계) 상태: 통과 · 지금 · 그 밖 */
export const rowState = (map, r) => (r.passed ? 'passed' : r.n === map.curRow ? 'now' : 'open');
export const curCell = (map) => map.cells.find((x) => x.id === map.cur) || null;
/** 칸 시작 주소(듣기 칸은 가장 많이 헷갈린 짝부터, 없으면 섞어서) */
export function hrefOf(cell) {
  if (cell.c === 1 && cell.src[0]?.from === 'listen') {
    let pid = ''; try { pid = confusedOf(cell.n)[0]?.pid || ''; } catch { /* 기록 못 읽음 */ }
    return cellHref(cell, { pid });
  }
  return cellHref(cell);
}

/**
 * 단계 6칸 줄(1 소리 … 6 대화). 통과한 단계는 파랑, 지금 단계는 진한 남색, 나머지는 흰 칸.
 * on: 보고 있는 단계(지금 단계와 다르면 파란 테두리), link: 칸마다 지도로 가는 링크(오늘 탭용)
 */
export function rowChips(map, { on = map.curRow, link = false } = {}) {
  return `<div class="npa-chips" role="group" aria-label="단계 고르기">${map.rows.map((r) => {
    const s = rowState(map, r);
    const word = s === 'passed' ? ', 통과' : s === 'now' ? ', 지금 단계' : '';
    const cls = `npa-chip is-${s}${r.n === on && r.n !== map.curRow ? ' is-view' : ''}`;
    const inner = `<b class="n-num">${r.n}</b><span>${esc(r.name)}</span>`;
    return link
      ? `<a class="${cls}" href="#/practice/map?r=${r.n}" aria-label="${esc(`${r.n}단계 ${r.name}${word}`)}">${inner}</a>`
      : `<button type="button" class="${cls}" data-row="${r.n}" aria-pressed="${r.n === on}" aria-label="${esc(`${r.n}단계 ${r.name}${word}`)}">${inner}</button>`;
  }).join('')}</div>`;
}

/** 오늘 탭 '내 길' 줄: 제목(내 길 · 3단계 자음) + 전체 지도 › + 6칸(누르면 지도) */
export function pathRow(map = loadMap(), { title = '내 길', on, count = false } = {}) {
  const r = map.rows[(on || map.curRow) - 1];
  // count: 오늘 탭 모양(TODAY2) — 제목 그대로('내 길 · 듣기'), 오른쪽은 '6단계 중 3단계'(누르면 지도)
  const h = count ? esc(title) : `${esc(title)} · ${r.n}단계 ${esc(r.name)}`;
  const more = count ? `<span class="sr-only">내 길 지도, </span>${map.rows.length}단계 중 ${r.n}단계` : '전체 지도<span aria-hidden="true"> ›</span>';
  return `<section class="npa-path" aria-labelledby="npa-path-h">
    <div class="npa-path__top"><h2 class="npa-path__h" id="npa-path-h">${h}</h2><a class="npa-more" href="#/practice/map">${more}</a></div>
    ${rowChips(map, { on: r.n, link: true })}
  </section>`;
}

/** 스피커와 소리 물결 그림(옛 ③ 소리만 듣기 타일, CURR7 부터 연습 탭은 듣기 물결 그림을 쓴다). 연습 그림과 같은 306x200 판·같은 색 */
export const SOUND_ONLY_ART = '<svg class="np-art" viewBox="0 0 306 200" fill="none" aria-hidden="true"><path d="M84 74H110L152 36C156 32.5 162 35.3 162 40.6V159.4C162 164.7 156 167.5 152 164L110 126H84C79.6 126 76 122.4 76 118V82C76 77.6 79.6 74 84 74Z" fill="var(--n-ink)"/><path d="M188 66C196.5 75 201 87 201 100C201 113 196.5 125 188 134" stroke-width="13" stroke-linecap="round" stroke="var(--n-blue)"/><path d="M212 40C227 56 236 77 236 100C236 123 227 144 212 160" stroke-width="13" stroke-linecap="round" stroke="var(--n-blue-soft)"/></svg>';

/** 칸 상태 표(그림 아래 작은 표): 통과 체크 · 지금 · 곧 열려요 · 해당 없음 */
export function stateBadge(cell) {
  if (cell.state === 'passed') return `<span class="npa-ok" aria-hidden="true">${nIcon('check')}</span>`;
  if (cell.state === 'now') return '<span class="npa-pill is-now">지금</span>';
  if (cell.state === 'soon') return '<span class="npa-pill is-soon"><span class="npa-long">곧 열려요</span><span class="npa-short">곧</span></span>';
  if (cell.state === 'na') return '<span class="npa-pill is-soon">해당 없음</span>';
  return '';
}
export const STATE_SR = { passed: '통과', now: '지금 할 차례', soon: '곧 열려요', na: '해당 없음', open: '' };

/* ───── 모션(피그마 13 '모션 메모'). transform·opacity만, 움직임 줄이기면 아무것도 안 함(정적 최종 상태) ───── */
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'; // motion.css --mo-ease-out
/** 내 길 지도: 줄마다 30ms 차례 등장 → 지금 칸 테두리 한 번 숨쉬기 → 새로 통과한 칸 파랑 차오름 + 체크 */
export function mapMotion(root, newIds = [], reduced = false) {
  if (reduced || !root?.animate && !root?.querySelector) return;
  const rows = [...root.querySelectorAll('.npm-grid > *')];
  // 표는 머리줄 4칸 + 줄마다 4칸(이름 + 3칸)
  rows.forEach((el, i) => {
    const row = Math.floor(i / 4);
    el.animate?.([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, delay: row * 30, easing: EASE, fill: 'backwards' });
  });
  const after = 7 * 30 + 220;
  root.querySelector('.npm-cell.is-now')?.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 400, delay: after, easing: EASE });
  for (const id of newIds) {
    const cell = root.querySelector(`.npm-cell[data-cell="${id}"]`); if (!cell) continue;
    const cover = document.createElement('span'); cover.className = 'npm-cover'; cover.setAttribute('aria-hidden', 'true'); cell.prepend(cover);
    const a = cover.animate?.([{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], { duration: 400, delay: after, easing: EASE, fill: 'forwards' });
    cell.querySelector('svg')?.animate?.([{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 260, delay: after + 300, easing: EASE, fill: 'backwards' });
    if (a) a.onfinish = () => cover.remove(); else cover.remove();
  }
}
/** 연습 탭: 지금 칸 그림만 살짝 두 번 움직였다 멈춘다(물결은 위아래로 출렁, 스피커·마이크는 살짝 커졌다 돌아옴) */
export function practiceMotion(root, reduced = false) {
  if (reduced) return;
  const svg = root?.querySelector('.npa-tile.is-now .npl-cell__pic > svg'); if (!svg?.animate) return;
  const wave = !!root.querySelector('.npa-tile.is-now[style*="c1"]');
  svg.style.transformOrigin = '50% 50%';
  svg.animate(wave ? [{ transform: 'scaleY(1)' }, { transform: 'scaleY(1.1)' }, { transform: 'scaleY(0.94)' }, { transform: 'scaleY(1)' }] : [{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 700, delay: 200, iterations: 2, easing: 'ease-in-out' });
}
