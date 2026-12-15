// T2 · 연습 첫 화면 — 유형 타일 네 개 + 고른 유형의 단계 사다리(지금 여기 · 추천 단계 하나) · 복습 한 줄
// 설계: docs/app/curriculum-ui.md. 사다리는 이 화면 안에서 펼친다(새 화면 없음). 잠긴 단계는 없다.
// 처음 보이는 유형: 마지막에 고른 유형, 없으면 오늘 탭의 초점과 같게(눈으로 먼저면 입 모양, 아니면 듣기). 주소 ?t=talk 로 고를 수도 있다.
import { nHead, nIcon, esc } from '../nd.js';
import { practiceArt } from './nd-practice-art.js';
import { applyLearning, migrateReview } from '../learn-store.js';
import { eyesFirst } from '../learner.js';
import { THEMES, THEME_ORDER, lastPick, rememberPick } from '../curriculum.js';
import { currPanel, bindCurr, autoPlace } from './curr-parts.js';

export const nd = true;

let state = { key: 'listen', open: null, place: null };

function firstKey(ctx) {
  const q = ctx?.query?.get('t');
  if (q && THEMES[q]) return q;
  const last = lastPick('practice');
  if (last && THEMES[last]) return last;
  return eyesFirst() ? 'lips' : 'listen';
}
const tile = (key, on) => {
  const t = THEMES[key];
  return `<button type="button" class="ncu-tile" data-theme="${key}" aria-pressed="${on}"><span class="ncu-tile__art" aria-hidden="true">${practiceArt(t.art)}</span><span class="ncu-tile__name">${esc(t.key === 'lips' ? '입 모양 보기' : t.name)}</span>${on ? nIcon('check', { cls: 'ncu-tile__on' }) : ''}</button>`;
};
const panel = () => currPanel({ key: state.key, open: state.open, place: state.key === 'talk' ? state.place : null, uid: 'ncu-p' });

export function render(ctx) {
  migrateReview();
  applyLearning();
  state = { key: firstKey(ctx), open: null, place: null };
  if (state.key === 'talk') state.place = autoPlace();
  return `<div class="n-page ncu-page">
    ${nHead({ title: '연습' })}
    <div class="ncu-desk">
      <div class="ncu-tiles" role="group" aria-label="연습 고르기">${THEME_ORDER.map((k) => tile(k, k === state.key)).join('')}</div>
      <div class="ncu-side">
        <div id="ncu-panel">${panel()}</div>
        <a class="ncu-review" href="#/practice/review"><span class="ncu-n ncu-review__n" aria-hidden="true">${nIcon('again', { cls: 'ncu-n__ok' })}</span><span class="ncu-review__name">복습 · 틀린 것 다시 하기</span>${nIcon('more', { cls: 'ncu-review__more' })}</a>
      </div>
    </div>
  </div>`;
}

export function mount(root) {
  const host = root.querySelector('#ncu-panel');
  const draw = () => { host.innerHTML = panel(); };
  const offCurr = bindCurr(host, { get: () => state, set: (next) => { state = next; draw(); } });
  const tiles = root.querySelector('.ncu-tiles');
  const onTile = (e) => {
    const b = e.target.closest('[data-theme]'); if (!b) return;
    const key = b.dataset.theme;
    if (key === state.key) return;
    state = { key, open: null, place: key === 'talk' ? autoPlace() : null };
    rememberPick('practice', key);
    tiles.innerHTML = THEME_ORDER.map((k) => tile(k, k === key)).join('');
    tiles.querySelector(`[data-theme="${key}"]`)?.focus({ preventScroll: true });
    draw();
  };
  tiles.addEventListener('click', onTile);
  return () => { offCurr(); tiles.removeEventListener('click', onTile); };
}
