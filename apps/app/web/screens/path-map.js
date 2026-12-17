// T2M · 내 길(단계표) — 피그마 '13 단계표·연습'의 map-phone·map-pc·map-tablet.
// 6단계(소리·모음·자음·낱말·문장·대화) × 4칸(① 구별 ② 입 모양 ③ 소리만 ④ 말하기). 잠금 없음: 어느 칸이든 누르면 바로 그 칸 연습.
// 폰·태블릿: 칸을 누르면 바로 시작, 아래 큰 단추는 지금 칸(또는 ?c= 로 고른 칸) 시작. 태블릿은 '입 모양 힌트부터'(같은 단계 ② 칸)도 함께.
// PC: 왼쪽 연한 파란 판에 표, 오른쪽 흰 판에 고른 칸 설명(나오는 말·통과까지 숫자·자주 헷갈린 짝) + 시작 단추. 칸을 누르면 오른쪽 판이 바뀐다.
// 내 길 보기용. 단계 고르기는 하지 않는다(PRACT3: 단계는 각 연습 안의 계단에서 고른다, POLISH1 의 ?pick=1 고르기 모드는 뺌).
// 진입: 오늘 탭 '내 길' 줄(path-parts.js pathRow).
import { esc, nIcon, nButton } from '../nd.js';
import { haptic, reducedMotion } from '../motion.js';
import { COLS6, savedPasses, cellOf, cellLabel, cellWords, cellProgress, confusedOf, roParticle } from '../curriculum.js';
import { applyLearning, migrateReview } from '../learn-store.js';
import { loadMap, rowState, hrefOf, STATE_SR, mapMotion } from './path-parts.js';

export const nd = true;
export const layout = 'focus';

const PC = '(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)';
const isPc = () => { try { return matchMedia(PC).matches; } catch { return false; } };
let st = null;

function cellHtml(cell, sel) {
  const sr = `${cell.n}단계 ${cell.row} ${cell.mark} ${cell.name}${STATE_SR[cell.state] ? `, ${STATE_SR[cell.state]}` : ''}`;
  const on = cell.id === sel ? ' is-sel' : '';
  if (cell.state === 'na') return `<span class="npm-cell is-na" role="img" aria-label="${esc(sr)}"><span aria-hidden="true">–</span></span>`;
  if (cell.state === 'soon') return `<span class="npm-cell is-soon" role="img" aria-label="${esc(sr)}"><span class="npm-cell__t" aria-hidden="true"><span class="npm-long">곧 열려요</span><span class="npm-short">곧</span></span></span>`;
  const inner = cell.state === 'passed' ? nIcon('check') : cell.state === 'now' ? `${nIcon('start')}<span class="npm-cell__t npm-long" aria-hidden="true">지금</span>` : '';
  return `<a class="npm-cell is-${cell.state}${on}" href="${esc(hrefOf(cell))}" data-cell="${cell.id}" aria-label="${esc(sr)}"${cell.id === sel ? ' aria-current="true"' : ''}>${inner}</a>`;
}

function board(map, sel) {
  const heads = `<span class="npm-corner" aria-hidden="true"></span>${COLS6.map((c) => `<span class="npm-colh" aria-hidden="true">${c.mark} ${esc(c.short)}</span>`).join('')}`;
  const rows = map.rows.map((r) => `<span class="npm-rowh"><span class="npm-num n-num is-${rowState(map, r)}" aria-hidden="true">${r.n}</span><span>${esc(r.name)}</span></span>${r.cells.map((x) => cellHtml(x, sel)).join('')}`).join('');
  return `<div class="npm-grid" role="group" aria-label="6단계 4칸 지도">${heads}${rows}</div>`;
}

// '곧 열려요'는 그런 칸이 있을 때만 보인다(SPEAK34로 3·4단계 ④가 열려 지금은 없음)
const LEGEND = (map) => `<ul class="npm-legend" aria-label="칸 표시"><li><i class="is-passed"></i>통과</li><li><i class="is-now"></i>지금</li><li><i class="is-open"></i>열림</li>${map.cells.some((x) => x.state === 'soon') ? '<li><i class="is-soon"></i>곧 열려요</li>' : ''}</ul>`;

function stats(cell) {
  const p = cellProgress(cell); if (!p) return '';
  // 저장된 통과(예전 기록 옮김·30일 지남)는 지금 숫자가 0일 수 있어 날짜로 보인다
  const saved = savedPasses()[cell.id];
  if (cell.state === 'passed' && saved && !cell.stat?.passed) { const d = new Date(saved.t); return `<section class="npm-box"><h3 class="npm-box__h">통과했어요</h3><p class="npm-done n-t-body">${d.getMonth() + 1}월 ${d.getDate()}일에 통과했어요</p></section>`; }
  const box = (label, v) => `<div class="npm-stat"><span class="npm-stat__l">${esc(label)}</span><b class="npm-stat__v n-num">${esc(v)}</b></div>`;
  const inner = p.kind === 'rounds'
    ? box(p.word === '짝' ? '본 짝' : p.word === '문장' ? '말한 문장' : `한 ${p.word === '판' ? '판' : '번'}`, `${p.tries} / ${p.enough}`)
    : `${box('푼 문제', `${p.n} / ${p.needN}`)}${box('맞힌 비율', p.n ? `${p.acc}%` : '–')}${box('연습한 날', `${p.days} / ${p.needDays}`)}`;
  return `<section class="npm-box"><h3 class="npm-box__h">${cell.state === 'passed' ? '통과했어요' : '통과까지'}</h3><div class="npm-stats${p.kind === 'rounds' ? ' is-one' : ''}">${inner}</div></section>`;
}

function confused(cell) {
  if (cell.src[0]?.from !== 'listen') return '';
  let list = []; try { list = confusedOf(cell.n); } catch { list = []; }
  if (!list.length) return '';
  return `<section class="npm-box"><h3 class="npm-box__h">자주 헷갈린 짝</h3><ul class="npm-conf">${list.map((x) => `<li><b>${esc(x.heard)}</b><span>${esc(x.as)}${roParticle(x.as)} 들음</span><em class="n-num">${x.n}번</em></li>`).join('')}</ul></section>`;
}

/** 시작 단추들: 고른 칸 시작 + ③ 소리만 칸일 때만 '입 모양 힌트부터'(같은 단계 ② 칸이 열려 있으면). ①·②·④ 칸은 맞는 두 번째 기능이 없어 하나만 둔다 */
function acts(map, cell) {
  if (!cell) return '';
  const main = cell.status === 'open'
    ? nButton({ label: `${cell.n}단계 ${cellLabel(cell)}`, kind: 'main', href: hrefOf(cell), block: true, attrs: { 'data-go': cell.id } }) // 몇 단계를 시작하는지 단추에(QAFLOW: ?r=5 로 와도 '① 소리 구별 시작'만 보였다)
    : nButton({ label: '곧 열려요', kind: 'main', block: true, disabled: true });
  const lips = map.cells.find((x) => x.n === cell.n && x.c === 2);
  const second = cell.c === 3 && lips && lips.status === 'open' ? nButton({ label: '입 모양 힌트부터', href: hrefOf(lips), block: true, cls: 'npm-hint' }) : '';
  return `<div class="npm-acts${second ? ' has-two' : ''}">${main}${second}</div>`;
}

/** 곧 열려요 칸을 골랐을 때(QADESIGN 9): 빈 판 대신 언제 열리는지 한 줄 + 이 칸에서 할 일 예고 + 같은 단계 열린 칸 */
function soonBox(map, cell) {
  if (cell.status === 'open') return '';
  const near = map.rows[cell.n - 1].cells.filter((x) => x.status === 'open' && x.state !== 'passed');
  return `<section class="npm-box npm-soon"><h3 class="npm-box__h">곧 열려요</h3><p class="n-t-body">준비가 끝나면 이 칸이 열려요. 그때까지 다른 칸을 먼저 해요.</p>${cell.line ? `<p class="npm-soon__line n-t-body-b">${esc(cell.line)}</p>` : ''}${near.length ? `<div class="npm-soon__go">${near.map((x) => `<a class="npm-word" href="#/practice/map?c=${x.id}" data-cell="${x.id}">${x.mark} ${esc(x.short === '구별' ? '소리 구별' : x.short === '말하기' ? '말해 보기' : x.name)}</a>`).join('')}</div>` : ''}</section>`;
}

function side(map, cell) {
  if (!cell) return '';
  const words = cellWords(cell);
  return `<div class="npm-info">
    <p class="npm-info__row">${cell.n}단계 ${esc(cell.row)}</p>
    <h2 class="npm-info__title" id="npm-sel-h">${cell.mark} ${esc(cell.name)}</h2>
    ${words.length ? `<section class="npm-box"><h3 class="npm-box__h">이 칸에서 나오는 말</h3><div class="npm-words">${words.map((w) => `<span class="npm-word">${esc(w)}</span>`).join('')}</div></section>` : ''}
    ${soonBox(map, cell)}
    ${stats(cell)}
    ${confused(cell)}
  </div>${acts(map, cell)}`;
}

function html() {
  const { map, sel } = st;
  const cell = map.cells.find((x) => x.id === sel) || null;
  const cur = map.cells.find((x) => x.id === map.cur);
  const r = map.rows[(cur?.n || map.curRow) - 1];
  const sub = cur ? `${r.n}단계 ${r.name} · ${cur.mark} ${cur.name} 차례` : '모든 칸을 통과했어요';
  return `<div class="npm-main">
      <header class="npm-head">
        <a class="n-sq" href="#/practice" data-nav-back aria-label="뒤로">${nIcon('back')}</a>
        <h1 class="npm-title">내 길</h1>
        <p class="npm-count">6단계 중 ${r.n}단계</p>
        <p class="npm-sub">${esc(sub)}</p>
      </header>
      <div class="npm-board"><button type="button" class="npm-skip" data-skip>고른 칸 시작 단추로 가기</button>${board(map, sel)}${LEGEND(map)}</div>
    </div>
    <aside class="npm-side" aria-labelledby="npm-sel-h" id="npm-side">${side(map, cell)}</aside>
    <p class="sr-only" id="npm-say" role="status" aria-live="polite"></p>`;
}

export function render(ctx) {
  migrateReview();
  applyLearning();
  const map = loadMap();
  const want = cellOf(ctx?.query?.get('c') || '');
  const r = Number(ctx?.query?.get('r'));
  let sel = want && want.status !== 'na' ? want.id : map.cur;
  if (!want && r >= 1 && r <= 6 && r !== map.curRow) { // 연습 탭에서 다른 단계를 보다 왔으면 그 단계의 첫 열린 칸
    const row = map.rows[r - 1]; sel = (row.cells.find((x) => x.state !== 'passed' && x.status === 'open') || row.cells.find((x) => x.status === 'open'))?.id || sel;
  }
  if (!sel) sel = map.cells.find((x) => x.status === 'open')?.id || null;
  st = { map, sel };
  return `<div class="n-page npm" id="npm">${html()}</div>`;
}

export function mount(root) {
  const host = root.querySelector('#npm');
  try { mapMotion(host, st.map.cells.filter((x) => x.newPass).map((x) => x.id), reducedMotion()); } catch { /* 모션 없이 계속 */ }
  const onClick = (e) => {
    if (e.target.closest('[data-skip]')) { host.querySelector('.npm-acts .n-btn:not([disabled])')?.focus(); return; }
    const a = e.target.closest('.npm-cell[data-cell], .npm-soon a[data-cell]');
    if (!a || !isPc()) return; // 폰·태블릿은 칸 = 바로 시작
    e.preventDefault();
    st.sel = a.dataset.cell; haptic('select');
    host.innerHTML = html();
    try { history.replaceState(history.state, '', `#/practice/map?c=${st.sel}`); } catch { /* 막힌 환경 */ }
    host.querySelector(`.npm-cell[data-cell="${st.sel}"]`)?.focus({ preventScroll: true });
    // 오른쪽 판이 바뀐 것을 화면 읽기에 알린다(QAA11Y 9). 시작 단추는 지도 위 '고른 칸 시작 단추로 가기'(Tab 첫 자리)로 바로 간다
    const c = st.map.cells.find((x) => x.id === st.sel);
    const say = host.querySelector('#npm-say'); if (say && c) say.textContent = `${c.n}단계 ${c.row} ${c.mark} ${c.name} 골랐어요. 오른쪽에 설명과 시작 단추가 있어요`;
  };
  host.addEventListener('click', onClick);
  return () => host.removeEventListener('click', onClick);
}
