// AU3 · 비밀번호 찾기 / 새 비밀번호 정하기 / 지운 계정 되살리기 (피그마 '처음 만나는 화면' 확정) #/auth/reset
// 서버는 메일을 보내지 않는다(사장님 결정 2026-12-14). 비밀번호를 잊으면 문의하기로 알려 주고, 운영자가 확인한 뒤
// 한 번 쓰는 링크(#/auth/reset?token=…, 24시간)를 답장 메일로 보낸다(python -m liplab_api.tools.account reset-link).
// 그 링크로 오면 새 비밀번호를 정하는 화면. ?mode=restore 이면 지운 계정 되살리기.
import { nButton } from '../nd.js';
import { toast } from '../components.js';
import { haptic } from '../motion.js';
import authClient, { sanitizeNext } from '../auth-client.js';
import { NEW_TAB, contactUrl } from '../legal-links.js';
import { authFrame, serverDownNote, links, contactLink, emailField, passwordField, submitButton, setError, bindFields, EMAIL_OK, EMAIL_BAD } from './nd-first.js';
import { mountVoyage } from './nd-voyage.js';

export const nd = true;

const contact = contactLink('/auth/reset');
const loginHref = (next) => `#/auth/email?mode=login&next=${encodeURIComponent(next)}`;
const askButton = () => nButton({ label: '문의하기로 알려 주기', kind: 'main', block: true, href: contactUrl('account'), attrs: NEW_TAB });

const askView = (next) => authFrame({
  back: { label: '로그인', href: loginHref(next) },
  title: '비밀번호를 잊었나요?', text: '문의하기로 가입한 이메일을 알려 주세요.\n확인한 뒤 새 비밀번호 링크를 메일로 보내 드려요.',
  body: `<div class="nf-auth__slot" id="au-slot"></div>
    <div class="nf-form">${askButton()}</div>
    ${links([{ label: '지운 계정 되살리기', href: `#/auth/reset?mode=restore&next=${encodeURIComponent(next)}` }], '도움')}`,
});
const newView = () => authFrame({
  back: { label: '로그인', href: loginHref('/today') },
  title: '새 비밀번호 정하기', text: '저장하면 다른 기기에서는 모두 로그아웃돼요.',
  body: `<div class="nf-auth__slot" id="au-slot"></div>
    <form class="nf-form" id="au-form" novalidate>${passwordField({ id: 'au-pw', label: '새 비밀번호 (8자 이상)', autocomplete: 'new-password' })}${submitButton('새 비밀번호 저장하기')}</form>
    ${links([contact], '도움')}`,
});
const deadView = () => authFrame({
  back: { label: '로그인', href: loginHref('/today') },
  title: '링크를 쓸 수 없어요', text: '시간이 지났거나 이미 쓴 링크예요.\n문의하기로 다시 알려 주면 새 링크를 보내 드려요.',
  body: `<div class="nf-auth__slot" id="au-slot"></div>
    <div class="nf-form">${askButton()}${nButton({ label: '로그인으로 가기', block: true, href: loginHref('/today') })}</div>`,
});
const restoreView = (next) => authFrame({
  back: { label: '로그인', href: loginHref(next) },
  title: '지운 계정 되살리기', text: '지운 지 7일이 안 됐으면\n연습 기록도 그대로 돌아와요.',
  body: `<div class="nf-auth__slot" id="au-slot"></div>
    <form class="nf-form" id="au-form" novalidate>${emailField({ id: 'au-email' })}${passwordField({ id: 'au-pw' })}${submitButton('계정 되살리기')}</form>
    ${links([{ label: '비밀번호를 잊었어요', href: `#/auth/reset?next=${encodeURIComponent(next)}` }, contact], '도움')}`,
});

const isRestore = (ctx) => ctx.query.get('mode') === 'restore';
const tokenOf = (ctx) => (ctx.query.get('token') || '').trim();
const WEAK = { length: '8자 이상 적어 주세요.', common: '너무 흔한 비밀번호예요. 다른 걸 적어 주세요.', email: '이메일과 다른 비밀번호를 적어 주세요.', repetitive: '같은 글자가 너무 많아요. 섞어서 적어 주세요.' };

export function render(ctx) {
  const next = sanitizeNext(ctx.query.get('next'));
  if (tokenOf(ctx)) return newView();
  return isRestore(ctx) ? restoreView(next) : askView(next);
}

export function mount(root, ctx) {
  const next = sanitizeNext(ctx.query.get('next'));
  const restore = isRestore(ctx);
  const token = tokenOf(ctx);
  const $ = (id) => root.querySelector(`#${id}`);
  let alive = true; let busy = false; let stopWave = () => {};
  const wave = (first) => { stopWave(); stopWave = mountVoyage(root.querySelector('[data-nf-voyage]'), { first }); };
  const showDead = () => {
    root.innerHTML = deadView(); wave('surf');
    const h = root.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true });
  };

  function bindRestore() {
    bindFields(root);
    $('au-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      const email = $('au-email'); const pw = $('au-pw'); const submit = $('au-submit');
      [email, pw].forEach((i) => setError(i, ''));
      const mail = email.value.trim();
      if (!EMAIL_OK.test(mail)) { setError(email, EMAIL_BAD); return; }
      if (!pw.value) { setError(pw, '기존 비밀번호를 입력해 주세요.'); return; }
      busy = true; submit.disabled = true;
      try {
        await authClient.restoreAccount({ email: mail, password: pw.value });
        if (!alive) return;
        haptic('ok'); toast('계정을 되살렸어요. 이제 로그인해 주세요.', { icon: 'check-circle' });
        ctx.go(loginHref(next));
      } catch (err) {
        if (!alive) return;
        haptic('err');
        if (err?.serverDown) $('au-slot').innerHTML = serverDownNote();
        else setError(pw, authClient.errorMessage(err));
      } finally {
        busy = false;
        if (alive && submit.isConnected) submit.disabled = false;
      }
    });
  }

  function bindNew() {
    bindFields(root);
    $('au-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      const pw = $('au-pw'); const submit = $('au-submit');
      setError(pw, ''); $('au-slot').innerHTML = '';
      if (pw.value.length < 8) { setError(pw, WEAK.length); pw.focus(); return; }
      if (navigator.onLine === false) { setError(pw, '인터넷에 연결되지 않았어요. 연결한 뒤 다시 해 주세요.'); return; }
      busy = true; submit.disabled = true;
      try {
        await authClient.resetPassword({ token, newPassword: pw.value });
        if (!alive) return;
        haptic('ok'); toast('새 비밀번호를 저장했어요. 새 비밀번호로 로그인해 주세요.', { icon: 'check-circle' });
        ctx.go(loginHref('/today'));
      } catch (err) {
        if (!alive) return;
        haptic('err');
        if (err?.code === 'RESET_LINK_INVALID') { showDead(); return; }
        if (err?.serverDown) $('au-slot').innerHTML = serverDownNote();
        else if (err?.code === 'WEAK_PASSWORD') setError(pw, WEAK[err.extra?.reason] || '다른 비밀번호를 적어 주세요.');
        else setError(pw, authClient.errorMessage(err));
      } finally {
        busy = false;
        if (alive && submit.isConnected) submit.disabled = false;
      }
    });
    // 링크가 이미 끝났으면 적기 전에 알려 준다(서버가 꺼져 있으면 그대로 두고 저장할 때 다시 본다)
    authClient.checkResetLink(token).catch((err) => { if (alive && err?.code === 'RESET_LINK_INVALID') showDead(); });
  }

  if (token) { wave('surf'); bindNew(); }
  else if (restore) { wave('tube'); bindRestore(); }
  else wave('surf');
  authClient.getProviders().then((info) => { if (alive && info.serverDown && $('au-slot')) $('au-slot').innerHTML = serverDownNote(); });
  return () => { alive = false; stopWave(); };
}
