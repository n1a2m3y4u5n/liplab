// RK3 · 독화 랭킹전 결과 — 내 점수 & 최고 기록 + 내 리그 위아래 몇 명만(닉네임) + 승급·유지 예상 (전체 순위표·하위 강조 금지)
import { button, doka, esc } from '../components.js';
import { RANK_SEASON } from '../data.js';
import { staggerIn } from '../motion.js';

export function render() {
  const myScore = Number(localStorage.getItem('liplab.rank.last') || RANK_SEASON.myScore);
  const myBest = Math.max(myScore, RANK_SEASON.myBest);

  const rows = RANK_SEASON.neighbors.map((n) => {
    const score = n.isMe ? myScore : n.score;
    const tag = n.zone === 'up'
      ? '<span class="v4-zone-tag is-up">승급 예상</span>'
      : n.isMe
        ? '<span class="v4-zone-tag is-up">1문제 더 맞히면 승급</span>'
        : '<span class="v4-zone-tag is-keep">리그 유지</span>';
    return `<div class="v4-rank-row${n.isMe ? ' is-me' : ''}">
      <span style="color:var(--c-ink)">${esc(n.nick)}</span>
      <span style="display:flex;align-items:center;gap:10px">
        ${tag}
        <span class="num" style="font-size:18px;color:var(--c-ink)">${score}점</span>
      </span>
    </div>`;
  }).join('');

  return `<div class="page">
    <div class="v4-ob-shell" style="max-width:1120px">
      <section class="v4-ob-visual" style="background:var(--grad-hero-listen)" data-stagger aria-label="내 경기 점수">
        <span class="v4-kicker">${esc(RANK_SEASON.league)}</span>
        ${doka({ pose: 'cheer', size: 108, label: '응원하는 도카' })}
        <div>
          <span class="v4-big-num num">${myScore}</span><span class="v4-big-unit">점</span>
        </div>
        <p class="t-meta num" style="font-weight:700;color:var(--c-brand-ink)">내 최고 기록 ${myBest}점 · 승급 구간 바로 아래</p>
      </section>

      <section class="v4-surface" style="padding:26px;display:flex;flex-direction:column;gap:16px" data-stagger aria-label="내 리그 주변 기록">
        <div style="display:flex;align-items:baseline;justify-content:space-between">
          <h2 class="t-section">내 리그 주변</h2>
          <span class="t-meta">${RANK_SEASON.daysLeft}일 뒤 마감</span>
        </div>
        <div class="v4-rank-list">${rows}</div>
        <div class="v4-ob-actions" style="margin-top:6px">
          ${button({ label: '한 판 더 하기', variant: 'primary', icon: 'replay', href: '#/rank/play' })}
          ${button({ label: '놀이로 돌아가기', variant: 'secondary', href: '#/play' })}
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root) { staggerIn(root); }
