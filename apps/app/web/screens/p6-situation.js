// P6 · 상황 대화
// - 장소가 정해져 있으면(?place=hospital&len=short) 바로 대화 화면 (한 사람씩 크게). 대화 화면은 p9-play.js 와 같은 것을 쓴다.
// - 장소가 없으면 장소 목록 + 길이 고르기 + '내 상황 만들기'
// 대화 자료는 data/situations.json (장소마다 짧게 4턴·길게 8턴이 따로 완결되는 대화)
import { nHead, nRow, nButton, nPick } from '../nd.js';
import { renderTalk, mountTalk } from './p9-play.js';
import { PLACES, placeOf, lengthKey, nextVariant } from './situation-data.js';
import { p9State } from './p9-data.js';

export const nd = true;

const ALL_SCENES = PLACES.map(({ id, title, span, icon, illust, role }) => ({ id, title, span, icon, illust, role }));
export function findScene(id) { return ALL_SCENES.find((s) => s.id === id) || null; }
const wanted = (ctx) => {
  const id = ctx.query.get('place') || ctx.query.get('start') || ctx.query.get('scene');
  return id && placeOf(id) ? findScene(id) : null;
};
/** 주소의 len 값(없으면 마지막에 고른 길이) */
export const lenOf = (ctx) => lengthKey(ctx.query.get('len') || p9State.length);

const LEN_OPTIONS = [{ value: 'short', label: '짧게 4번' }, { value: 'long', label: '길게 8번' }];
const hrefFor = (id, len) => `#/practice/situation?place=${encodeURIComponent(id)}&len=${len}&v=${nextVariant(id, len)}`;
/** 주소의 v 값(몇 번째 대화). 없으면 첫째 대화 */
export const variantOf = (ctx) => Math.max(0, Number(ctx.query.get('v')) || 0);

export function render(ctx) {
  const scene = wanted(ctx);
  if (scene) {
    // 대화 화면은 메뉴 없이 꽉 차게. 장소 목록과 주소가 같아서 배치를 여기서 바꾼다
    document.getElementById('app').dataset.layout = 'focus';
    return renderTalk(ctx, scene, lenOf(ctx), variantOf(ctx));
  }
  const len = lenOf(ctx);
  return `<div class="n-page">
    ${nHead({ title: '상황 대화', back: '#/practice' })}
    <div class="nk-places">
      <div class="nk-places__len"><span class="n-win__label" id="nk-len-label">주고받는 길이</span>${nPick({ id: 'nk-len', options: LEN_OPTIONS, value: len, label: '주고받는 길이' })}</div>
      <div class="n-rows">${ALL_SCENES.map((s) => nRow({ label: s.title, href: hrefFor(s.id, len), attrs: { 'data-place': s.id } })).join('')}</div>
      ${nButton({ label: '내 상황 만들기', kind: 'main', href: '#/practice/my-situation', block: true, cls: 'nk-places__new' })}
    </div>
  </div>`;
}

export function mount(view, ctx) {
  const scene = wanted(ctx);
  if (scene) return mountTalk(view, ctx, scene, lenOf(ctx), variantOf(ctx));
  const pick = view.querySelector('#nk-len');
  pick?.addEventListener('n-pick', (e) => {
    const len = lengthKey(e.detail.value);
    p9State.length = len;
    view.querySelectorAll('[data-place]').forEach((a) => a.setAttribute('href', hrefFor(a.dataset.place, len)));
  });
  return undefined;
}
