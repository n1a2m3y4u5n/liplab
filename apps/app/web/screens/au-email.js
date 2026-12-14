// AU2 · 이메일로 로그인 / 계정 만들기 (피그마 '처음 만나는 화면' 확정) #/auth/email
// ?mode=signup 이면 계정 만들기. 잘못 적으면 그 칸 바로 아래에 알려 준다.
// 회사 계정과 같은 이메일이 이미 있을 때(?reason=link_existing&provider=kakao) 안내를 한 줄 보여 준다.
import { nButton, at } from '../nd.js';
import { termsUrl, privacyUrl, NEW_TAB } from '../legal-links.js';
import { haptic } from '../motion.js';
import authClient, { sanitizeNext } from '../auth-client.js';
import { authFrame, note, serverDownNote, orLine, links, rememberEmailLogin, contactLink, emailField, passwordField, agreeRow, submitButton, setError, bindFields, draft, EMAIL_OK, EMAIL_BAD } from './nd-first.js';
import { mountVoyage } from './nd-voyage.js';

export const nd = true;

const PROVIDER_KO = { kakao: '카카오', naver: '네이버', google: '구글' };
const isSignup = (ctx) => ctx.query.get('mode') === 'signup';

/** 다른 화면으로 갈 때도 원래 가려던 곳과 이유를 가져간다 */
function link(ctx, mode) {
  const q = new URLSearchParams({ next: sanitizeNext(ctx.query.get('next')) });
  if (mode) q.set('mode', mode);
  ['reason', 'provider'].forEach((k) => { if (ctx.query.get(k)) q.set(k, ctx.query.get(k)); });
  return `#/auth/email?${q}`;
}

function loginBody(ctx, next, msg) {
  return `<div class="nf-auth__slot" id="au-slot">${msg}</div>
    <form class="nf-form" id="au-form" novalidate>
      ${emailField({ id: 'au-email' })}
      ${passwordField({ id: 'au-pw' })}
      ${submitButton('로그인하기')}
    </form>
    ${links([{ label: '비밀번호를 잊었어요', href: `#/auth/reset?next=${encodeURIComponent(next)}` }, contactLink('/auth/email')], '도움')}
    ${orLine('처음이라면')}
    ${nButton({ label: '계정 만들기', block: true, href: link(ctx, 'signup') })}`;
}

function signupBody(ctx, msg) {
  return `<div class="nf-auth__slot" id="au-slot">${msg}</div>
    <form class="nf-form" id="au-form" novalidate>
      <div class="n-field"><label class="n-field__label" for="au-name">부를 이름</label><input class="n-input" id="au-name" name="displayName" type="text" autocomplete="nickname" maxlength="40" placeholder="예: 영숙"></div>
      ${emailField({ id: 'au-email' })}
      ${passwordField({ id: 'au-pw', label: '비밀번호 (8자 이상)', autocomplete: 'new-password' })}
      ${agreeRow({ id: 'au-agree', text: '만 14세 이상이고, 이용약관에 동의해요', href: termsUrl(), ext: true, moreLabel: '이용약관 보기' })}
      <p class="nf-legal n-t-sub">가입에 필요한 정보와 쓰는 곳은 <a class="nf-legal__a"${at({ href: privacyUrl(), ...NEW_TAB })}>개인정보 처리방침</a>에 있어요.</p>
      ${submitButton('계정 만들기')}
    </form>
    ${links([{ label: '이미 계정이 있어요', href: link(ctx, 'login') }, contactLink('/auth/email')], '로그인과 문의')}`;
}

export function render(ctx) {
  const next = sanitizeNext(ctx.query.get('next'));
  const provider = PROVIDER_KO[ctx.query.get('provider')] || '소셜';
  const msg = ctx.query.get('reason') === 'link_existing'
    ? note(`이 이메일로 이미 가입된 계정이 있어요. 로그인한 뒤 계정 화면에서 ${provider} 계정을 연결해 주세요.`) : '';
  return isSignup(ctx)
    ? authFrame({ band: 'short', back: { label: '로그인', href: link(ctx, 'login') }, title: '계정 만들기', body: signupBody(ctx, msg) })
    : authFrame({ band: 'mid', back: { label: '다른 방법', href: `#/auth?next=${encodeURIComponent(next)}` }, title: '이메일로 로그인', body: loginBody(ctx, next, msg) });
}

export function mount(root, ctx) {
  const signup = isSignup(ctx);
  const stopWave = mountVoyage(root.querySelector('[data-nf-voyage]'), { first: signup ? 'boat' : 'tube' });
  const next = sanitizeNext(ctx.query.get('next'));
  const $ = (id) => root.querySelector(`#${id}`);
  const [slot, email, pw, agree, name, submit] = ['au-slot', 'au-email', 'au-pw', 'au-agree', 'au-name', 'au-submit'].map($);
  let alive = true; let busy = false;
  bindFields(root);

  authClient.getProviders().then((info) => { if (alive && info.serverDown) slot.innerHTML = serverDownNote(); });

  $('au-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    [email, pw, agree].forEach((i) => i && setError(i, ''));
    const mail = email.value.trim(); const password = pw.value;
    if (!EMAIL_OK.test(mail)) { setError(email, EMAIL_BAD); return; }
    if (signup && password.length < 8) { setError(pw, '비밀번호는 8자 이상으로 입력해 주세요.'); return; }
    if (!password) { setError(pw, '비밀번호를 입력해 주세요.'); return; }
    if (signup && !agree.checked) { setError(agree, '약관 동의에 체크해 주세요.'); return; }
    busy = true; submit.disabled = true;
    try {
      if (signup) await authClient.signup({ email: mail, password, displayName: name.value });
      else await authClient.login({ email: mail, password });
      if (!alive) return;
      haptic('ok'); draft.email = ''; rememberEmailLogin();
      const to = ctx.query.get('reason') === 'link_existing' ? '/settings/account' : next;
      ctx.go(`#/auth/done?next=${encodeURIComponent(to)}&provider=email&new=${signup ? '1' : '0'}`);
    } catch (err) {
      if (!alive) return;
      submit.disabled = false;
      const msg = authClient.errorMessage(err);
      if (err?.serverDown) slot.innerHTML = serverDownNote();
      else if (err?.code === 'ACCOUNT_PENDING_DELETION') slot.innerHTML = note(msg, { role: 'alert' });
      else setError(err?.code === 'EMAIL_UNAVAILABLE' ? email : pw, msg);
      haptic('err');
    } finally {
      busy = false;
      if (alive) submit.disabled = false;
    }
  });
  return () => { alive = false; stopWave(); };
}
