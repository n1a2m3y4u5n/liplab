// P6 · 상황 대화
// - 장소가 정해져 있으면(?place=hospital&len=short) 바로 대화 화면 (한 사람씩 크게). 대화 화면은 p9-play.js 와 같은 것을 쓴다.
// - 장소가 없으면 장소를 고르지 않고 자동으로 고른 장소 + 단계 사다리(짧은 대화 → 긴 대화) + '다른 장소로' · '내 상황 만들기'
//   (docs/app/curriculum-ui.md 5절. 같은 판이 연습 탭 '상황 대화'에도 있다)
// 대화 자료는 data/situations.json (장소마다 짧게 4턴·길게 8턴이 따로 완결되는 대화)
import { nHead } from '../nd.js';
import { renderTalk, mountTalk } from './p9-play.js';
import { PLACES, placeOf, lengthKey } from './situation-data.js';
import { p9State } from './p9-data.js';
import { currPanel, bindCurr, autoPlace } from './curr-parts.js';

export const nd = true;

const ALL_SCENES = PLACES.map(({ id, title, span, icon, illust, role }) => ({ id, title, span, icon, illust, role }));
export function findScene(id) { return ALL_SCENES.find((s) => s.id === id) || null; }
const wanted = (ctx) => {
  const id = ctx.query.get('place') || ctx.query.get('start') || ctx.query.get('scene');
  return id && placeOf(id) ? findScene(id) : null;
};
/** 주소의 len 값(없으면 마지막에 고른 길이) */
export const lenOf = (ctx) => lengthKey(ctx.query.get('len') || p9State.length);

/** 주소의 v 값(몇 번째 대화). 없으면 첫째 대화 */
export const variantOf = (ctx) => Math.max(0, Number(ctx.query.get('v')) || 0);

export function render(ctx) {
  const scene = wanted(ctx);
  if (scene) {
    // 대화 화면은 메뉴 없이 꽉 차게. 장소 목록과 주소가 같아서 배치를 여기서 바꾼다
    document.getElementById('app').dataset.layout = 'focus';
    return renderTalk(ctx, scene, lenOf(ctx), variantOf(ctx));
  }
  talk = { key: 'talk', open: null, place: autoPlace() };
  return `<div class="n-page ncu-page">
    ${nHead({ title: '상황 대화', back: '#/practice' })}
    <div class="ncu-solo" id="ncu-panel">${currPanel({ ...talk, uid: 'ncu-t' })}</div>
  </div>`;
}

let talk = { key: 'talk', open: null, place: null };

export function mount(view, ctx) {
  const scene = wanted(ctx);
  if (scene) return mountTalk(view, ctx, scene, lenOf(ctx), variantOf(ctx));
  const host = view.querySelector('#ncu-panel');
  return bindCurr(host, { get: () => talk, set: (next) => { talk = next; host.innerHTML = currPanel({ ...talk, uid: 'ncu-t' }); } });
}
