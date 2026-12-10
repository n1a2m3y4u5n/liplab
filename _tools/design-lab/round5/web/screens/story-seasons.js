// ST1 · 스토리 모드 시즌 고르기 · 이어 볼 시즌 · 화 세로 단계표
import { appHeader, button, icon, esc } from '../components.js';
import { staggerIn, haptic } from '../motion.js';
import {
  STORY_SEASONS,
  getSeason,
  creditLine,
  loadProgress,
  isEpisodeDone,
  seasonDoneCount,
} from './story-data.js';
import { ensureStoryCSS, seasonCoverArt, SEASON_PALETTES } from './story-art.js';

function renderHero(season, progress) {
  const pal = SEASON_PALETTES[season.n] || SEASON_PALETTES[1];
  const nextEp = season.episodes.find((e) => !isEpisodeDone(progress, season.n, e.n)) || season.episodes[0];
  const doneCnt = seasonDoneCount(progress, season);
  const statusLabel = season.ready ? '지금 보기' : '곧 열림';

  return `<section class="st-hero" aria-label="이어 볼 시즌" style="--st-pal-bg:${pal.bg}">
    <div class="st-hero__body">
      <div class="st-hero__meta">
        <span class="st-num-tag num">시즌 ${season.n}</span>
        <span class="st-state-tag ${season.ready ? 'is-ready' : 'is-soon'}">${statusLabel}</span>
        <span class="st-sec-count num">${doneCnt}/${season.episodeCount}화</span>
      </div>
      <h2 class="st-hero__title">${esc(season.title)}</h2>
      <p class="st-hero__credit">${esc(creditLine(season))}</p>
      <div class="st-hero__actions">
        ${season.ready
          ? button({
              label: `${nextEp.n}화 이어 보기`,
              variant: 'primary',
              icon: 'play-fill',
              href: `#/story/intro?s=${season.n}&ep=${nextEp.n}`,
            })
          : button({
              label: '줄거리 먼저 보기',
              variant: 'secondary',
              href: `#/story/intro?s=${season.n}&ep=1`,
            })}
      </div>
    </div>
    <div class="st-hero__art">${seasonCoverArt(season.n)}</div>
  </section>`;
}

function renderSeasonTiles(selectedNum) {
  return STORY_SEASONS.map((s) => {
    const sel = s.n === selectedNum;
    const statusText = s.ready ? '지금 보기' : '곧 열림';
    return `<button type="button" class="st-season-tile${sel ? ' is-selected' : ''}" data-season="${s.n}" aria-pressed="${sel}" data-ripple>
      <div class="st-season-tile__art">
        ${seasonCoverArt(s.n)}
        <span class="st-season-tile__badge ${s.ready ? 'is-ready' : 'is-soon'}">${statusText}</span>
      </div>
      <div class="st-season-tile__foot">
        <span class="st-season-tile__num num">시즌 ${s.n} · ${s.episodeCount}화</span>
        <strong class="st-season-tile__name">${esc(s.title)}</strong>
        <span class="st-season-tile__work">${esc(s.originalWork)}</span>
      </div>
    </button>`;
  }).join('');
}

function renderStepper(season, progress) {
  const firstUndone = season.episodes.find((e) => !isEpisodeDone(progress, season.n, e.n))?.n || 1;
  const rows = season.episodes.map((ep) => {
    const done = isEpisodeDone(progress, season.n, ep.n);
    const cur = season.ready && !done && ep.n === firstUndone;
    const isSoon = !season.ready;
    const cls = isSoon ? 'is-soon' : done ? 'is-done' : cur ? 'is-current' : 'is-next';
    const dotInner = done ? icon('check', { size: 'xs' }) : `<span class="num">${ep.n}</span>`;
    const tag = isSoon ? '곧 열림' : done ? '다시 보기' : cur ? '이어 보기' : '보기';
    const inner = `
      <span class="st-step-rail" aria-hidden="true">
        <span class="st-step-dot">${dotInner}</span>
      </span>
      <span class="st-step-main">
        <strong class="st-step-title">${esc(ep.title)}</strong>
      </span>
      <span class="st-step-right">
        <span>${tag}</span>
        ${isSoon ? '' : icon('caret-right', { size: 'xs' })}
      </span>
    `;
    return isSoon
      ? `<div class="st-step-row ${cls}">${inner}</div>`
      : `<a class="st-step-row ${cls}" href="#/story/intro?s=${season.n}&ep=${ep.n}" data-ripple>${inner}</a>`;
  }).join('');

  return `<section class="st-ep-panel" aria-label="화 목록">
    <div class="st-sec-head" style="margin-bottom:4px">
      <h2 class="st-sec-title">시즌 ${season.n} 화 목록</h2>
      <span class="st-sec-count num">${season.ready ? `${seasonDoneCount(progress, season)}/${season.episodeCount}화 마침` : `총 ${season.episodeCount}화 · 곧 열림`}</span>
    </div>
    <div class="st-ep-scroll">
      <div class="st-stepper">${rows}</div>
    </div>
  </section>`;
}

export function render(ctx) {
  ensureStoryCSS();
  const progress = loadProgress();
  const qSeason = Number(ctx?.query?.get('s'));
  const selected = getSeason(qSeason || progress.lastSeason || 1);

  return `<div class="page st-page">
    ${appHeader({ title: '스토리 모드', back: '#/practice', settings: false })}

    <div class="st-hub-grid" id="st-hub-grid">
      <div class="st-hub-left">
        <div id="st-hero-slot" data-stagger>${renderHero(selected, progress)}</div>

        <section aria-label="시즌 고르기" data-stagger>
          <div class="st-sec-head">
            <h2 class="st-sec-title">고전 시즌 6편</h2>
            <span class="st-sec-count num">시즌 1~3 지금 보기 · 4~6 곧 열림</span>
          </div>
          <div class="st-season-grid" id="st-season-grid">
            ${renderSeasonTiles(selected.n)}
          </div>
        </section>
      </div>

      <div id="st-ep-slot" data-stagger>
        ${renderStepper(selected, progress)}
      </div>
    </div>

    <footer class="st-credit-foot" id="st-credit-foot">
      <span>${esc(creditLine(selected))}</span>
      <a href="#/settings/help" style="color:var(--c-ink-2);text-decoration:underline;font-weight:700">원작 안내</a>
    </footer>
  </div>`;
}

export function mount(root) {
  const progress = loadProgress();
  const grid = root.querySelector('#st-season-grid');
  const heroSlot = root.querySelector('#st-hero-slot');
  const epSlot = root.querySelector('#st-ep-slot');
  const creditEl = root.querySelector('#st-credit-foot span');

  const selectSeason = (num) => {
    const season = getSeason(num);
    if (heroSlot) heroSlot.innerHTML = renderHero(season, progress);
    if (epSlot) epSlot.innerHTML = renderStepper(season, progress);
    if (creditEl) creditEl.textContent = creditLine(season);
    grid?.querySelectorAll('[data-season]').forEach((btn) => {
      const on = Number(btn.dataset.season) === season.n;
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    haptic('select');
  };

  grid?.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-season]');
    if (!btn) return;
    selectSeason(Number(btn.dataset.season));
  });

  staggerIn(root);
}
