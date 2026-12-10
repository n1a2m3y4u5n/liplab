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
  const inKeepZone = meIdx >= league.length - 5;
  const start = meIdx >= 0 ? Math.max(0, Math.min(league.length - 3, meIdx - 1)) : 0;
  const neighbors = meIdx >= 0 ? league.slice(start, start + 3) : [];
  const rankSummary = !joined || hideOthers || meIdx < 0
    ? '비공개'
    : inKeepZone
      ? '그대로 자리'
      : meIdx < 5
        ? `올라가는 자리 · ${meIdx + 1}위`
        : `${meIdx + 1}위 / 30명`;

  const neighborHtml = hideOthers
    ? `<div class="gm1-optin-banner">
        <span style="font-size:15px;font-weight:700;color:var(--c-ink)">순위 숨기기가 켜져 있어 내 기록만 표시해요.</span>
      </div>`
    : !joined
      ? `<div class="gm1-optin-banner">
          <span style="font-size:15px;font-weight:700;color:var(--c-ink)">참여가 꺼져 있어 내 기록만 저장됐어요.</span>
          <a class="gm1-hard-btn" href="#/rank/board">리더보드에서 참여 켜기</a>
        </div>`
      : inKeepZone
        ? `<div class="gm1-optin-banner" style="flex-direction:column;align-items:flex-start;gap:8px">
            <strong style="font-size:16px;color:var(--c-ink)">강등 없이 이번 주 계속 도전할 수 있어요</strong>
            <span style="font-size:15px;color:var(--c-ink-2)">한 판 더 풀면 이번 주 최고 기록이 바로 올라가요.</span>
          </div>`
        : `<div class="gm1-hard-list" aria-label="내 앞뒤 순위">
            ${neighbors.map((p) => `
              <div class="gm1-lb-row${p.isMe ? ' is-me' : p.zone === 'up' ? ' is-up' : ''}">
                <span class="gm1-lb-row__rank num">${p.rank}</span>
                <span class="gm1-lb-row__avatar">${dokaMiniAvatar(p.nick, { size: 36 })}</span>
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

  const heroPose = myScore >= 10 ? 'cheer' : myScore > 0 ? 'happy' : 'rest';
  const heroTitle = myScore >= 10 ? '멋지게 경기를 마쳤어요!' : myScore > 0 ? '60초 경기를 마쳤어요' : '첫 몸풀기를 마쳤어요';

  return `<div class="page gm1-page">
    <div class="gm1-shell">
      <section class="gm1-hero-box" data-type="lips" data-stagger aria-label="이번 경기 점수">
        <span class="gm1-meta-line" data-tone="lips">${esc(RANK_SEASON.league)} · ${RANK_SEASON.daysLeft}일 뒤 마감</span>
        ${doka({ pose: heroPose, size: 108, label: '도카' })}
        <h1 class="gm1-title">${heroTitle}</h1>
        <div class="gm1-result-score">
          <span class="gm1-result-num num">${myScore}</span>
          <span class="gm1-result-unit">문제</span>
        </div>
        <div class="gm1-stat-pair">
          <div class="gm1-stat-box">
            <span class="gm1-stat-box__k">이번 주 최고</span>
            <span class="gm1-stat-box__v num">${myBest}문제</span>
          </div>
          <div class="gm1-stat-box">
            <span class="gm1-stat-box__k">이번 주 구역</span>
            <span class="gm1-stat-box__v num">${rankSummary}</span>
          </div>
        </div>
      </section>

      <section class="gm1-card" data-stagger aria-label="내 앞뒤 순위와 어려웠던 말">
        <div style="display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <h2 class="t-section">내 리그 앞뒤 순위</h2>
            <a class="btn-head-link" style="font-size:15px;padding:8px 14px" href="#/rank/board?game=lipread">리더보드 ›</a>
          </div>
          ${neighborHtml}
        </div>

        <div style="display:flex;flex-direction:column;gap:8px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <h2 class="t-section">어려웠던 말 ${hardWords.slice(0, 3).length}개</h2>
            <span class="t-meta" style="font-size:15px">카드로 복습</span>
          </div>
          <div class="gm1-hard-list">${hardRows}</div>
        </div>

        <div class="gm1-actions">
          ${button({ label: '한 판 더 하기', variant: 'primary', icon: 'replay', href: '#/rank/play', block: true })}
          <div class="gm1-actions-sub">
            ${button({ label: '리더보드', variant: 'secondary', icon: 'chart', href: '#/rank/board?game=lipread', block: true })}
            ${button({ label: '놀이로 돌아가기', variant: 'secondary', href: '#/play', block: true })}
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
