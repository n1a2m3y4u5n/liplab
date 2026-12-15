// AU3 · 지운 계정 되살리기 (피그마 '처음 만나는 화면' 확정) #/auth/reset?mode=restore
// 비밀번호 찾기는 없앴다(사장님 결정 2026-12-15: 로그인은 소셜 전용). 옛 주소 #/auth/reset(mode 없음, ?token= 포함)은 로그인 시작으로 넘긴다.
import { toast } from '../components.js';
import { haptic } from '../motion.js';
import authClient, { sanitizeNext } from '../auth-client.js';
import { authFrame, serverDownNote, links, contactLink, emailField, passwordField, submitButton, setError, bindFields, EMAIL_OK, EMAIL_BAD } from './nd-first.js';
import { mountVoyage } from './nd-voyage.js';

export const nd = true;

const contact = contactLink('/auth/reset');
const loginHref = (next) => `#/auth/email?mode=login&next=${encodeURIComponent(next)}`;

const restoreView = (next) => authFrame({
  back: { label: '로그인', href: loginHref(next) },
  title: '지운 계정 되살리기', text: '지운 지 7일이 안 됐으면\n연습 기록도 그대로 돌아와요.',
  body: `<div class="nf-auth__slot" id="au-slot"></div>
    <form class="nf-form" id="au-form" novalidate>${emailField({ id: 'au-email' })}${passwordField({ id: 'au-pw' })}${submitButton('계정 되살리기')}</form>
    ${links([contact], '도움')}`,
});

const isRestore = (ctx) => ctx.query.get('mode') === 'restore';

export function render(ctx) {
  return isRestore(ctx) ? restoreView(sanitizeNext(ctx.query.get('next'))) : '';
}

export function mount(root, ctx) {
  if (!isRestore(ctx)) { location.replace('#/auth'); return () => {}; } // 옛 '비밀번호 찾기' 주소
  const next = sanitizeNext(ctx.query.get('next'));
  const $ = (id) => root.querySelector(`#${id}`);
  let alive = true; let busy = false;
  const stopWave = mountVoyage(root.querySelector('[data-nf-voyage]'), { first: 'tube' });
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
  authClient.getProviders().then((info) => { if (alive && info.serverDown && $('au-slot')) $('au-slot').innerHTML = serverDownNote(); });
  return () => { alive = false; stopWave(); };
}
