// T2 · 연습 첫 화면 — 놀이 탭과 같은 큰 그림 칸(듣기 · 입 모양 보기 · 말하기 · 상황 대화 · 틀린 것 복습)이 화면을 꽉 채운다.
// 유형 칸을 누르면 놀이 탭과 같은 자세히 창(curr-parts.openCurrSheet)에 그 유형의 단계 사다리(지금 여기 · 추천 단계 · 시작)가 뜬다.
// 폰은 아래에서 올라오는 창, 태블릿·PC는 가운데 창. 설계: docs/app/curriculum-ui.md. 잠긴 단계는 없다.
// 창이 열린 상태는 주소로 남는다: #/practice?t=listen(듣기 창), &n=4(그 단계를 펼침). 뒤로 가기는 창을 닫는다(back-key.js).
// 듣기 창의 펼친 단계 안에서 그 단계의 다른 소리 짝(손·산·선, 밥·방·반 …)을 칩으로 바로 고른다(예전 듣기 단원 화면을 대신한다).
import { nHead, esc } from '../nd.js';
import { practiceArt } from './nd-practice-art.js';
import { applyLearning, migrateReview } from '../learn-store.js';
import { pinPair } from '../learner.js';
import { THEMES, THEME_ORDER, rememberPick, ladderOf } from '../curriculum.js';
import { openCurrSheet, autoPlace, gameTicks } from './curr-parts.js';

export const nd = true;

const NAME = { listen: '듣기', lips: '입 모양 보기', speak: '말하기', talk: '상황 대화' };
const art = (name, par = 'xMinYMin') => practiceArt(name).replace('<svg class="np-art"', `<svg class="np-art" preserveAspectRatio="${par} meet"`);
const pathOf = () => (location.hash || '').replace(/^#/, '').split('?')[0];

/** 창 상태를 주소에 남긴다(화면을 다시 그리지 않게 replaceState). 다른 화면으로 떠났으면 건드리지 않는다 */
function markUrl(key, n) {
  if (pathOf() !== '/practice') return;
  const url = key ? `#/practice?t=${key}${n ? `&n=${n}` : ''}` : '#/practice';
  try { history.replaceState(history.state, '', url); } catch { /* 막힌 환경 */ }
}

function tile(key) {
  let lad = null; try { lad = ladderOf(key); } catch { /* 기록을 못 읽어도 칸은 보인다 */ }
  const where = lad?.here ? `, 지금 ${lad.here}단계` : '';
  return `<button type="button" class="npl-cell ncu-cell" data-theme="${key}" aria-haspopup="dialog" style="grid-area:${key}"><span class="npl-cell__pic" aria-hidden="true">${art(THEMES[key].art)}</span><span><span class="npl-cell__name">${esc(NAME[key])}</span><span class="sr-only">${esc(where)}, 단계 고르기</span>${lad ? gameTicks(lad.total, lad.learning ? 0 : (lad.here ?? lad.total)) : ''}</span></button>`;
}
const review = () => `<a class="npl-cell ncu-cell is-wide" href="#/practice/review" style="grid-area:review"><span class="npl-cell__pic" aria-hidden="true">${art('review', 'xMidYMin')}</span><span><span class="npl-cell__name">틀린 것 복습</span><span class="ncu-gtick is-blank" aria-hidden="true"></span></span></a>`;

let firstOpen = null;
export function render(ctx) {
  migrateReview();
  applyLearning();
  const t = ctx?.query?.get('t');
  const n = Number(ctx?.query?.get('n')) || null;
  firstOpen = t && THEMES[t] ? { key: t, n, pair: t === 'listen' ? ctx.query.get('p') : null } : null;
  return `<div class="n-page npl-hubpage ncu-page">
    ${nHead({ title: '연습' })}
    <div class="ncu-playdesk">
      <nav class="npl-hub ncu-hub" aria-label="연습 고르기">${THEME_ORDER.map(tile).join('')}${review()}</nav>
    </div>
  </div>`;
}

export function mount(root) {
  let sheet = null;
  const openSheet = (key, from, n = null, pair = null) => {
    sheet?.close();
    rememberPick('practice', key);
    markUrl(key, n);
    const me = openCurrSheet({
      key, title: THEMES[key].name === '입 모양' ? '입 모양 보기' : THEMES[key].name, from,
      state: { open: n, pair, place: key === 'talk' ? autoPlace() : null },
      // 내가 칩으로 고른 짝은 추천보다 앞선다(24시간, 예전 듣기 단원 화면과 같은 규칙)
      onGo: (st) => { if (st.key === 'listen' && st.pair) pinPair(st.pair); },
      onClose: () => { if (sheet === me) sheet = null; markUrl(null); setTimeout(() => { if (!sheet && new URLSearchParams(location.hash.split('?')[1] || '').get('t')) markUrl(null); }, 400); },
    });
    sheet = me;
  };
  const hub = root.querySelector('.ncu-hub');
  const onTile = (e) => {
    const b = e.target.closest('[data-theme]'); if (!b) return;
    openSheet(b.dataset.theme, b);
  };
  hub.addEventListener('click', onTile);
  if (firstOpen) openSheet(firstOpen.key, hub.querySelector(`[data-theme="${firstOpen.key}"]`), firstOpen.n, firstOpen.pair);
  return () => { hub.removeEventListener('click', onTile); const s = sheet; sheet = null; s?.close(); };
}
