// AU2 · 이메일 로그인·가입 (#/auth/email)
// - 가입/로그인 전환, 비밀번호 보기(48px), 붙여넣기 허용, 정확한 autocomplete, 오류는 칸 바로 아래 한 줄
import { appHeader, button, segmented, icon, toast, esc } from '../components.js';
import { staggerIn, haptic } from '../motion.js';
import authClient, { sanitizeNext } from '../auth-client.js';

const PROVIDER_KO = { kakao: '카카오', naver: '네이버', google: '구글', apple: '애플' };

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
  const initMode = ctx.query.get('mode') === 'signup' ? 'signup' : 'login';
  const reason = ctx.query.get('reason') || '';
  const provider = ctx.query.get('provider') || '';

  const linkNotice = reason === 'link_existing'
    ? `<div class="au-alert au-alert--info" role="status">${icon('info', { size: 'sm' })}<span>이 이메일로 이미 가입된 계정이 있어요. 로그인한 뒤 계정 화면에서 ${esc(PROVIDER_KO[provider] || '소셜')} 계정을 연결해 주세요.</span></div>`
    : '';

  return `<div class="page au-page">
    ${appHeader({ title: initMode === 'signup' ? '이메일로 가입' : '이메일로 로그인', back: `#/auth?next=${encodeURIComponent(next)}`, settings: false })}

    <div class="au-grid">
      <section class="au-card" data-stagger aria-label="이메일 로그인 입력">
        ${segmented({
          label: '로그인 또는 계정 만들기',
          value: initMode,
          id: 'au-email-mode',
          block: true,
          options: [
            { value: 'login', label: '로그인' },
            { value: 'signup', label: '계정 만들기' },
          ],
        })}

        <div id="au-email-banner">${linkNotice}</div>

        <form class="au-form" id="au-email-form" novalidate>
          <div class="au-field">
            <label class="au-field__label" for="au-in-email">이메일</label>
            <input
              class="au-input"
              id="au-in-email"
              name="email"
              type="email"
              inputmode="email"
              autocomplete="email"
              placeholder="name@example.com"
              aria-describedby="au-err-email"
              required
            />
            <p class="au-field__err" id="au-err-email" role="alert"></p>
          </div>

          <div class="au-field" id="au-name-group"${initMode === 'signup' ? '' : ' hidden'}>
            <label class="au-field__label" for="au-in-name">이름 (닉네임)</label>
            <input
              class="au-input"
              id="au-in-name"
              name="displayName"
              type="text"
              autocomplete="nickname"
              maxlength="40"
              placeholder="예: 민수"
              aria-describedby="au-err-name"
            />
            <p class="au-field__err" id="au-err-name" role="alert"></p>
          </div>

          <div class="au-field">
            <label class="au-field__label" for="au-in-pw">비밀번호</label>
            <div class="au-field__wrap">
              <input
                class="au-input au-input--pw"
                id="au-in-pw"
                name="password"
                type="password"
                autocomplete="${initMode === 'signup' ? 'new-password' : 'current-password'}"
                placeholder="8자 이상 입력"
                aria-describedby="au-err-pw"
                required
              />
              <button
                type="button"
                class="au-pw-toggle"
                id="au-pw-eye"
                aria-pressed="false"
                aria-label="비밀번호 보기"
              >${icon('eye', { size: 'sm' })}</button>
            </div>
            <p class="au-field__err" id="au-err-pw" role="alert"></p>
          </div>

          <div id="au-terms-group"${initMode === 'signup' ? '' : ' hidden'}>
            <div class="au-terms-row">
              <label class="dc1-agree">
                <span class="dc1-check">
                  <input type="checkbox" id="au-in-agree" aria-describedby="au-err-agree" />
                  <span class="dc1-check__box" aria-hidden="true">${icon('check', { size: 'xs' })}</span>
                </span>
                <span>이용 약관과 개인정보 처리 안내에 동의해요.</span>
              </label>
              <a class="au-text-link" href="#/settings/help" style="white-space:nowrap">약관 보기</a>
            </div>
            <p class="au-field__err" id="au-err-agree" role="alert"></p>
          </div>

          <button type="submit" class="btn btn-primary is-block" id="au-submit">
            <span>${initMode === 'signup' ? '계정 만들기' : '로그인'}</span>
          </button>
        </form>

        <div class="au-links-row">
          <a class="au-text-link" href="#/auth/reset?next=${encodeURIComponent(next)}">비밀번호 찾기 · 계정 복구</a>
          <a class="au-text-link" href="#${esc(next)}">로그인 없이 계속</a>
        </div>
      </section>

      <section class="au-hero" data-stagger aria-label="비밀번호 안내">
        <h2 class="au-hero__title">안전하게 지키는 약속</h2>
        <div class="au-hero__list">
          <div class="row"><span class="row__left">${icon('lock', { size: 'sm' })}<span class="row__title">비밀번호 조건</span></span><span class="row__right"><span class="row__value">8자 이상</span></span></div>
          <div class="row"><span class="row__left">${icon('check-circle', { size: 'sm' })}<span class="row__title">붙여넣기 · 암호 관리자</span></span><span class="row__right"><span class="row__value">지원</span></span></div>
          <div class="row"><span class="row__left">${icon('trash', { size: 'sm' })}<span class="row__title">계정과 기록 삭제</span></span><span class="row__right"><span class="row__value">언제든 가능</span></span></div>
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  staggerIn(root);
  const next = sanitizeNext(ctx.query.get('next'));
  const reason = ctx.query.get('reason') || '';
  let mode = ctx.query.get('mode') === 'signup' ? 'signup' : 'login';
  let showPw = false;
  let busy = false;
  let alive = true;

  const form = root.querySelector('#au-email-form');
  const seg = root.querySelector('#au-email-mode');
  const bannerSlot = root.querySelector('#au-email-banner');
  const titleEl = root.querySelector('.app-header__title');
  const emailIn = root.querySelector('#au-in-email');
  const nameGroup = root.querySelector('#au-name-group');
  const nameIn = root.querySelector('#au-in-name');
  const pwIn = root.querySelector('#au-in-pw');
  const eyeBtn = root.querySelector('#au-pw-eye');
  const termsGroup = root.querySelector('#au-terms-group');
  const agreeIn = root.querySelector('#au-in-agree');
  const submitBtn = root.querySelector('#au-submit');

  const errEmail = root.querySelector('#au-err-email');
  const errPw = root.querySelector('#au-err-pw');
  const errAgree = root.querySelector('#au-err-agree');

  function clearErrors() {
    [errEmail, errPw, errAgree].forEach((el) => { el.textContent = ''; });
    [emailIn, pwIn, agreeIn].forEach((el) => el.removeAttribute('aria-invalid'));
  }

  function setFieldError(input, errEl, msg) {
    errEl.textContent = msg;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }

  function applyMode() {
    clearErrors();
    const isSignup = mode === 'signup';
    nameGroup.hidden = !isSignup;
    termsGroup.hidden = !isSignup;
    pwIn.setAttribute('autocomplete', isSignup ? 'new-password' : 'current-password');
    submitBtn.querySelector('span').textContent = isSignup ? '계정 만들기' : '로그인';
    if (titleEl) titleEl.textContent = isSignup ? '이메일로 가입' : '이메일로 로그인';
  }

  seg?.addEventListener('seg:change', (e) => {
    mode = e.detail.value;
    haptic('select');
    applyMode();
  });

  eyeBtn?.addEventListener('click', () => {
    showPw = !showPw;
    pwIn.type = showPw ? 'text' : 'password';
    eyeBtn.setAttribute('aria-pressed', String(showPw));
    eyeBtn.setAttribute('aria-label', showPw ? '비밀번호 가리기' : '비밀번호 보기');
    haptic('select');
  });

  emailIn.addEventListener('input', () => { errEmail.textContent = ''; emailIn.removeAttribute('aria-invalid'); });
  pwIn.addEventListener('input', () => { errPw.textContent = ''; pwIn.removeAttribute('aria-invalid'); });
  agreeIn.addEventListener('change', () => { errAgree.textContent = ''; agreeIn.removeAttribute('aria-invalid'); });

  // 서버 상태 미리 확인 (꺼져 있으면 한 줄 안내)
  authClient.getProviders().then((info) => {
    if (!alive) return;
    if (info.serverDown) {
      bannerSlot.innerHTML = `<div class="au-alert au-alert--warn" role="status">${icon('warning', { size: 'sm' })}<span>${esc(authClient.SERVER_DOWN_MSG)}</span></div>`;
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    clearErrors();

    const email = emailIn.value.trim();
    const password = pwIn.value;
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) {
      setFieldError(emailIn, errEmail, '이메일 주소를 정확히 입력해 주세요.');
      return;
    }
    if (mode === 'signup' && password.length < 8) {
      setFieldError(pwIn, errPw, '비밀번호는 8자 이상으로 입력해 주세요.');
      return;
    }
    if (!password) {
      setFieldError(pwIn, errPw, '비밀번호를 입력해 주세요.');
      return;
    }
    if (mode === 'signup' && !agreeIn.checked) {
      setFieldError(agreeIn, errAgree, '약관 동의에 체크해 주세요.');
      return;
    }

    busy = true;
    submitBtn.disabled = true;
    try {
      if (mode === 'signup') {
        await authClient.signup({ email, password, displayName: nameIn.value });
      } else {
        await authClient.login({ email, password });
      }
      if (!alive) return;
      haptic('ok');
      const targetNext = reason === 'link_existing' ? '/settings/account' : next;
      const doneUrl = `#/auth/done?next=${encodeURIComponent(targetNext)}&provider=email&new=${mode === 'signup' ? '1' : '0'}`;
      ctx.go(doneUrl);
    } catch (err) {
      if (!alive) return;
      const msg = authClient.errorMessage(err);
      if (err?.serverDown) {
        bannerSlot.innerHTML = `<div class="au-alert au-alert--warn" role="status">${icon('warning', { size: 'sm' })}<span>${esc(authClient.SERVER_DOWN_MSG)}</span></div>`;
      } else if (err?.code === 'EMAIL_UNAVAILABLE') {
        setFieldError(emailIn, errEmail, msg);
      } else if (err?.code === 'WEAK_PASSWORD' || err?.code === 'INVALID_CREDENTIALS') {
        setFieldError(pwIn, errPw, msg);
      } else if (err?.code === 'ACCOUNT_PENDING_DELETION') {
        bannerSlot.innerHTML = `<div class="au-alert au-alert--warn" role="alert">${icon('warning', { size: 'sm' })}<span>${esc(msg)}</span></div>`;
      } else {
        setFieldError(pwIn, errPw, msg);
      }
      toast(msg, { icon: 'warning' });
    } finally {
      busy = false;
      if (alive) submitBtn.disabled = false;
    }
  });

  return () => { alive = false; };
}
