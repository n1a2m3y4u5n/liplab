// ST2 · 스토리 화 시작 장면 — 시즌 표지 · 원작 표기 · 인물 소개 · 시작 단추
import { appHeader, button, esc } from '../components.js';
import { staggerIn } from '../motion.js';
import { getEpisode, creditLine, creditDetail, setLastViewed } from './story-data.js';
import { ensureStoryCSS, seasonCoverArt, characterAvatar, SEASON_PALETTES } from './story-art.js';

const INTERACTION_NAMES = {
  noise_listen: '소음 속 듣기',
  lipread: '입모양 맞히기',
  branch: '갈림길 선택',
  shadow_speak: '따라 말하기',
};

export function render(ctx) {
  ensureStoryCSS();
  const sNum = Number(ctx?.query?.get('s')) || 1;
  const epNum = Number(ctx?.query?.get('ep')) || 1;
  const { season, ep } = getEpisode(sNum, epNum);
  const pal = SEASON_PALETTES[season.n] || SEASON_PALETTES[1];

  // 이 화에 실제로 등장하는 인물 우선, 없으면 시즌 대표 인물 4명
  const spokenIds = new Set();
  (ep.scenes || []).forEach((sc) => {
    (sc.lines || []).forEach((l) => spokenIds.add(l.speakerId));
    if (sc.interaction?.speakerId) spokenIds.add(sc.interaction.speakerId);
  });
  let cast = season.characters.filter((c) => spokenIds.has(c.id));
  if (cast.length < 2) cast = season.characters.slice(0, 4);
  else cast = cast.slice(0, 4);

  const castHtml = cast.map((c) => `
    <div class="st-cast-card" style="--st-pal-soft:${pal.soft}">
      ${characterAvatar(c.id, { size: 40, label: c.shortName })}
      <strong class="st-cast-name">${esc(c.shortName)}</strong>
    </div>
  `).join('');

  const tags = (ep.interactions || []).map((k) => INTERACTION_NAMES[k]).filter(Boolean);

  return `<div class="page st-page st-intro-page">
    ${appHeader({ title: `시즌 ${season.n} · ${ep.n}화`, back: `#/story?s=${season.n}`, settings: false })}

    <div class="st-intro-grid">
      <section class="st-intro-visual" data-stagger aria-label="시즌 표지와 원작 정보">
        <div class="st-intro-top">
          <div class="st-intro-cover" style="--st-pal-bg:${pal.bg}">
            ${seasonCoverArt(season.n)}
          </div>
          <div class="st-intro-meta-col">
            <div class="st-hero__meta">
              <span class="st-num-tag num">시즌 ${season.n} · ${ep.n}화</span>
              <span class="st-state-tag ${season.ready ? 'is-ready' : 'is-soon'}">${season.ready ? `약 ${ep.duration}분` : '곧 열림'}</span>
            </div>
            <p class="st-credit-inline" style="margin:0">${esc(creditDetail(season))}</p>
          </div>
        </div>
        ${tags.length ? `<div class="st-intro-tags">${tags.map((t) => `<span class="st-tag">${esc(t)}</span>`).join('')}</div>` : ''}
      </section>

      <section class="st-intro-panel" data-stagger aria-label="화 소개와 등장인물">
        <div>
          <h1 class="v4-h1" style="margin:0 0 10px">${esc(ep.title)}</h1>
          <p class="st-intro-summary">${esc(ep.summary)}</p>
        </div>

        <div>
          <div class="st-sec-head" style="margin-bottom:8px">
            <h2 class="st-sec-title" style="font-size:16px">등장인물</h2>
            <span class="st-sec-count num">${cast.length}명</span>
          </div>
          <div class="st-cast-grid">${castHtml}</div>
        </div>

        <div class="st-actions-row">
          ${season.ready
            ? button({
                label: '이야기 시작',
                variant: 'primary',
                icon: 'play-fill',
                href: `#/story/play?s=${season.n}&ep=${ep.n}`,
              })
            : button({
                label: '곧 열릴 이야기예요',
                variant: 'secondary',
                disabled: true,
              })}
          ${button({ label: '시즌 목록으로', variant: 'secondary', href: `#/story?s=${season.n}` })}
        </div>
      </section>
    </div>

    <footer class="st-credit-foot">
      <span>${esc(creditLine(season))}</span>
    </footer>
  </div>`;
}

export function mount(root, ctx) {
  const sNum = Number(ctx?.query?.get('s')) || 1;
  const epNum = Number(ctx?.query?.get('ep')) || 1;
  setLastViewed(sNum, epNum);
  staggerIn(root);
}
