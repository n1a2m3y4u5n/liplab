// RK3 · 독화 랭킹전 결과 — 이번 기록 · 내 최고 기록 · 리그 내 내 앞뒤 순위만 · 어려웠던 말 3개(카드에 담기) · 리더보드 단추
import { button, doka, icon, esc } from '../components.js';
import { RANK_SEASON } from '../data.js';
import { staggerIn } from '../motion.js';
import {
  ensureGm1CSS, getRankLastScore, getRankBestScore, getRankJoined, getRankHideOthers,
  getRankHardWords, getSavedCardSet, getThisWeekLeague, dokaMiniAvatar, bindSaveCardButtons,
} from './play-gm1-shared.js';

export function render() {
  ensureGm1CSS();
  const myScore = getRankLastScore();
  const myBest = getRankBestScore();
  const joined = getRankJoined();
  const hideOthers = getRankHideOthers();
  const hardWords = getRankHardWords();
  const savedSet = getSavedCardSet();

  const league = getThisWeekLeague();
  const meIdx = league.findIndex((p) => p.isMe);
  const start = meIdx >= 0 ? Math.max(0, Math.min(league.length - 3, meIdx - 1)) : 0;
  const neighbors = meIdx >= 0 ? league.slice(start, start + 3) : [];

  const neighborHtml = hideOthers
    ? `<div class="gm1-optin-banner">
        <span style="font-size:15px;font-weight:700;color:var(--c-ink)">순위 숨기기가 켜져 있어 내 기록만 표시해요.</span>
        <span class="gm1-tag num" data-tone="brand">내 최고 ${myBest}문제</span>
      </div>`
    : !joined
      ? `<div class="gm1-optin-banner">
          <span style="font-size:15px;font-weight:700;color:var(--c-ink)">참여가 꺼져 있어 내 기록만 저장됐어요.</span>
          <a class="gm1-hard-btn" href="#/rank/board">리더보드에서 참여 켜기</a>
        </div>`
      : `<div class="gm1-hard-list" aria-label="내 앞뒤 순위">
          ${neighbors.map((p) => `
            <div class="gm1-lb-row gm1-rank-res-row${p.isMe ? ' is-me' : p.zone === 'up' ? ' is-up' : ''}">
              <span class="gm1-lb-row__rank num">${p.rank}</span>
              <span class="gm1-lb-row__avatar">${dokaMiniAvatar(p.acc, { size: 32, paletteIdx: p.pal })}</span>
              <span class="gm1-lb-row__nick">${esc(p.nick)}${p.isMe ? ' (나)' : ''}</span>
              <span class="gm1-lb-row__score num">${p.score}문제</span>
            </div>
          `).join('')}
        </div>`;

  const hardRows = hardWords.slice(0, 3).map((w, i) => {
    const saved = savedSet.has(w);
    return `<div class="gm1-hard-row">
      <span class="gm1-hard-row__txt">${esc(w)}</span>
      <button type="button" class="gm1-hard-btn${saved ? ' is-saved' : ''}" data-save-card="${esc(w)}" data-save-kind="독화 랭킹전" id="rk-save-${i}">
        ${icon(saved ? 'check' : 'cards', { size: 'xs' })}
        <span>${saved ? '담았어요' : '카드에 담기'}</span>
      </button>
    </div>`;
  }).join('');

  return `<div class="page gm1-page">
    <div class="gm1-shell">
      <section class="gm1-hero-box" data-type="lips" data-stagger aria-label="이번 경기 점수">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center">
          <span class="gm1-tag" data-tone="lips">${esc(RANK_SEASON.league)}</span>
          <span class="gm1-tag num">${RANK_SEASON.daysLeft}일 뒤 마감</span>
        </div>
        ${doka({ pose: 'cheer', size: 102, label: '응원하는 도카' })}
        <h1 class="gm1-title">60초 경기를 마쳤어요</h1>
        <div class="gm1-result-score">
          <span class="gm1-result-num num">${myScore}</span>
          <span class="gm1-result-unit">문제</span>
        </div>
        <div class="gm1-stat-pair">
          <div class="gm1-stat-box">
            <span class="gm1-stat-box__k">내 최고 기록</span>
            <span class="gm1-stat-box__v num">${myBest}문제</span>
          </div>
          <div class="gm1-stat-box">
            <span class="gm1-stat-box__k">이번 주 순위</span>
            <span class="gm1-stat-box__v num">${joined && !hideOthers && meIdx >= 0 ? `${meIdx + 1}위 / 30명` : '비공개'}</span>
          </div>
        </div>
      </section>

      <section class="gm1-card" data-stagger aria-label="내 앞뒤 순위와 어려웠던 말">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <h2 class="t-section">내 리그 앞뒤 순위</h2>
          <a class="btn-head-link" href="#/rank/board">리더보드 ›</a>
        </div>
        ${neighborHtml}

        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:2px">
          <h2 class="t-section">어려웠던 말 3개</h2>
          <span class="t-meta">카드로 복습</span>
        </div>
        <div class="gm1-hard-list">${hardRows}</div>

        <div class="gm1-actions" style="margin-top:2px">
          ${button({ label: '한 판 더 하기', variant: 'primary', icon: 'replay', href: '#/rank/play', block: true })}
          <div class="gm1-actions-sub">
            ${button({ label: '리더보드', variant: 'secondary', icon: 'chart', href: '#/rank/board', block: true })}
            ${button({ label: '놀이로', variant: 'secondary', href: '#/play', block: true })}
          </div>
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
  bindSaveCardButtons(root);
}
