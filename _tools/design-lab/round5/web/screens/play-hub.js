// G0 · 놀이 허브 — 대표 놀이 3종 + 가볍게 즐기는 놀이 4종 + 이번 주 랭킹(공정 4종)
import { appHeader, visIllust, icon, esc } from '../components.js';
import { PLAY_GAMES, PLAY_EXTRA_GAMES, RANK_SEASON } from '../data.js';
import { staggerIn } from '../motion.js';
import { ensureGm1CSS } from './play-gm1-shared.js';
import { RANK_GAME_ORDER, getMyRankSummary } from './play-rank-data.js';

export function render() {
  ensureGm1CSS();

  const liveBest = (g) => {
    if (g.id === 'quiz') return `연습 최고 ${localStorage.getItem('liplab.best.quiz') || '14'}문제`;
    if (g.id === 'ball') return `연습 최고 ${localStorage.getItem('liplab.best.ball') || '120'}m`;
    if (g.id === 'situation') return `가게 8곳 · 최고 ${localStorage.getItem('liplab.best.situation') || '12'}손님`;
    return g.best;
  };

  const gameCards = PLAY_GAMES.map((g) => {
    const href = g.id === 'situation' ? '#/play/situation' : g.href;
    return `
    <a class="v4-game-card" href="${esc(href)}" data-stagger data-ripple>
      <div class="v4-game-card__art v4-wash" data-type="${g.type}">
        ${visIllust(g.illust, { decorative: true })}
      </div>
      <div class="v4-game-card__body">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <span class="v4-kicker" data-type="${g.type}">${esc(g.tag)}</span>
          <span class="v4-game-best num">${esc(liveBest(g))}</span>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:4px">
          <h2 style="font-size:20px;font-weight:800;color:var(--c-ink)">${esc(g.title)}</h2>
          ${icon('arrow-right', { size: 'sm' })}
        </div>
      </div>
    </a>
  `;
  }).join('');

  const extraTiles = PLAY_EXTRA_GAMES.map((g) => `
    <a class="v4-extra-game-tile v4-wash" data-type="${g.type}" href="${esc(g.href)}" data-ripple>
      <span class="v4-extra-game-tile__top">
        <span class="v4-extra-game-tile__ico" aria-hidden="true">${icon(g.icon, { size: 'sm', fill: true })}</span>
        <span class="v4-kicker" data-type="${g.type}">${esc(g.chip)}</span>
      </span>
      <span class="v4-extra-game-tile__bottom">
        <strong class="v4-extra-game-tile__title">${esc(g.title)}</strong>
        ${icon('caret-right', { size: 'xs' })}
      </span>
    </a>
  `).join('');

  const rankRows = RANK_GAME_ORDER.map((id) => {
    const s = getMyRankSummary(id);
    const rightCell = !s.participated
      ? `<span class="gm1-hub-rank-cta">참여하기</span>`
      : s.hideOthers
        ? `<span class="gm1-hub-rank-score num">${esc(s.scoreText)}</span>`
        : `<span class="gm1-hub-rank-pos num">${s.rank <= 5 ? `올라가는 자리 · ${s.rank}위` : `${s.rank}위`}</span>
           <span class="gm1-hub-rank-score num">${esc(s.scoreText)}</span>`;

    return `<a class="gm1-hub-rank-row" href="${esc(s.game.boardHref)}" data-hub-rank="${id}" data-ripple>
      <span class="gm1-hub-rank-name">${esc(s.game.chip)}</span>
      <span class="gm1-hub-rank-right">
        ${rightCell}
        ${icon('caret-right', { size: 'xs' })}
      </span>
    </a>`;
  }).join('');

  return `<div class="page">
    ${appHeader({ title: '놀이', settings: true })}

    <div class="gm1-hub-featured-3">${gameCards}</div>

    <section aria-label="더 즐길 놀이" data-stagger style="display:flex;flex-direction:column;gap:12px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
        <h2 class="t-section">가볍게 즐기는 놀이</h2>
        <span class="v4-inline-chip">내 최고 기록 저장</span>
      </div>
      <div class="v4-extra-game-grid">${extraTiles}</div>
    </section>

    <section class="gm1-hub-rank-card" aria-label="이번 주 놀이 랭킹 4종" data-stagger>
      <div class="gm1-hub-rank-head">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <h2 class="t-section">랭킹</h2>
          <span class="gm1-meta-line">${icon('speaker-off', { size: 'xs' })}<span>소리 꺼짐 공정 경기 · ${RANK_SEASON.daysLeft}일 남음</span></span>
        </div>
        <a class="btn btn-head-link" href="#/rank/board?game=lipread">리더보드 ${icon('caret-right', { size: 'xs' })}</a>
      </div>
      <div class="gm1-hub-rank-list" role="list">
        ${rankRows}
      </div>
    </section>
  </div>`;
}

export function mount(root) { staggerIn(root); }
