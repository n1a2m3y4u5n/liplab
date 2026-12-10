// ST4 · 스토리 화 마침 — 완주 배지 · 장면 그림 목록 · 다음 화 (도카 아이템 보상 제외)
import { appHeader, button, progress, esc } from '../components.js';
import { staggerIn } from '../motion.js';
import {
  getEpisode,
  creditLine,
  STORY_SCENE_ART,
  markEpisodeDone,
  seasonDoneCount,
} from './story-data.js';
import { ensureStoryCSS, badgeArt, sceneThumbArt, SEASON_PALETTES } from './story-art.js';

export function render(ctx) {
  ensureStoryCSS();
  const sNum = Number(ctx?.query?.get('s')) || 1;
  const epNum = Number(ctx?.query?.get('ep')) || 1;
  const { season, ep } = getEpisode(sNum, epNum);
  const prog = markEpisodeDone(season.n, ep.n);
  const doneCnt = seasonDoneCount(prog, season);
  const nextEp = season.episodes.find((e) => e.n === ep.n + 1);
  const pal = SEASON_PALETTES[season.n] || SEASON_PALETTES[1];

  // 이 화에서 열어 본 장면 그림 ID 집합
  const seenArt = new Set();
  season.episodes.forEach((e) => {
    if (e.n <= ep.n || prog.done?.[`s${season.n}-e${e.n}`]) {
      (e.scenes || []).forEach((sc) => { if (sc.artId) seenArt.add(sc.artId); });
    }
  });

  const artCards = (season.sceneArtIds || []).slice(0, 6).map((aid) => {
    const info = STORY_SCENE_ART[aid] || { id: aid, title: '이야기 장면' };
    const unlocked = seenArt.has(aid);
    return `<div class="st-art-item${unlocked ? '' : ' is-locked'}" style="--st-pal-soft:${pal.soft}">
      <div class="st-art-thumb-wrap">
        ${sceneThumbArt(aid, season.n, { unlocked })}
        <span class="st-art-chip ${unlocked ? 'is-open' : 'is-lock'}">${unlocked ? '열림' : '잠김'}</span>
      </div>
      <strong class="st-art-title">${esc(info.title)}</strong>
    </div>`;
  }).join('');

  return `<div class="page st-page st-done-page">
    ${appHeader({ title: `시즌 ${season.n} · ${ep.n}화 마침`, back: `#/story?s=${season.n}`, settings: false })}

    <div class="st-done-grid">
      <section class="st-done-left" data-stagger aria-label="화 완료와 시즌 완주 배지">
        <div class="st-hero__meta">
          <span class="st-num-tag num">시즌 ${season.n} · ${ep.n}화 완료</span>
          <span class="st-state-tag is-ready num">${doneCnt}/${season.episodeCount}화</span>
        </div>
        <h1 class="st-done-title">‘${esc(ep.title)}’을 마쳤어요</h1>

        <div class="st-badge-card" style="--st-pal-bg:${pal.bg};--st-pal-accent:${pal.accent}">
          ${badgeArt(season.n, { size: 64 })}
          <div class="st-badge-body">
            <span class="st-badge-tag">시즌 ${season.n} 완주 배지</span>
            <strong class="st-badge-name">${esc(season.badge.name)}</strong>
          </div>
        </div>

        ${nextEp ? `<div class="st-next-teaser">
          <span class="st-next-teaser__chip">다음 화 예고</span>
          <strong class="st-next-teaser__title">${nextEp.n}화 · ${esc(nextEp.title)}</strong>
        </div>` : ''}

        <div>
          <div class="st-sec-head" style="margin-bottom:6px">
            <span class="st-sec-count">시즌 완주 배지 진행</span>
            <strong class="st-sec-count num">${doneCnt} / ${season.episodeCount}화</strong>
          </div>
          ${progress({ value: doneCnt, max: season.episodeCount, size: 'tank', label: '시즌 진행률' })}
        </div>

        <div class="st-actions-row st-done-actions">
          ${nextEp
            ? button({
                label: `다음 화(${nextEp.n}화) 보기`,
                variant: 'primary',
                iconRight: 'arrow-right',
                href: `#/story/intro?s=${season.n}&ep=${nextEp.n}`,
              })
            : button({
                label: '다른 시즌 고르기',
                variant: 'primary',
                iconRight: 'arrow-right',
                href: '#/story',
              })}
          ${button({ label: '시즌 목록', variant: 'secondary', href: `#/story?s=${season.n}` })}
        </div>
      </section>

      <section class="st-done-right" data-stagger aria-label="시즌 장면 그림 목록">
        <div class="st-sec-head" style="margin-bottom:0">
          <h2 class="st-sec-title">장면 그림 목록</h2>
          <span class="st-sec-count num">${seenArt.size}/${(season.sceneArtIds || []).length}장 열림</span>
        </div>
        <div class="st-art-grid">${artCards}</div>
      </section>
    </div>

    <footer class="st-credit-foot">
      <span>${esc(creditLine(season))}</span>
    </footer>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
}
