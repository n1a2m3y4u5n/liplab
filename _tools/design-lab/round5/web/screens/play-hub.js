// G0 · 놀이 허브 — 대표 놀이 4종(내 최고 기록만, 타인 순위 없음) + 별도 독화 랭킹전 입구
import { appHeader, visIllust, icon, esc } from '../components.js';
import { PLAY_GAMES, RANK_SEASON } from '../data.js';
import { staggerIn } from '../motion.js';

export function render() {
  const gameCards = PLAY_GAMES.map((g) => `
    <a class="v4-game-card" href="${esc(g.href)}" data-stagger data-ripple>
      <div class="v4-game-card__art v4-wash" data-type="${g.type}">
        ${visIllust(g.illust, { decorative: true })}
      </div>
      <div class="v4-game-card__body">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <span class="v4-kicker" data-type="${g.type}">${esc(g.tag)}</span>
          ${icon('arrow-right', { size: 'sm' })}
        </div>
        <h2 style="font-size:20px;font-weight:800;color:var(--c-ink);margin-top:6px">${esc(g.title)}</h2>
        <p class="t-meta num" style="color:var(--c-brand-ink);font-weight:700">${esc(g.best)}</p>
      </div>
    </a>
  `).join('');

  return `<div class="page">
    ${appHeader({ title: '놀이', back: '#/practice', settings: false })}

    <div class="v4-grid-2">${gameCards}</div>

    <a class="v4-theme-card" style="background:var(--grad-hero-lips);margin-top:4px" href="#/rank" data-stagger data-ripple>
      <div>
        <span class="v4-kicker" data-type="lips">소리 꺼짐 · 공정 경기</span>
        <h3 class="v4-theme-card__title">독화 랭킹전 · ${esc(RANK_SEASON.league)}</h3>
        <p class="t-meta" style="margin-top:4px">${esc(RANK_SEASON.name)} · ${RANK_SEASON.daysLeft}일 남음 · 원할 때만 참여</p>
      </div>
      <div class="v4-theme-card__art">${visIllust('intro-feat-lipread', { decorative: true })}</div>
    </a>
  </div>`;
}

export function mount(root) { staggerIn(root); }
