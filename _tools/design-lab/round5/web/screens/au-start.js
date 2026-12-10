// AU1 · 로그인 시작 (#/auth)
// - 좌: 파도 타는 도카 SVG 모션 패널(au-surf.js) / 우: 로고 · 제목 · 소셜 4개 · 이메일로 계속 · 약관/문의
// - 휴대폰(1023 이하): 위쪽 낮은 파도 띠 + 바로 아래 로그인 단추(390×844 첫 화면 완결)
import { isLoginPreview } from '../exhibit.js';
import { button, icon, toast, esc } from '../components.js';
import { haptic } from '../motion.js';
import authClient, { sanitizeNext } from '../auth-client.js';
import { renderSurfPane, mountSurfPane, authBrandHtml } from './au-surf.js';

const SOCIAL_BUTTONS = [
  { id: 'kakao', label: '카카오로 시작하기' },
  { id: 'naver', label: '네이버로 시작하기' },
  { id: 'google', label: '구글(Google)로 시작하기' },
  { id: 'apple', label: '애플(Apple)로 시작하기' },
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
  const emailHref = `#/auth/email?next=${encodeURIComponent(next)}`;

  const errBanner = oauthError === 'cancelled'
    ? `<div class="au-alert au-alert--info" role="status">${icon('info', { size: 'sm' })}<span>소셜 로그인이 취소됐어요. 다른 방법을 골라 주세요.</span></div>`
    : oauthError
      ? `<div class="au-alert au-alert--err" role="alert">${icon('warning', { size: 'sm' })}<span>소셜 로그인을 완료하지 못했어요. 다시 해 주세요.</span></div>`
      : '';

  return `<div class="au-split">
    ${renderSurfPane()}

    <section class="au-form-pane" aria-label="로그인 방법 고르기">
      <div class="au-form-box">
        ${authBrandHtml()}
        <h1 class="au-login-title">립랩 시작하기</h1>

        <div id="au-status-slot" class="au-slot">${errBanner}</div>

        <div class="au-social-stack" role="group" aria-label="소셜 로그인">
          ${SOCIAL_BUTTONS.map((b) => `
            <button type="button" class="au-social-btn" data-provider="${b.id}" data-ripple>
              <span>${esc(b.label)}</span>
            </button>
          `).join('')}
        </div>

        <div class="au-divider" aria-hidden="true"><span>또는</span></div>

        <div class="au-email-cta">
          ${button({ label: '이메일로 계속', variant: 'secondary', block: true, href: emailHref, id: 'au-go-email' })}
        </div>

        <nav class="au-foot-links" aria-label="약관과 문의">
          <a class="au-foot-link" href="#/settings/help">이용약관 · 개인정보</a>
          <span class="au-foot-sep" aria-hidden="true">·</span>
          <a class="au-foot-link" href="#/help/contact?category=account&from=/auth">문의하기</a>
        </nav>

        <div id="au-dev-slot" class="au-slot au-dev-slot"></div>
      </div>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  const stopSurf = mountSurfPane(root);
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
      if (isLoginPreview()) return;
      setServerDownUI();
      return;
    }
    if (info.devProviderEnabled) {
      devSlot.innerHTML = `<span class="au-dev-tag">${icon('info', { size: 'xs' })}<span>개발용 시험 로그인 사용 중</span></span>`;
    }
    const map = new Map((info.providers || []).map((p) => [p.id, p]));
    socialBtns.forEach((btn) => {
      const p = map.get(btn.dataset.provider);
      if (p && !p.enabled && !isLoginPreview()) {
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

  return () => {
    alive = false;
    stopSurf();
  };
}
