// T2 · 연습 첫 화면 — 놀이 탭과 같은 큰 그림 칸(듣기 · 독화 · 말하기 · 상황 대화 · 틀린 것 복습)이 화면을 꽉 채운다.
// 유형 칸을 누르면 안쪽 화면(#/practice/stages?t=listen, stage-page.js)으로 들어가 단계를 고른다(뒤로 가기 = 연습 탭).
// 설계: docs/app/curriculum-ui.md. 잠긴 단계는 없다. 예전 주소(#/practice?t=listen&n=4)는 안쪽 화면으로 돌려보낸다.
import { nHead, esc } from '../nd.js';
import { practiceArt } from './nd-practice-art.js';
import { applyLearning, migrateReview } from '../learn-store.js';
import { THEMES, THEME_ORDER, ladderOf } from '../curriculum.js';

export const nd = true;

const NAME = { listen: '듣기', lips: '독화', speak: '말하기', talk: '상황 대화' };
const art = (name, par = 'xMinYMin') => practiceArt(name).replace('<svg class="np-art"', `<svg class="np-art" preserveAspectRatio="${par} meet"`);

function tile(key) {
  let lad = null; try { lad = ladderOf(key); } catch { /* 기록을 못 읽어도 칸은 보인다 */ }
  const where = lad?.here ? `, 지금 ${lad.here}단계` : '';
  return `<a class="npl-cell ncu-cell" href="#/practice/stages?t=${key}" data-theme="${key}" style="grid-area:${key}"><span class="npl-cell__pic" aria-hidden="true">${art(THEMES[key].art)}</span><span><span class="npl-cell__name">${esc(NAME[key])}</span><span class="sr-only">${esc(where)}, 단계 고르기</span></span></a>`;
}
const review = () => `<a class="npl-cell ncu-cell is-wide" href="#/practice/review" style="grid-area:review"><span class="npl-cell__pic" aria-hidden="true">${art('review', 'xMidYMin')}</span><span><span class="npl-cell__name">틀린 것 복습</span></span></a>`;

let moveTo = null;
export function render(ctx) {
  const t = ctx?.query?.get('t');
  moveTo = t && THEMES[t] ? `#/practice/stages?${ctx.query.toString()}` : null;
  if (moveTo) return '<div class="n-page"></div>';
  migrateReview();
  applyLearning();
  return `<div class="n-page npl-hubpage ncu-page">
    ${nHead({ title: '연습' })}
    <div class="ncu-playdesk">
      <nav class="npl-hub ncu-hub" aria-label="연습 고르기">${THEME_ORDER.map(tile).join('')}${review()}</nav>
    </div>
  </div>`;
}

export function mount() {
  if (moveTo) location.replace(moveTo);
  return () => {};
}
