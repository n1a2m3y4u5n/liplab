// RK4 · 독화 랭킹전 리더보드 — 30명 리그 · 내 리그/지난주/명예의 전당 · 2D 도카 프로필 · 내 줄 하단 고정 · 모바일 즉시 경기 시작
import { appHeader, button, icon, openModal, toast, esc } from '../components.js';
import { RANK_SEASON } from '../data.js';
import { haptic, staggerIn } from '../motion.js';
import {
  ensureGm1CSS, dokaMiniAvatar, getRankJoined, setRankJoined, getRankHideOthers, setRankHideOthers,
  getRankNickname, setRankNickname, generateNickname, getRankBestScore,
  getThisWeekLeague, getLastWeekLeague, HALL_OF_FAME,
} from './play-gm1-shared.js';

function renderPodium(top3) {
  if (!top3 || top3.length < 3) return '';
  const order = [
    { item: top3[1], cls: 'is-2', rank: '2위' },
    { item: top3[0], cls: 'is-1', rank: '1위' },
    { item: top3[2], cls: 'is-3', rank: '3위' },
  ];
  return `<section class="gm1-podium-card" aria-label="1위부터 3위 시상대">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
      <h2 class="t-section">${esc(RANK_SEASON.league)} 상위 3명</h2>
      <span class="gm1-meta-line">${icon('speaker-off', { size: 'xs' })}<span>소리 꺼짐</span></span>
    </div>
    <div class="gm1-podium-row">
      ${order.map(({ item, cls, rank }) => `
        <div class="gm1-podium-slot">
          ${dokaMiniAvatar(item.acc, { size: cls === 'is-1' ? 46 : 38, paletteIdx: item.pal })}
          <span class="gm1-podium-nick">${esc(item.nick)}</span>
          <div class="gm1-podium-step ${cls}">
            <span class="gm1-podium-rank num">${rank}</span>
            <span class="gm1-podium-pts num">${item.score}문제</span>
          </div>
        </div>
      `).join('')}
    </div>
  </section>`;
}

function renderLeagueList(players) {
  const rows = [];
  players.forEach((p, idx) => {
    if (idx === 0) {
      rows.push(`<div class="gm1-lb-zone-label is-up"><span>승급 구역</span><span>위 5명</span></div>`);
    }
    if (idx === players.length - 5) {
      rows.push(`<div class="gm1-lb-zone-label is-keep"><span>유지 구역</span><span>강등 없이 그대로 도전</span></div>`);
    }
    const zoneCls = p.isMe ? ' is-me' : (p.zone === 'up' ? ' is-up' : p.zone === 'keep' ? ' is-keep' : '');
    rows.push(`<div class="gm1-lb-row${zoneCls}" data-rank="${p.rank}">
      <span class="gm1-lb-row__rank num">${p.rank}</span>
      <span class="gm1-lb-row__avatar">${dokaMiniAvatar(p.acc, { size: 36, paletteIdx: p.pal })}</span>
      <span class="gm1-lb-row__nick">${esc(p.nick)}${p.isMe ? ' (나)' : ''}</span>
      <span class="gm1-lb-row__score num">${p.score}문제</span>
    </div>`);
  });
  return rows.join('');
}

function renderHallOfFame() {
  return HALL_OF_FAME.map((h) => `
    <div class="gm1-hof-row">
      <span class="gm1-lb-row__avatar">${dokaMiniAvatar(h.acc, { size: 38, paletteIdx: h.pal })}</span>
      <div class="gm1-hof-main">
        <span class="gm1-hof-top">${esc(h.season)} · ${esc(h.league)}</span>
        <span class="gm1-hof-nick">${esc(h.nick)}</span>
      </div>
      <span class="gm1-lb-row__score num">${h.score}문제</span>
    </div>
  `).join('');
}

function renderBoardContent(tab) {
  const joined = getRankJoined();
  const hideOthers = getRankHideOthers();
  const myNick = getRankNickname();
  const myBest = getRankBestScore();
  const myAcc = localStorage.getItem('liplab.doka.acc') || 'cap';
  const isHof = tab === 'hof';

  const listData = tab === 'last' ? getLastWeekLeague() : getThisWeekLeague();
  const myEntry = listData.find((p) => p.isMe);

  const sidePanel = `
    <div class="gm1-lb-side">
      ${!isHof && !hideOthers ? renderPodium(listData.slice(0, 3)) : ''}

      <section class="gm1-card gm1-lb-meta-card" style="padding:20px;gap:14px" aria-label="공정 경기와 내 정보">
        <strong style="font-size:18px;color:var(--c-ink)">${esc(myNick)}</strong>
        <div class="gm1-stat-pair">
          <div class="gm1-stat-box">
            <span class="gm1-stat-box__k">참여 상태</span>
            <span class="gm1-stat-box__v">${joined ? '참여 중' : '참여 꺼짐'}</span>
          </div>
          <div class="gm1-stat-box">
            <span class="gm1-stat-box__k">내 최고 기록</span>
            <span class="gm1-stat-box__v num">${myBest}문제</span>
          </div>
        </div>
        <p style="font-size:15px;font-weight:600;color:var(--c-ink-2);margin:0;line-height:1.45">
          소리 없이 입모양만 보고 같은 세트로 겨뤄요. 청력·기기·나이는 보이지 않아요.
        </p>
        ${button({ label: '60초 경기 시작', variant: 'primary', icon: 'play-fill', href: '#/rank/play?auto=play', block: true })}
      </section>
    </div>
  `;

  let listBody = '';
  let headTitle = tab === 'this' ? `이번 주 ${RANK_SEASON.league} · 30명` : tab === 'last' ? '지난주 리그 · 30명' : '시즌별 리그 1위';

  const mobileStartBar = `<div class="gm1-lb-mob-cta">
    <span style="font-size:15px;font-weight:600;color:var(--c-ink-2);text-align:center">소리 꺼짐 · 청력·기기·나이 비공개</span>
    ${button({ label: '60초 경기 시작', variant: 'primary', icon: 'play-fill', href: '#/rank/play?auto=play', block: true })}
  </div>`;

  if (hideOthers) {
    headTitle = '순위 숨기기 켜짐';
    listBody = `<div class="gm1-lb-scroll" style="justify-content:center">
      <div class="gm1-optin-banner" style="flex-direction:column;align-items:flex-start;gap:10px">
        <strong style="font-size:17px;color:var(--c-ink)">내 기록만 보고 있어요</strong>
        <p style="font-size:15px;color:var(--c-ink-2);margin:0">다른 사람 순위는 숨겨 두었어요. 언제든 위 단추에서 다시 켤 수 있어요.</p>
        <div class="gm1-lb-row is-me" style="width:100%">
          <span class="gm1-lb-row__rank num">나</span>
          <span class="gm1-lb-row__avatar">${dokaMiniAvatar(myAcc, { size: 36, paletteIdx: 0 })}</span>
          <span class="gm1-lb-row__nick">${esc(myNick)}</span>
          <span class="gm1-lb-row__score num">${myBest}문제</span>
        </div>
      </div>
    </div>
    <div class="gm1-lb-sticky-me only-mobile">${mobileStartBar}</div>`;
  } else if (isHof) {
    listBody = `<div class="gm1-lb-scroll" aria-label="명예의 전당 목록">${renderHallOfFame()}</div>
      <div class="gm1-lb-sticky-me only-mobile">${mobileStartBar}</div>`;
  } else {
    const optinBar = !joined
      ? `<div class="gm1-optin-banner" style="margin-bottom:4px">
          <span style="font-size:15px;font-weight:700;color:var(--c-ink)">참여가 꺼져 있어 내 이름은 빠졌어요</span>
          <button type="button" class="gm1-hard-btn" id="lb-join-now">참여 켜기</button>
        </div>`
      : '';
    const stickyMe = joined && myEntry
      ? `<div class="gm1-lb-sticky-me" aria-label="내 순위 고정 줄">
          <div class="gm1-lb-row is-me">
            <span class="gm1-lb-row__rank num">${myEntry.rank}</span>
            <span class="gm1-lb-row__avatar">${dokaMiniAvatar(myEntry.acc, { size: 36, paletteIdx: myEntry.pal })}</span>
            <span class="gm1-lb-row__nick">${esc(myEntry.nick)} (나)</span>
            <span class="gm1-lb-row__score num">${myEntry.score}문제</span>
          </div>
          ${mobileStartBar}
        </div>`
      : `<div class="gm1-lb-sticky-me only-mobile">${mobileStartBar}</div>`;

    listBody = `<div class="gm1-lb-scroll" id="lb-scroll-list" aria-label="30명 순위표">
        ${optinBar}
        ${renderLeagueList(listData)}
      </div>
      ${stickyMe}`;
  }

  return `<div class="gm1-lb-body${isHof ? ' is-hof' : ''}">
    ${sidePanel}
    <section class="gm1-lb-list-card${isHof ? ' is-hof' : ''}" aria-label="순위 목록">
      <div class="gm1-lb-list-head">
        <h2 class="t-section">${esc(headTitle)}</h2>
        <span class="gm1-meta-line">문제 수 기준</span>
      </div>
      ${listBody}
    </section>
  </div>`;
}

export function render() {
  ensureGm1CSS();
  const hideOthers = getRankHideOthers();
  return `<div class="page gm1-lb-page">
    ${appHeader({ title: '독화 랭킹전 리더보드', back: '#/rank', settings: false })}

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

    <div id="lb-content" style="display:flex;flex-direction:column;flex:1 1 0;min-height:0">${renderBoardContent('this')}</div>
  </div>`;
}

export function mount(root) {
  let activeTab = 'this';

  const repaint = () => {
    const slot = root.querySelector('#lb-content');
    if (!slot) return;
    slot.innerHTML = renderBoardContent(activeTab);
    slot.querySelector('#lb-join-now')?.addEventListener('click', () => {
      setRankJoined(true);
      haptic('ok');
      toast('독화 랭킹전 참여가 켜졌어요', { icon: 'check-circle' });
      repaint();
    });
  };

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
    toast(next ? '다른 사람 순위를 숨겼어요' : '리그 순위를 다시 보여 드려요', { icon: 'info' });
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

  repaint();
  staggerIn(root);
}
