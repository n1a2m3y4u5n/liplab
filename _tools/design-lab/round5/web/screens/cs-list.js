// CS3 · 내 문의 목록 (#/help/inquiries) — 상태 칩 + 줄 높이 고정, 비로그인 시 접수 번호+토큰 조회
import { appHeader, button, icon, esc } from '../components.js';
import { staggerIn, haptic } from '../motion.js';
import authClient from '../auth-client.js';
import { CATEGORY_LABEL, STATUS_LABEL, listTickets } from '../support-client.js';

function ensureAuthCss() {
  if (document.querySelector('link[href*="au-auth.css"]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./au-auth.css', import.meta.url).href;
  document.head.appendChild(l);
}

function fmtShortDate(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return `${d.getMonth() + 1}월 ${d.getDate()}일`;
  } catch {
    return '';
  }
}

export function render() {
  ensureAuthCss();
  return `<div class="page au-page">
    ${appHeader({
      title: '내 문의',
      back: '#/settings/help',
      settings: false,
      actions: `<a class="btn btn-chip is-line" href="#/help/contact?from=/help/inquiries">${icon('plus', { size: 'xs' })}<span>새 문의</span></a>`,
    })}
    <div id="cs-list-root">
      <section class="au-card"><h2 class="t-section">문의 목록을 불러오는 중…</h2></section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  const slot = root.querySelector('#cs-list-root');
  let alive = true;

  function renderGuestLookup(serverDown) {
    const warn = serverDown
      ? `<div class="au-alert au-alert--warn" role="status">${icon('warning', { size: 'sm' })}<span>${esc(authClient.SERVER_DOWN_MSG)}</span></div>`
      : '';
    slot.innerHTML = `<div class="au-grid">
      <section class="au-card" data-stagger aria-label="접수 번호로 문의 찾기">
        <h2 class="t-section">접수 번호로 찾기</h2>
        ${warn}
        <form class="au-form" id="cs-lookup-form" novalidate>
          <div class="au-field">
            <label class="au-field__label" for="cs-lk-no">접수 번호</label>
            <input class="au-input" id="cs-lk-no" type="text" placeholder="예: LP-20261210-A1B2C3" required />
            <p class="au-field__err" id="cs-lk-err-no" role="alert"></p>
          </div>
          <div class="au-field">
            <label class="au-field__label" for="cs-lk-tok">확인 코드 (이메일 링크 토큰)</label>
            <input class="au-input" id="cs-lk-tok" type="text" placeholder="안내받은 확인 코드 입력" required />
            <p class="au-field__err" id="cs-lk-err-tok" role="alert"></p>
          </div>
          <button type="submit" class="btn btn-primary is-block"><span>내 문의 열기</span></button>
        </form>
      </section>

      <section class="au-hero" data-stagger aria-label="로그인하고 문의 모아보기">
        <h2 class="au-hero__title">로그인하면 문의를 한눈에 봐요</h2>
        <div style="display:flex;flex-direction:column;gap:10px">
          ${button({ label: '로그인하고 내 문의 보기', variant: 'primary', block: true, href: '#/auth?next=/help/inquiries' })}
          ${button({ label: '새 문의 쓰기', variant: 'secondary', block: true, href: '#/help/contact?from=/help/inquiries' })}
        </div>
      </section>
    </div>`;
    staggerIn(slot);

    slot.querySelector('#cs-lookup-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const no = slot.querySelector('#cs-lk-no').value.trim();
      const tok = slot.querySelector('#cs-lk-tok').value.trim();
      const errNo = slot.querySelector('#cs-lk-err-no');
      const errTok = slot.querySelector('#cs-lk-err-tok');
      errNo.textContent = '';
      errTok.textContent = '';
      if (!no) { errNo.textContent = '접수 번호를 입력해 주세요.'; return; }
      if (!tok) { errTok.textContent = '확인 코드를 입력해 주세요.'; return; }
      haptic('select');
      ctx.go(`#/help/inquiries/lookup?no=${encodeURIComponent(no)}&t=${encodeURIComponent(tok)}`);
    });
  }

  function renderUserList(tickets) {
    if (!tickets.length) {
      slot.innerHTML = `<section class="au-card" data-stagger aria-label="문의 없음">
        <h2 class="au-hero__title">보낸 문의가 아직 없어요</h2>
        <div style="max-width:320px">
          ${button({ label: '첫 문의 쓰기', variant: 'primary', block: true, href: '#/help/contact?from=/help/inquiries', id: 'cs-empty-write' })}
        </div>
      </section>`;
      staggerIn(slot);
      return;
    }

    const rows = tickets.map((t) => `
      <a class="cs-inq-row" href="#/help/inquiries/${encodeURIComponent(t.id)}" data-ticket-no="${esc(t.ticketNo)}" data-ripple>
        <div class="cs-inq-row__left">
          <span class="cs-status-chip is-${esc(t.status)}">${esc(STATUS_LABEL[t.status] || t.status)}</span>
          <span class="cs-inq-row__title">${esc(t.title)}</span>
        </div>
        <div class="cs-inq-row__right">
          <span class="cs-inq-row__meta">${esc(CATEGORY_LABEL[t.category] || t.category)}</span>
          <span class="cs-inq-row__meta num">${esc(fmtShortDate(t.updatedAt))}</span>
          ${icon('caret-right', { size: 'sm' })}
        </div>
      </a>
    `).join('');

    slot.innerHTML = `<section class="au-card cs-inq-card" data-stagger aria-label="내 문의 목록">
      <div class="cs-inq-list">${rows}</div>
    </section>`;
    staggerIn(slot);
  }

  (async () => {
    const snap = await authClient.getSession({ force: true });
    if (!alive) return;
    if (!snap.authenticated) {
      renderGuestLookup(snap.serverDown);
      return;
    }
    try {
      const tickets = await listTickets();
      if (!alive) return;
      renderUserList(tickets || []);
    } catch (err) {
      if (!alive) return;
      slot.innerHTML = `<section class="au-card"><div class="au-alert au-alert--warn" role="status">${icon('warning', { size: 'sm' })}<span>${esc(authClient.errorMessage(err))}</span></div></section>`;
    }
  })();

  return () => { alive = false; };
}
