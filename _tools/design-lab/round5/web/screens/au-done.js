// AU4 · 로그인 완료 (#/auth/done) — layout: 'full' (지나가는 화면, nav-back이 돌아갈 곳으로 기억하지 않음)
import { button, listRow, visIllust, icon, esc } from '../components.js';
import { staggerIn, haptic } from '../motion.js';
import authClient, { sanitizeNext } from '../auth-client.js';

const PROVIDER_KO = {
  email: '이메일',
  kakao: '카카오',
  naver: '네이버',
  google: '구글',
  apple: '애플',
};

const NEXT_LABEL = {
  '/rank': '독화 랭킹전으로 돌아가기',
  '/settings/account': '계정 관리로 돌아가기',
  '/settings': '설정으로 돌아가기',
  '/today': '오늘 화면으로 가기',
};

function ensureAuthCss() {
  if (document.querySelector('link[href*="au-auth.css"]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./au-auth.css', import.meta.url).href;
  document.head.appendChild(l);
}

export function render(ctx) {
  ensureAuthCss();
  const next = sanitizeNext(ctx.query.get('next'));
  const provider = ctx.query.get('provider') || 'email';
  const isNew = ctx.query.get('new') === '1';
  const nextLabel = NEXT_LABEL[next] || '원래 화면으로 돌아가기';
  const secondaryIsHome = next === '/settings/account' || next === '/settings';
  const secondaryHref = secondaryIsHome ? '#/today' : '#/settings/account';
  const secondaryLabel = secondaryIsHome ? '오늘 화면으로 가기' : '계정·기기 관리 보기';

  return `<div class="page au-page">
    <div class="au-done-shell" data-stagger>
      <section class="au-card">
        <div class="au-done-head">
          <div class="au-hero__art">${visIllust('app-complete', { decorative: true })}</div>
          <p class="au-done-provider" id="au-done-status">${esc(PROVIDER_KO[provider] || '계정')} 연결 완료</p>
          <h1 class="au-hero__title" id="au-done-title">${isNew ? '계정을 만들었어요' : '로그인했어요'}</h1>
        </div>

        <div class="au-hero__list" id="au-done-summary">
          ${listRow({ title: '계정', icon: 'user', value: '불러오는 중…' })}
          ${listRow({ title: '기록 백업', icon: 'download', value: '켜짐' })}
        </div>

        <div style="display:flex;flex-direction:column;gap:10px">
          ${isNew
            ? button({ label: '내 듣기 상태 알려 주기', variant: 'primary', block: true, href: '#/onboarding/welcome', id: 'au-done-next' })
            : button({ label: nextLabel, variant: 'primary', block: true, href: `#${next}`, id: 'au-done-next' })}
          ${button({ label: secondaryLabel, variant: 'secondary', block: true, href: secondaryHref, id: 'au-done-acct' })}
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root) {
  document.querySelectorAll('.toast-stack .toast').forEach((el) => el.remove());
  staggerIn(root);
  haptic('ok');
  let alive = true;
  const slot = root.querySelector('#au-done-summary');
  const titleEl = root.querySelector('#au-done-title');
  const statusEl = root.querySelector('#au-done-status');
  const nextBtn = root.querySelector('#au-done-next');

  authClient.getSession({ force: true }).then((snap) => {
    if (!alive || !slot) return;
    if (snap.authenticated && snap.user) {
      const name = authClient.formatAccountLabel(snap.user);
      slot.innerHTML = `
        ${listRow({ title: '계정', icon: 'user', value: name })}
        ${listRow({ title: '이메일', icon: 'lock', value: snap.user.email })}
        ${listRow({ title: '기록 백업', icon: 'download', value: '켜짐' })}
      `;
    } else {
      if (statusEl) statusEl.textContent = snap.serverDown ? '연결 대기 중' : '확인 필요';
      if (titleEl) titleEl.textContent = '로그인을 확인하지 못했어요';
      slot.innerHTML = `<div class="au-alert au-alert--warn" role="status">${icon('warning', { size: 'sm' })}<span>${esc(snap.serverDown ? authClient.SERVER_DOWN_MSG : '로그인 상태가 확인되지 않았어요. 다시 로그인해 주세요.')}</span></div>`;
      if (nextBtn) {
        nextBtn.setAttribute('href', '#/auth');
        nextBtn.textContent = '로그인으로 돌아가기';
      }
    }
  });

  return () => { alive = false; };
}
