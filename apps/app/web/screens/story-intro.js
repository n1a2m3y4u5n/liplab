// ST2 · 화 시작: 장면 그림이 크게
import { nQuit, nButton, esc } from '../nd.js';
import { getEpisode, creditLine, setLastViewed } from './story-data.js';
import { nkScene, storyName, curly } from './nd-talk-parts.js';

export const nd = true;

const of = (ctx) => getEpisode(Number(ctx.query.get('s')) || 1, Number(ctx.query.get('ep')) || 1);

export function render(ctx) {
  const { season, ep } = of(ctx);
  return `<div class="n-focus nk-open">
    <section class="n-stage"><div class="n-topbar">${nQuit({ href: `#/story?s=${season.n}`, label: '나가기' }).replace(' data-nav-back', '')}<p class="n-t-card">${esc(storyName(season))} ${ep.n}화</p></div>
      <div class="nk-open__art">${nkScene(ep.scenes?.[0]?.artId, season.n)}</div></section>
    <section class="n-choose"><div class="nk-open__say"><h1 class="n-t-title">${esc(curly(ep.title))}</h1><p class="n-t-body">${esc(curly(ep.summary))}</p></div>
      <div class="nk-open__foot"><p class="n-t-sub n-c-sub">${esc(creditLine(season))}</p>${nButton({ label: '이야기 시작', kind: 'main', block: true, href: `#/story/play?s=${season.n}&ep=${ep.n}` })}</div></section>
  </div>`;
}

export function mount(root, ctx) {
  const { season, ep } = of(ctx);
  if (season.ready) setLastViewed(season.n, ep.n);
}
