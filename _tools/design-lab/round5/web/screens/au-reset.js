// AU3 · 비밀번호 찾기 · 삭제 예정 계정 복구 (#/auth/reset)
import { appHeader, segmented, icon, toast, esc } from '../components.js';
import { staggerIn, haptic } from '../motion.js';
import authClient, { sanitizeNext } from '../auth-client.js';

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
  const initMode = ctx.query.get('mode') === 'restore' ? 'restore' : 'reset';

  return `<div class="page au-page">
    ${appHeader({ title: '계정 복구', back: `#/auth/email?next=${encodeURIComponent(next)}`, settings: false })}

    <div class="au-grid">
      <section class="au-card" data-stagger aria-label="비밀번호 찾기 또는 계정 복구">
        ${segmented({
          label: '복구 방식',
          value: initMode,
          id: 'au-reset-mode',
          block: true,
          options: [
            { value: 'reset', label: '비밀번호 찾기' },
            { value: 'restore', label: '삭제 계정 되살리기' },
          ],
        })}

        <div id="au-reset-banner"></div>

        <form class="au-form" id="au-reset-form" novalidate>
          <div class="au-field">
            <label class="au-field__label" for="au-r-email">가입한 이메일</label>
            <input
              class="au-input"
              id="au-r-email"
              name="email"
              type="email"
              inputmode="email"
              autocomplete="email"
              placeholder="name@example.com"
              aria-describedby="au-r-err-email"
              required
            />
            <p class="au-field__err" id="au-r-err-email" role="alert"></p>
          </div>

          <div class="au-field" id="au-r-pw-group"${initMode === 'restore' ? '' : ' hidden'}>
            <label class="au-field__label" for="au-r-pw">비밀번호</label>
            <div class="au-field__wrap">
              <input
                class="au-input au-input--pw"
                id="au-r-pw"
                name="password"
                type="password"
                autocomplete="current-password"
                placeholder="기존 비밀번호 입력"
                aria-describedby="au-r-err-pw"
              />
              <button type="button" class="au-pw-toggle" id="au-r-eye" aria-pressed="false" aria-label="비밀번호 보기">
                ${icon('eye', { size: 'sm' })}
              </button>
            </div>
            <p class="au-field__err" id="au-r-err-pw" role="alert"></p>
          </div>

          <button type="submit" class="btn btn-primary is-block" id="au-r-submit">
            <span>${initMode === 'restore' ? '계정 되살리기' : '재설정 안내 받기'}</span>
          </button>
        </form>

        <div class="au-links-row">
          <a class="au-text-link" href="#/auth/email?mode=login&next=${encodeURIComponent(next)}">이메일 로그인으로</a>
          <a class="au-text-link" href="#/auth?next=${encodeURIComponent(next)}">소셜 로그인으로</a>
        </div>
      </section>

      <section class="au-hero" data-stagger aria-label="복구 안내">
        <h2 class="au-hero__title">도움이 필요할 때</h2>
        <div class="au-hero__list">
          <div class="row"><span class="row__left">${icon('clock', { size: 'sm' })}<span class="row__title">계정 삭제 유예</span></span><span class="row__right"><span class="row__value">7일 안에 복구 가능</span></span></div>
          <div class="row"><span class="row__left">${icon('lock', { size: 'sm' })}<span class="row__title">소셜 가입 계정</span></span><span class="row__right"><span class="row__value">소셜 단추로 로그인</span></span></div>
          <a class="row" href="#/help/contact?category=account&from=/auth/reset"><span class="row__left">${icon('chat', { size: 'sm' })}<span class="row__title">이메일이 기억나지 않나요?</span></span><span class="row__right"><span class="row__value">글로 문의하기</span>${icon('caret-right', { size: 'sm' })}</span></a>
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  staggerIn(root);
  const next = sanitizeNext(ctx.query.get('next'));
  let mode = ctx.query.get('mode') === 'restore' ? 'restore' : 'reset';
  let showPw = false;
  let busy = false;
  let alive = true;

  const seg = root.querySelector('#au-reset-mode');
  const form = root.querySelector('#au-reset-form');
  const banner = root.querySelector('#au-reset-banner');
  const emailIn = root.querySelector('#au-r-email');
  const pwGroup = root.querySelector('#au-r-pw-group');
  const pwIn = root.querySelector('#au-r-pw');
  const eyeBtn = root.querySelector('#au-r-eye');
  const submitBtn = root.querySelector('#au-r-submit');
  const errEmail = root.querySelector('#au-r-err-email');
  const errPw = root.querySelector('#au-r-err-pw');

  function clearErrors() {
    errEmail.textContent = '';
    errPw.textContent = '';
    emailIn.removeAttribute('aria-invalid');
    pwIn.removeAttribute('aria-invalid');
  }

  seg?.addEventListener('seg:change', (e) => {
    mode = e.detail.value;
    haptic('select');
    clearErrors();
    banner.innerHTML = '';
    pwGroup.hidden = mode !== 'restore';
    submitBtn.querySelector('span').textContent = mode === 'restore' ? '계정 되살리기' : '재설정 안내 받기';
  });

  eyeBtn?.addEventListener('click', () => {
    showPw = !showPw;
    pwIn.type = showPw ? 'text' : 'password';
    eyeBtn.setAttribute('aria-pressed', String(showPw));
    eyeBtn.setAttribute('aria-label', showPw ? '비밀번호 가리기' : '비밀번호 보기');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    clearErrors();

    const email = emailIn.value.trim();
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) {
      errEmail.textContent = '이메일 주소를 정확히 입력해 주세요.';
      emailIn.setAttribute('aria-invalid', 'true');
      emailIn.focus();
      return;
    }

    if (mode === 'restore' && !pwIn.value) {
      errPw.textContent = '기존 비밀번호를 입력해 주세요.';
      pwIn.setAttribute('aria-invalid', 'true');
      pwIn.focus();
      return;
    }

    busy = true;
    submitBtn.disabled = true;
    try {
      if (mode === 'restore') {
        await authClient.restoreAccount({ email, password: pwIn.value });
        if (!alive) return;
        haptic('ok');
        toast('계정을 되살렸어요. 이제 로그인해 주세요.', { icon: 'check-circle' });
        ctx.go(`#/auth/email?mode=login&next=${encodeURIComponent(next)}`);
      } else {
        await authClient.requestPasswordReset(email);
        if (!alive) return;
        haptic('ok');
        banner.innerHTML = `<div class="au-alert au-alert--ok" role="status">${icon('check-circle', { size: 'sm' })}<span>요청을 접수했어요. 가입된 이메일이라면 재설정 안내를 보내드려요. (개발 환경에서는 메일 발송이 연결되지 않아 소셜 로그인이나 새 계정을 이용해 주세요.)</span></div>`;
      }
    } catch (err) {
      if (!alive) return;
      const msg = authClient.errorMessage(err);
      if (err?.serverDown) {
        banner.innerHTML = `<div class="au-alert au-alert--warn" role="status">${icon('warning', { size: 'sm' })}<span>${esc(authClient.SERVER_DOWN_MSG)}</span></div>`;
      } else if (mode === 'restore') {
        errPw.textContent = msg;
        pwIn.setAttribute('aria-invalid', 'true');
      } else {
        errEmail.textContent = msg;
        emailIn.setAttribute('aria-invalid', 'true');
      }
    } finally {
      busy = false;
      if (alive) submitBtn.disabled = false;
    }
  });

  return () => { alive = false; };
}
