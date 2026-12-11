// ST4 · 화 마침: 다음 이야기가 크게. 마지막 화면 다음 시즌의 표지와 첫 화
import { nQuit, nButton, esc } from '../nd.js';
import { STORY_SEASONS, getEpisode, markEpisodeDone } from './story-data.js';
import { nkScene, nkCover, storyName, curly } from './nd-talk-parts.js';

export const nd = true;

/** '다음 화:' 같은 앞말을 떼고 마지막 한 마디만. 따옴표가 잘리면 통째로 쓴다 */
function teaser(text) {
  const all = String(text || '').replace(/^다음 화:\s*/, '').trim();
  const last = all.split(/(?<=[.?!]'?)\s+/).pop();
  return (last.match(/'/g) || []).length % 2 || last.length < 12 ? all : last;
}
const obj = (name) => { const c = name.charCodeAt(name.length - 1) - 0xac00; return `${name}${c >= 0 && c < 11172 && c % 28 ? '을' : '를'}`; };

export function render(ctx) {
  const { season, ep } = getEpisode(Number(ctx.query.get('s')) || 1, Number(ctx.query.get('ep')) || 1);
  const next = season.episodes.find((e) => e.n === ep.n + 1);
  const list = `#/story?s=${season.n}`;
  let title = `${ep.n}화를 마쳤어요`; let art; let name; let say; let main; let out = list;
  if (next) {
    art = `<div class="nk-open__art">${nkScene(next.scenes?.[0]?.artId, season.n)}</div>`;
    name = next.title; say = teaser(ep.cliffhanger);
    main = { label: `${next.n}화 보기`, href: `#/story/play?s=${season.n}&ep=${next.n}` };
  } else {
    const ns = STORY_SEASONS.find((s) => s.n === season.n + 1);
    title = `${obj(storyName(season))} 다 봤어요`; out = '#/story';
    art = `<div class="nk-open__art is-cover">${nkCover((ns ?? season).n)}</div>`;
    name = ns ? storyName(ns) : ''; say = ns?.ready ? ns.episodes[0].summary : ns ? '곧 열려요' : '';
    if (ns?.ready) main = { label: `${storyName(ns)} 1화 보기`, href: `#/story/play?s=${ns.n}&ep=1` };
  }
  return `<div class="n-focus nk-open nk-open--done">
    <section class="n-stage"><div class="n-topbar">${nQuit({ href: out, label: '나가기' }).replace(' data-nav-back', '')}<h1 class="n-t-card">${esc(title)}</h1></div>${art}</section>
    <section class="n-choose"><div class="nk-open__say">${name ? `<div><p class="n-t-card n-c-sub">다음 이야기</p><h2 class="n-t-title">${esc(curly(name))}</h2></div>` : ''}${say ? `<p class="n-t-body">${esc(curly(say))}</p>` : ''}</div>
      <div class="nk-open__acts">${main ? `${nButton({ label: '나가기', href: out })}${nButton({ ...main, kind: 'main' })}` : nButton({ label: '나가기', kind: 'main', href: out })}</div></section>
  </div>`;
}

export function mount(root, ctx) {
  const { season, ep } = getEpisode(Number(ctx.query.get('s')) || 1, Number(ctx.query.get('ep')) || 1);
  if (season.ready) markEpisodeDone(season.n, ep.n);
}
