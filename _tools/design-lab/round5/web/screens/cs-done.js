// CS2 · 문의 접수 완료 (#/help/contact/done) — layout: 'full' (지나가는 화면)
import { button, listRow, visIllust, icon, toast, esc } from '../components.js';
import { staggerIn, haptic } from '../motion.js';
import authClient from '../auth-client.js';
import { CATEGORY_LABEL, readLastCreated, clearLastCreated } from '../support-client.js';

function ensureAuthCss() {
  if (document.querySelector('link[href*="au-auth.css"]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./au-auth.css', import.meta.url).href;
  document.head.appendChild(l);
}

export function render() {
  ensureAuthCss();
  const ticket = readLastCreated();
  const snap = authClient.getCachedSession();

  if (!ticket) {
    return `<div class="page au-page cs-done-page">
      <div class="au-done-shell" data-stagger>
        <section class="au-card">
          <div class="au-done-head">
            <div class="au-hero__art">${visIllust('app-complete', { decorative: true })}</div>
            <h1 class="au-hero__title">문의가 접수됐어요</h1>
            <p class="t-body" style="color:var(--c-ink-2);text-align:center">보내신 문의와 립랩 답변은 내 문의 목록에서 언제든 확인할 수 있어요.</p>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px">
            ${button({ label: '내 문의 목록 보기', variant: 'primary', block: true, href: '#/help/inquiries' })}
            ${button({ label: '오늘 화면으로 가기', variant: 'secondary', block: true, href: '#/today' })}
          </div>
        </section>
      </div>
    </div>`;
  }

  const lookupHash = `#/help/inquiries/lookup?no=${encodeURIComponent(ticket.ticketNo)}&t=${encodeURIComponent(ticket.lookupToken || '')}`;
  const detailHref = snap.authenticated ? `#/help/inquiries/${encodeURIComponent(ticket.id)}` : lookupHash;

  return `<div class="page au-page cs-done-page">
    <div class="au-done-shell" data-stagger>
      <section class="au-card">
        <div class="au-done-head">
          <div class="au-hero__art">${visIllust('app-complete', { decorative: true })}</div>
          <p class="au-done-provider">접수 완료</p>
          <h1 class="au-hero__title">문의를 잘 받았어요</h1>
        </div>

        <div class="au-hero__list">
          ${listRow({ title: '접수 번호', icon: 'file', value: ticket.ticketNo })}
          ${listRow({ title: '문의 유형', icon: 'chat', value: CATEGORY_LABEL[ticket.category] || ticket.category })}
          ${listRow({ title: '답장 받는 곳', icon: 'lock', value: ticket.email })}
        </div>

        ${!snap.authenticated ? `
          <div class="au-alert au-alert--info" role="status">
            ${icon('info', { size: 'sm' })}
            <span>로그인 없이 보낸 문의는 아래 확인 링크로 30일 동안 답변을 볼 수 있어요.</span>
          </div>
          ${button({ label: '문의 확인 링크 복사', variant: 'secondary', block: true, id: 'cs-copy-link', icon: 'link' })}
        ` : ''}

        <div style="display:flex;flex-direction:column;gap:10px">
          ${button({ label: '방금 보낸 문의 보기', variant: 'primary', block: true, href: detailHref, id: 'cs-open-detail' })}
          ${button({ label: '도움말로 돌아가기', variant: 'secondary', block: true, href: '#/settings/help' })}
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root) {
  document.querySelectorAll('.toast-stack .toast').forEach((el) => el.remove());
  staggerIn(root);
  haptic('ok');
  const ticket = readLastCreated();
  root.querySelector('#cs-copy-link')?.addEventListener('click', async () => {
    if (!ticket) return;
    const url = `${location.origin}${location.pathname}#/help/inquiries/lookup?no=${encodeURIComponent(ticket.ticketNo)}&t=${encodeURIComponent(ticket.lookupToken || '')}`;
    try {
      await navigator.clipboard.writeText(url);
      toast('문의 확인 링크를 복사했어요', { icon: 'check-circle' });
    } catch {
      toast('링크를 복사하지 못했어요. 바로 보기를 눌러 주세요.', { icon: 'info' });
    }
  });
  return () => { clearLastCreated(); };
}
