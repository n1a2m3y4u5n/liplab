// ST1 · 이야기: 표지 여섯 칸 (?s= 가 있으면 그 이야기의 화 목록)
import { nHead, nBack, nButton, nIcon, esc } from '../nd.js';
import { STORY_SEASONS, getSeason, creditLine, loadProgress, isEpisodeDone } from './story-data.js';
import { nkCover, storyName, curly } from './nd-talk-parts.js';

export const nd = true;

/** 보던 이야기가 있는지 (처음이면 이어 보기 단추를 띄우지 않는다) */
function started(progress) {
  if (Object.keys(progress.done || {}).length) return true;
  try { return !!localStorage.getItem('liplab.story.progress.v2'); } catch { return false; }
}
/** 이 이야기에서 다음에 볼 화. 다 봤으면 null */
export function nextEpisode(season, progress) {
  if (Number(progress.lastSeason) === season.n && started(progress)) {
    const last = season.episodes.find((e) => e.n === Number(progress.lastEp));
    if (last && !isEpisodeDone(progress, season.n, last.n)) return last;
  }
  return season.episodes.find((e) => !isEpisodeDone(progress, season.n, e.n)) ?? null;
}
const introHref = (s, ep) => `#/story/intro?s=${s}&ep=${ep}`;

function covers(progress) {
  const on = started(progress);
  return `<div class="nk-grid">${STORY_SEASONS.map((s) => {
    const name = esc(storyName(s));
    if (!s.ready) return `<div class="nk-story is-locked"><div class="nk-story__art">${nkCover(s.n)}</div><div class="nk-story__foot"><h2 class="n-t-card">${name}</h2><p class="n-t-sub">곧 열려요</p></div></div>`;
    const ep = on && Number(progress.lastSeason) === s.n ? nextEpisode(s, progress) : null;
    return `<div class="nk-story${ep ? ' is-now' : ''}"><a class="nk-story__hit" href="#/story?s=${s.n}" aria-label="${name} 화 목록"></a><div class="nk-story__art">${nkCover(s.n)}</div><div class="nk-story__foot"><h2 class="n-t-card">${name}</h2>${ep ? nButton({ label: `${ep.n}화 이어 보기`, kind: 'main', href: introHref(s.n, ep.n) }) : ''}</div></div>`;
  }).join('')}</div>`;
}

function episodes(season, progress) {
  const now = nextEpisode(season, progress);
  return `<div class="nk-season">
    <aside class="nk-season__card">${nkCover(season.n)}<h2 class="n-t-card">${esc(season.title)}</h2><p class="n-t-sub n-c-sub">${esc(creditLine(season).replace(', ', '\n'))}</p></aside>
    <div class="nk-eps">${season.episodes.map((e) => {
    const done = isEpisodeDone(progress, season.n, e.n); const cur = e === now;
    return `<a class="nk-ep${cur ? ' is-now' : ''}" href="${introHref(season.n, e.n)}"${cur ? ' aria-current="true"' : ''}><span class="nk-ep__n n-t-sub-b">${e.n}화</span><span class="nk-ep__t">${esc(curly(e.title))}</span>${done ? `<span class="nk-ep__mark">${nIcon('check')}<span class="sr-only">다 봤어요</span></span>` : cur ? `<span class="nk-ep__mark">${nIcon('start')}<span class="sr-only">볼 차례</span></span>` : ''}</a>`;
  }).join('')}</div>
  </div>`;
}

export function render(ctx) {
  const progress = loadProgress();
  const want = Number(ctx.query.get('s')); const season = want ? getSeason(want) : null;
  if (!season || !season.ready) return `<div class="n-page">${nHead({ title: '이야기', back: '#/practice' })}${covers(progress)}</div>`;
  // 화 목록의 뒤로는 늘 표지 화면으로 (같은 주소라서 온 곳 기억을 쓰지 않는다)
  const back = nBack({ href: '#/story' }).replace(' data-nav-back', '');
  return `<div class="n-page"><header class="n-head">${back}<h1 class="n-head__title n-t-title">${esc(storyName(season))}</h1></header>${episodes(season, progress)}</div>`;
}
