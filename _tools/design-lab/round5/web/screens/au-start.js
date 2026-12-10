// AU1 · 로그인 시작 (#/auth)
// - 카카오·네이버·구글·애플 큰 단추 + '이메일로 계속' + '로그인 없이 계속'
// - 서버가 꺼져 있으면 '지금은 로그인할 수 없어요, 연습은 그대로 돼요' 한 줄 안내 + 로그인 없이 계속
import { appHeader, button, listRow, visIllust, icon, toast, esc } from '../components.js';
import { staggerIn, haptic } from '../motion.js';
import authClient, { sanitizeNext } from '../auth-client.js';

const SOCIAL_BUTTONS = [
  { id: 'kakao', label: '카카오로 시작하기' },
  { id: 'naver', label: '네이버로 시작하기' },
  { id: 'google', label: 'Google로 시작하기' },
  { id: 'apple', label: 'Apple로 계속하기' },
];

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
  const oauthError = ctx.query.get('oauth_error') || '';
  const nextHref = `#${next}`;
  const emailHref = `#/auth/email?next=${encodeURIComponent(next)}`;

  const errBanner = oauthError === 'cancelled'
    ? `<div class="au-alert au-alert--info" role="status">${icon('info', { size: 'sm' })}<span>소셜 로그인이 취소됐어요. 다른 방법을 골라 주세요.</span></div>`
    : oauthError
      ? `<div class="au-alert au-alert--err" role="alert">${icon('warning', { size: 'sm' })}<span>소셜 로그인을 완료하지 못했어요. 다시 해 주세요.</span></div>`
      : '';

  return `<div class="page au-page">
    ${appHeader({ title: '로그인', back: nextHref, settings: false })}

    <div class="au-grid">
      <section class="au-hero" data-stagger aria-label="로그인하면 좋은 점">
        <div class="au-hero__top">
          <div>
            <span class="v4-kicker">로그인 없이도 연습 가능</span>
            <h2 class="au-hero__title" style="margin-top:10px">기록을 안전하게 이어가요</h2>
          </div>
          <div class="au-hero__art">${visIllust('app-welcome', { decorative: true })}</div>
        </div>
        <div class="au-hero__list">
          ${listRow({ title: '연습 기록 백업', icon: 'download', value: '암호화 보관' })}
          ${listRow({ title: '기기 옮기기', icon: 'phone', value: '바로 이어서' })}
          ${listRow({ title: '독화 랭킹전 참여', icon: 'chart', value: '닉네임 기록' })}
        </div>
      </section>

      <section class="au-card" data-stagger aria-label="로그인 방법 고르기">
        <div id="au-status-slot">${errBanner}</div>
        <div id="au-dev-slot"></div>

        <div class="au-social-stack" role="group" aria-label="소셜 로그인">
          ${SOCIAL_BUTTONS.map((b) => `
            <button type="button" class="au-social-btn" data-provider="${b.id}" data-ripple>
              <span>${esc(b.label)}</span>
            </button>
          `).join('')}
        </div>

        <div class="au-divider" aria-hidden="true"><span>또는</span></div>

        <div style="display:flex;flex-direction:column;gap:10px">
          ${button({ label: '이메일로 계속', variant: 'secondary', block: true, href: emailHref, id: 'au-go-email' })}
          ${button({ label: '로그인 없이 계속', variant: 'tertiary', block: true, href: nextHref, id: 'au-skip' })}
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  staggerIn(root);
  const next = sanitizeNext(ctx.query.get('next'));
  const statusSlot = root.querySelector('#au-status-slot');
  const devSlot = root.querySelector('#au-dev-slot');
  const socialBtns = [...root.querySelectorAll('.au-social-btn')];
  let alive = true;

  const setServerDownUI = () => {
    if (!alive) return;
    statusSlot.innerHTML = `<div class="au-alert au-alert--warn" role="status">${icon('warning', { size: 'sm' })}<span>${esc(authClient.SERVER_DOWN_MSG)}</span></div>`;
    socialBtns.forEach((b) => { b.disabled = true; });
  };

  authClient.getProviders().then((info) => {
    if (!alive) return;
    if (info.serverDown) {
      setServerDownUI();
      return;
    }
    if (info.devProviderEnabled) {
      devSlot.innerHTML = `<span class="au-dev-tag">${icon('info', { size: 'xs' })}<span>개발용 시험 로그인 사용 중</span></span>`;
    }
    const map = new Map((info.providers || []).map((p) => [p.id, p]));
    socialBtns.forEach((btn) => {
      const p = map.get(btn.dataset.provider);
      if (p && !p.enabled) {
        btn.disabled = true;
      }
    });
  });

  socialBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const provider = btn.dataset.provider;
      haptic('select');
      socialBtns.forEach((b) => { b.disabled = true; });
      try {
        await authClient.startOAuth(provider, { mode: 'login', next });
      } catch (err) {
        if (!alive) return;
        socialBtns.forEach((b) => { b.disabled = false; });
        if (err?.serverDown) {
          setServerDownUI();
        } else {
          const msg = authClient.errorMessage(err);
          statusSlot.innerHTML = `<div class="au-alert au-alert--err" role="alert">${icon('warning', { size: 'sm' })}<span>${esc(msg)}</span></div>`;
          toast(msg, { icon: 'warning' });
        }
      }
    });
  });

  return () => { alive = false; };
}
