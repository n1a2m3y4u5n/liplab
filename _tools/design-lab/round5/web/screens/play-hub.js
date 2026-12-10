// G0 · 놀이 허브 — 대표 놀이 4종(상황 챌린지 8개 상황 포함) + 4종 추가 놀이(길 찾기·스무고개·소리 숨은그림·수수께끼·속담) + 독화 랭킹전
import { appHeader, visIllust, icon, esc } from '../components.js';
import { PLAY_GAMES, PLAY_EXTRA_GAMES, RANK_SEASON } from '../data.js';
import { staggerIn } from '../motion.js';

export function render() {
  const liveBest = (g) => {
    if (g.id === 'quiz') return `최고 ${localStorage.getItem('liplab.best.quiz') || '14'}문제`;
    if (g.id === 'ball') return `최고 ${localStorage.getItem('liplab.best.ball') || '120'}m`;
    if (g.id === 'situation') return `8개 장소 · 최고 ${localStorage.getItem('liplab.best.situation') || '12'}손님`;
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

  return `<div class="page">
    ${appHeader({ title: '놀이', settings: true })}

    <div class="v4-grid-2">${gameCards}</div>

    <section aria-label="더 즐길 놀이" data-stagger style="display:flex;flex-direction:column;gap:12px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
        <h2 class="t-section">가볍게 즐기는 놀이</h2>
        <span class="v4-inline-chip">내 최고 기록만 저장</span>
      </div>
      <div class="v4-extra-game-grid">${extraTiles}</div>
    </section>

    <a class="v4-theme-card" style="background:var(--grad-hero-lips)" href="#/rank" data-stagger data-ripple>
      <div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="v4-kicker" data-type="lips">소리 꺼짐 · 공정 경기</span>
          <span class="v4-inline-chip num">${esc(RANK_SEASON.name)} · ${RANK_SEASON.daysLeft}일 남음</span>
        </div>
        <h3 class="v4-theme-card__title">독화 랭킹전 · ${esc(RANK_SEASON.league)}</h3>
      </div>
      <div style="display:flex;align-items:center;gap:12px">
        <div class="v4-theme-card__art">${visIllust('intro-feat-lipread', { decorative: true })}</div>
        ${icon('arrow-right', { size: 'sm' })}
      </div>
    </a>
  </div>`;
}

export function mount(root) { staggerIn(root); }
