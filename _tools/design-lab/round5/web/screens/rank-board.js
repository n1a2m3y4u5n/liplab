// RK4 · 놀이별 랭킹 리더보드 — 4종 놀이 칩(독화 랭킹전·스무고개·수수께끼·속담·길 찾기) + 30명 리그 · 내 리그/지난주/명예의 전당
import { appHeader, button, icon, openModal, toast, esc } from '../components.js';
import { RANK_SEASON } from '../data.js';
import { haptic, staggerIn } from '../motion.js';
import { ensureGm1CSS, dokaMiniAvatar } from './play-gm1-shared.js';
import {
  RANK_GAME_ORDER,
  RANK_GAMES,
  normalizeRankGameId,
  getRankNickname,
  setRankNickname,
  generateNickname,
  getRankHideOthers,
  setRankHideOthers,
  getGameRankJoined,
  setGameRankJoined,
  getGameRankRecord,
  getGameLeague,
  getGameHallOfFame,
  nickColorIndex,
} from './play-rank-data.js';

function renderPodium(cfg, top3) {
  if (!top3 || top3.length < 3) return '';
  const order = [
    { item: top3[1], cls: 'is-2', rank: '2위' },
    { item: top3[0], cls: 'is-1', rank: '1위' },
    { item: top3[2], cls: 'is-3', rank: '3위' },
  ];
  return `<section class="gm1-podium-card" aria-label="1위부터 3위 시상대">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
      <h2 class="t-section">${esc(cfg.league)} 상위 3명</h2>
      <span class="gm1-meta-line">${icon('speaker-off', { size: 'xs' })}<span>소리 꺼짐</span></span>
    </div>
    <div class="gm1-podium-row">
      ${order.map(({ item, cls, rank }) => `
        <div class="gm1-podium-slot">
          ${dokaMiniAvatar(item.nick, { size: cls === 'is-1' ? 46 : 38 })}
          <span class="gm1-podium-nick">${esc(item.nick)}</span>
          <div class="gm1-podium-step ${cls}">
            <span class="gm1-podium-rank num">${rank}</span>
            <span class="gm1-podium-pts num">${esc(cfg.formatShort(item.score))}</span>
          </div>
        </div>
      `).join('')}
    </div>
  </section>`;
}

function renderLeagueList(cfg, players) {
  const rows = [];
  players.forEach((p, idx) => {
    if (idx === 0) {
      rows.push(`<div class="gm1-lb-zone-label is-up"><span>올라가는 자리</span><span>위 5명</span></div>`);
    }
    if (idx === players.length - 5) {
      rows.push(`<div class="gm1-lb-zone-label is-keep"><span>그대로 자리</span><span>내려가지 않고 다시 도전</span></div>`);
    }
    const zoneCls = p.isMe ? ' is-me' : (p.zone === 'up' ? ' is-up' : p.zone === 'keep' ? ' is-keep' : '');
    rows.push(`<div class="gm1-lb-row${zoneCls}" data-rank="${p.rank}">
      <span class="gm1-lb-row__rank num">${p.rank}</span>
      <span class="gm1-lb-row__avatar">${dokaMiniAvatar(p.nick, { size: 36 })}</span>
      <span class="gm1-lb-row__nick">${esc(p.nick)}${p.isMe ? ' (나)' : ''}</span>
      <span class="gm1-lb-row__score num">${esc(cfg.formatScore(p.score, p.timeSec))}</span>
    </div>`);
  });
  return rows.join('');
}

function renderHallOfFame(cfg, hofList) {
  return hofList.map((h) => `
    <div class="gm1-hof-row">
      <span class="gm1-lb-row__avatar">${dokaMiniAvatar(h.nick, { size: 38 })}</span>
      <div class="gm1-hof-main">
        <span class="gm1-hof-top">${esc(h.season)} · ${esc(h.league)}</span>
        <span class="gm1-hof-nick">${esc(h.nick)}</span>
      </div>
      <span class="gm1-lb-row__score num">${esc(cfg.formatScore(h.score, h.timeSec))}</span>
    </div>
  `).join('');
}

function renderBoardContent(gameId, tab) {
  const cfg = RANK_GAMES[normalizeRankGameId(gameId)];
  const joined = getGameRankJoined(cfg.id);
  const hideOthers = getRankHideOthers();
  const myNick = getRankNickname();
  const rec = getGameRankRecord(cfg.id);
  const myPal = nickColorIndex(myNick);
  const isHof = tab === 'hof';

  const listData = getGameLeague(cfg.id, tab === 'last' ? 'last' : 'this');
  const myEntry = listData.find((p) => p.isMe);
  const myBestLabel = rec.hasPlayed && rec.bestScore !== null
    ? cfg.formatScore(rec.bestScore, rec.bestTime)
    : '참여 전';

  const sidePanel = `
    <div class="gm1-lb-side">
      ${!isHof && !hideOthers ? renderPodium(cfg, listData.slice(0, 3)) : ''}

      <section class="gm1-card gm1-lb-meta-card" style="padding:18px 20px;gap:12px" aria-label="공정 경기와 내 정보">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <strong style="font-size:18px;color:var(--c-ink)">${esc(myNick)}</strong>
          <button type="button" class="gm1-lb-mini-toggle" id="lb-toggle-join" aria-pressed="${joined}">
            <span>${joined ? '참여 중' : '참여 꺼짐'}</span>
          </button>
        </div>
        <div class="gm1-stat-pair">
          <div class="gm1-stat-box">
            <span class="gm1-stat-box__k">이번 주 최고</span>
            <span class="gm1-stat-box__v num" style="font-size:19px">${esc(myBestLabel)}</span>
          </div>
          <div class="gm1-stat-box">
            <span class="gm1-stat-box__k">남은 기간</span>
            <span class="gm1-stat-box__v num" style="font-size:19px">${RANK_SEASON.daysLeft}일</span>
          </div>
        </div>
        <p style="font-size:15px;font-weight:600;color:var(--c-ink-2);margin:0;line-height:1.45">
          ${esc(cfg.ruleLine)} · 청력·기기·나이 비공개
        </p>
        ${button({ label: cfg.id === 'lipread' ? '독화 랭킹전 시작' : `${cfg.chip} 랭킹전 시작`, variant: 'primary', icon: 'play-fill', href: cfg.playHref, block: true })}
      </section>
    </div>
  `;

  let listBody = '';
  let headTitle = tab === 'this'
    ? `${cfg.chip} · ${cfg.league} 30명`
    : tab === 'last'
      ? `${cfg.chip} · 지난주 30명`
      : `${cfg.chip} · 명예의 전당`;

  const mobileStartBar = `<div class="gm1-lb-mob-cta">
    <span style="font-size:13px;font-weight:600;color:var(--c-ink-2);text-align:center">${esc(cfg.ruleLine)}</span>
    ${button({ label: cfg.id === 'lipread' ? '독화 랭킹전 시작' : `${cfg.chip} 랭킹전 시작`, variant: 'primary', icon: 'play-fill', href: cfg.playHref, block: true })}
  </div>`;

  if (hideOthers) {
    headTitle = '순위 숨기기 켜짐 (전체 놀이 적용)';
    listBody = `<div class="gm1-lb-scroll" style="justify-content:center">
      <div class="gm1-optin-banner" style="flex-direction:column;align-items:flex-start;gap:10px">
        <strong style="font-size:17px;color:var(--c-ink)">내 기록만 보고 있어요</strong>
        <p style="font-size:15px;color:var(--c-ink-2);margin:0">5개 놀이 전체에서 다른 사람 순위를 숨겼어요. 위 단추에서 언제든 다시 켤 수 있어요.</p>
        <div class="gm1-lb-row is-me" style="width:100%">
          <span class="gm1-lb-row__rank num">나</span>
          <span class="gm1-lb-row__avatar">${dokaMiniAvatar(myNick, { size: 36, paletteIdx: myPal })}</span>
          <span class="gm1-lb-row__nick">${esc(myNick)}</span>
          <span class="gm1-lb-row__score num">${esc(myBestLabel)}</span>
        </div>
      </div>
    </div>
    <div class="gm1-lb-sticky-me only-mobile">${mobileStartBar}</div>`;
  } else if (isHof) {
    listBody = `<div class="gm1-lb-scroll" aria-label="명예의 전당 목록">${renderHallOfFame(cfg, getGameHallOfFame(cfg.id))}</div>
      <div class="gm1-lb-sticky-me only-mobile">${mobileStartBar}</div>`;
  } else {
    const optinBar = !joined
      ? `<div class="gm1-optin-banner" style="margin-bottom:4px">
          <span style="font-size:15px;font-weight:700;color:var(--c-ink)">참여가 꺼져 있어 내 이름은 빠졌어요</span>
          <button type="button" class="gm1-hard-btn" id="lb-join-now">참여 켜기</button>
        </div>`
      : (!rec.hasPlayed
        ? `<div class="gm1-optin-banner" style="margin-bottom:4px">
            <span style="font-size:15px;font-weight:700;color:var(--c-ink)">아직 이번 주 기록이 없어요</span>
            <a class="gm1-hard-btn" href="${esc(cfg.playHref)}">한 판 도전하기</a>
          </div>`
        : '');

    const stickyMe = joined && myEntry
      ? `<div class="gm1-lb-sticky-me" aria-label="내 순위 고정 줄">
          <div class="gm1-lb-row is-me">
            <span class="gm1-lb-row__rank num">${myEntry.rank}</span>
            <span class="gm1-lb-row__avatar">${dokaMiniAvatar(myEntry.nick, { size: 36 })}</span>
            <span class="gm1-lb-row__nick">${esc(myEntry.nick)} (나)</span>
            <span class="gm1-lb-row__score num">${esc(cfg.formatScore(myEntry.score, myEntry.timeSec))}</span>
          </div>
          ${mobileStartBar}
        </div>`
      : `<div class="gm1-lb-sticky-me only-mobile">${mobileStartBar}</div>`;

    listBody = `<div class="gm1-lb-scroll" id="lb-scroll-list" aria-label="30명 순위표">
        ${optinBar}
        ${renderLeagueList(cfg, listData)}
      </div>
      ${stickyMe}`;
  }

  return `<div class="gm1-lb-body${isHof ? ' is-hof' : ''}">
    ${sidePanel}
    <section class="gm1-lb-list-card${isHof ? ' is-hof' : ''}" aria-label="순위 목록">
      <div class="gm1-lb-list-head">
        <h2 class="t-section">${esc(headTitle)}</h2>
        <span class="gm1-meta-line">${esc(cfg.metricLabel)}</span>
      </div>
      ${listBody}
    </section>
  </div>`;
}

export function render(ctx) {
  ensureGm1CSS();
  const gameId = normalizeRankGameId(ctx?.query?.get('game'));
  const hideOthers = getRankHideOthers();

  const gameChips = RANK_GAME_ORDER.map((id) => {
    const g = RANK_GAMES[id];
    const active = id === gameId;
    return `<button type="button" class="gm1-lb-game-chip" data-rank-game="${id}" aria-pressed="${active}">
      <span>${esc(g.chip)}</span>
    </button>`;
  }).join('');

  return `<div class="page gm1-lb-page">
    ${appHeader({ title: '놀이 랭킹 리더보드', back: '#/play', settings: false })}

    <div class="gm1-lb-games" role="group" aria-label="랭킹 놀이 4종 선택" data-stagger>
      ${gameChips}
    </div>

    <div class="gm1-lb-top" data-stagger>
      <div class="gm1-lb-tabs" role="tablist" aria-label="리더보드 보기">
        <button type="button" class="gm1-lb-tab" role="tab" data-tab="this" aria-selected="true">내 리그</button>
        <button type="button" class="gm1-lb-tab" role="tab" data-tab="last" aria-selected="false">지난주</button>
        <button type="button" class="gm1-lb-tab" role="tab" data-tab="hof" aria-selected="false">명예의 전당</button>
      </div>

      <div class="gm1-lb-controls">
        <button type="button" class="gm1-lb-chip-btn" id="lb-nick-btn">
          ${icon('pencil', { size: 'xs' })}<span>닉네임 바꾸기</span>
        </button>
        <button type="button" class="gm1-lb-chip-btn" id="lb-hide-btn" aria-pressed="${hideOthers}">
          ${icon('eye', { size: 'xs' })}<span>${hideOthers ? '순위 숨김 켜짐' : '순위 숨기기'}</span>
        </button>
      </div>
    </div>

    <div id="lb-content" style="display:flex;flex-direction:column;flex:1 1 0;min-height:0">${renderBoardContent(gameId, 'this')}</div>
  </div>`;
}

export function mount(root, ctx) {
  let activeGame = normalizeRankGameId(ctx?.query?.get('game'));
  let activeTab = 'this';

  const repaint = () => {
    const slot = root.querySelector('#lb-content');
    if (!slot) return;
    slot.innerHTML = renderBoardContent(activeGame, activeTab);
    // 랭킹 참여는 닉네임 계정이 필요하다: 로그인 안 돼 있으면 로그인 화면으로 갔다가 이 리더보드로 돌아온다(서버가 꺼진 시연에서는 그대로 참여).
    const needLogin = async () => {
      const auth = window.liplabAuth;
      if (!auth?.requireLogin) return true;
      const snap = await auth.getSession?.().catch(() => null);
      if (snap?.serverDown) return true;
      return auth.requireLogin(location.hash);
    };
    slot.querySelector('#lb-join-now')?.addEventListener('click', async () => {
      if (!(await needLogin())) return;
      setGameRankJoined(activeGame, true);
      haptic('ok');
      toast(`${RANK_GAMES[activeGame].chip} 랭킹 참여가 켜졌어요`, { icon: 'check-circle' });
      repaint();
    });
    slot.querySelector('#lb-toggle-join')?.addEventListener('click', async () => {
      const next = !getGameRankJoined(activeGame);
      if (next && !(await needLogin())) return;
      setGameRankJoined(activeGame, next);
      haptic('select');
      toast(
        next ? `${RANK_GAMES[activeGame].chip} 참여가 켜졌어요` : `${RANK_GAMES[activeGame].chip} 참여가 꺼졌어요`,
        { icon: next ? 'check-circle' : 'info' },
      );
      repaint();
    });
  };

  root.querySelectorAll('[data-rank-game]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextGame = normalizeRankGameId(btn.dataset.rankGame);
      if (nextGame === activeGame) return;
      activeGame = nextGame;
      root.querySelectorAll('[data-rank-game]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      // 뒤로가기 이력을 해치지 않도록 replaceState로 쿼리만 동기화
      try {
        const nextHash = `#/rank/board?game=${activeGame}`;
        history.replaceState(null, '', nextHash);
      } catch { /* ignore */ }
      haptic('select');
      repaint();
    });
  });

  root.querySelectorAll('.gm1-lb-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab || 'this';
      root.querySelectorAll('.gm1-lb-tab').forEach((t) => t.setAttribute('aria-selected', String(t === btn)));
      haptic('select');
      repaint();
    });
  });

  const hideBtn = root.querySelector('#lb-hide-btn');
  hideBtn?.addEventListener('click', () => {
    const next = !getRankHideOthers();
    setRankHideOthers(next);
    hideBtn.setAttribute('aria-pressed', String(next));
    const sp = hideBtn.querySelector('span');
    if (sp) sp.textContent = next ? '순위 숨김 켜짐' : '순위 숨기기';
    haptic('select');
    toast(next ? '모든 놀이의 다른 사람 순위를 숨겼어요' : '모든 놀이의 리그 순위를 다시 보여 드려요', { icon: 'info' });
    repaint();
  });

  root.querySelector('#lb-nick-btn')?.addEventListener('click', () => {
    const cur = getRankNickname();
    openModal({
      title: '닉네임 바꾸기',
      body: `
        <p class="t-body" style="margin-bottom:12px">실명과 사진은 쓰지 않아요. 편한 별명을 고르거나 직접 적어 보세요.</p>
        <input type="text" id="lb-nick-input" class="field__input" value="${esc(cur)}" maxlength="14" aria-label="새 닉네임" style="width:100%;min-height:48px;padding:0 14px;border-radius:14px;border:1.5px solid var(--c-line-soft);font-size:16px;font-weight:700" />
      `,
      actions: [
        {
          label: '랜덤 추천',
          variant: 'secondary',
          onClick() {},
        },
        {
          label: '저장하기',
          variant: 'primary',
          onClick() {
            const inp = document.querySelector('#lb-nick-input');
            const saved = setRankNickname(inp?.value || cur);
            toast(`닉네임이 '${saved}'(으)로 바뀌었어요`, { icon: 'check-circle' });
            repaint();
          },
        },
      ],
    });
    const randBtn = document.querySelector('#overlay-root .modal .btn-secondary');
    if (randBtn) {
      const clone = randBtn.cloneNode(true);
      randBtn.replaceWith(clone);
      clone.addEventListener('click', () => {
        const inp = document.querySelector('#lb-nick-input');
        if (inp) inp.value = generateNickname();
        haptic('select');
      });
    }
  });

  const activeChip = root.querySelector(`[data-rank-game="${activeGame}"]`);
  if (activeChip && typeof activeChip.scrollIntoView === 'function') {
    requestAnimationFrame(() => activeChip.scrollIntoView({ behavior: 'instant', inline: 'center', block: 'nearest' }));
  }

  repaint();
  staggerIn(root);
}
