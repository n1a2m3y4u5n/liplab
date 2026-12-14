// AU3 · 비밀번호 찾기 / 지운 계정 되살리기 (피그마 '처음 만나는 화면' 확정) #/auth/reset
// ?mode=restore 이면 지운 계정 되살리기. 비밀번호 찾기를 보내면 같은 주소에서 '메일을 확인해 주세요'로 바뀐다.
import { nButton } from '../nd.js';
import { toast } from '../components.js';
import { haptic } from '../motion.js';
import authClient, { sanitizeNext } from '../auth-client.js';
import { authFrame, serverDownNote, links, contactLink, emailField, passwordField, submitButton, setError, bindFields, EMAIL_OK, EMAIL_BAD } from './nd-first.js';
import { mountVoyage } from './nd-voyage.js';

export const nd = true;

const contact = contactLink('/auth/reset');
const loginHref = (next) => `#/auth/email?mode=login&next=${encodeURIComponent(next)}`;

const askView = (next) => authFrame({
  back: { label: '로그인', href: loginHref(next) },
  title: '비밀번호를 잊었나요?', text: '가입할 때 쓴 이메일을 적으면\n새로 정하는 방법을 보내 드려요.',
  body: `<div class="nf-auth__slot" id="au-slot"></div>
    <form class="nf-form" id="au-form" novalidate>${emailField({ id: 'au-email' })}${submitButton('메일 받기')}</form>
    ${links([{ label: '지운 계정 되살리기', href: `#/auth/reset?mode=restore&next=${encodeURIComponent(next)}` }, contact], '도움')}`,
});
const sentView = (next) => authFrame({
  back: { label: '이메일 다시 적기', href: `#/auth/reset?next=${encodeURIComponent(next)}`, id: 'au-again' },
  title: '메일을 확인해 주세요', text: '가입한 이메일이라면 곧 메일이 와요.\n안 보이면 스팸 메일함도 봐 주세요.',
  body: `<div class="nf-auth__slot" id="au-slot"></div>
    <div class="nf-form">${nButton({ label: '로그인으로 가기', kind: 'main', block: true, href: loginHref(next) })}${nButton({ label: '메일 다시 받기', block: true, id: 'au-resend' })}</div>
    ${links([contact], '도움')}`,
});
const restoreView = (next) => authFrame({
  back: { label: '로그인', href: loginHref(next) },
  title: '지운 계정 되살리기', text: '지운 지 7일이 안 됐으면\n연습 기록도 그대로 돌아와요.',
  body: `<div class="nf-auth__slot" id="au-slot"></div>
    <form class="nf-form" id="au-form" novalidate>${emailField({ id: 'au-email' })}${passwordField({ id: 'au-pw' })}${submitButton('계정 되살리기')}</form>
    ${links([{ label: '비밀번호를 잊었어요', href: `#/auth/reset?next=${encodeURIComponent(next)}` }, contact], '도움')}`,
});

const isRestore = (ctx) => ctx.query.get('mode') === 'restore';

export function render(ctx) {
  const next = sanitizeNext(ctx.query.get('next'));
  return isRestore(ctx) ? restoreView(next) : askView(next);
}

export function mount(root, ctx) {
  const next = sanitizeNext(ctx.query.get('next'));
  const restore = isRestore(ctx);
  const $ = (id) => root.querySelector(`#${id}`);
  let alive = true; let busy = false; let stopWave = () => {}; let sentTo = '';
  const wave = (first) => { stopWave(); stopWave = mountVoyage(root.querySelector('[data-nf-voyage]'), { first }); };

  function bindForm() {
    bindFields(root);
    $('au-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      const email = $('au-email'); const pw = $('au-pw'); const submit = $('au-submit');
      [email, pw].forEach((i) => i && setError(i, ''));
      const mail = email.value.trim();
      if (!EMAIL_OK.test(mail)) { setError(email, EMAIL_BAD); return; }
      if (restore && !pw.value) { setError(pw, '기존 비밀번호를 입력해 주세요.'); return; }
      busy = true; submit.disabled = true;
      try {
        if (restore) {
          await authClient.restoreAccount({ email: mail, password: pw.value });
          if (!alive) return;
          haptic('ok'); toast('계정을 되살렸어요. 이제 로그인해 주세요.', { icon: 'check-circle' });
          ctx.go(loginHref(next));
        } else {
          await authClient.requestPasswordReset(mail);
          if (!alive) return;
          haptic('ok'); sentTo = mail; showSent();
        }
      } catch (err) {
        if (!alive) return;
        submit.disabled = false; haptic('err');
        if (err?.serverDown) $('au-slot').innerHTML = serverDownNote();
        else setError(restore ? pw : email, authClient.errorMessage(err));
      } finally {
        busy = false;
        if (alive && submit.isConnected) submit.disabled = false;
      }
    });
  }
  function showAsk() {
    root.innerHTML = askView(next); wave('surf'); bindForm();
    $('au-email').focus();
  }
  function showSent() {
    root.innerHTML = sentView(next); wave('plane'); window.scrollTo({ top: 0, behavior: 'instant' });
    const h = root.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true });
    $('au-again').addEventListener('click', (e) => { e.preventDefault(); showAsk(); });
    $('au-resend').addEventListener('click', async (e) => {
      const b = e.currentTarget; if (busy) return;
      busy = true; b.disabled = true;
      try {
        await authClient.requestPasswordReset(sentTo);
        if (alive) toast('메일을 다시 보냈어요', { icon: 'check-circle' });
      } catch (err) {
        if (alive && b.isConnected) $('au-slot').innerHTML = serverDownNote();
      } finally { busy = false; if (b.isConnected) b.disabled = false; }
    });
  }

  wave(restore ? 'tube' : 'surf'); bindForm();
  authClient.getProviders().then((info) => { if (alive && info.serverDown && $('au-slot')) $('au-slot').innerHTML = serverDownNote(); });
  return () => { alive = false; stopWave(); };
}
