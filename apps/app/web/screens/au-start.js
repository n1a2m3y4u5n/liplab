// AU1 · 로그인 (피그마 '처음 만나는 화면' 확정) #/auth
// 파도 장면 옆(위)에서 회사 로그인 네 개와 이메일 가운데 하나를 고른다.
// 상황: 회사 로그인이 취소되거나 안 됐을 때(?oauth_error=) · 서버가 꺼졌을 때 · 그 회사 로그인을 못 쓸 때(단추 꺼짐)
// ?preview=login(외부 공유용 미리보기): 서버 꺼짐 안내·단추 꺼짐을 보이지 않는다(실제 로그인은 app.js가 막음).
import { nButton } from '../nd.js';
import { isLoginPreview } from '../exhibit.js';
import { haptic } from '../motion.js';
import authClient, { sanitizeNext } from '../auth-client.js';
import { authFrame, note, serverDownNote, orLine, links, contactLink } from './nd-first.js';
import { mountVoyage } from './nd-voyage.js';

export const nd = true;

const SOCIAL = [['kakao', '카카오로 시작하기'], ['naver', '네이버로 시작하기'], ['google', '구글로 시작하기'], ['apple', '애플로 시작하기']];

export function render(ctx) {
  const next = sanitizeNext(ctx.query.get('next'));
  const oauthError = ctx.query.get('oauth_error') || '';
  const msg = oauthError === 'cancelled' ? note('소셜 로그인이 취소됐어요. 다른 방법을 골라 주세요.')
    : oauthError ? note('소셜 로그인을 완료하지 못했어요. 다시 해 주세요.', { role: 'alert' }) : '';
  return authFrame({
    start: true,
    title: '립랩 시작하기',
    body: `<div class="nf-auth__slot" id="au-slot">${msg}</div>
      <div class="nf-social" role="group" aria-label="회사 계정으로 로그인">${SOCIAL.map(([id, label]) => nButton({ label, attrs: { 'data-provider': id } })).join('')}</div>
      ${orLine('또는')}
      ${nButton({ label: '이메일로 계속하기', block: true, href: `#/auth/email?next=${encodeURIComponent(next)}`, id: 'au-go-email' })}
      ${links([{ label: '이용약관·개인정보', href: '#/settings/account?view=terms' }, contactLink('/auth')], '약관과 문의')}
      <div class="nf-auth__slot" id="au-dev"></div>`,
  });
}

export function mount(root, ctx) {
  const stopWave = mountVoyage(root.querySelector('[data-nf-voyage]'), { first: 'surf' });
  const next = sanitizeNext(ctx.query.get('next'));
  const slot = root.querySelector('#au-slot');
  const buttons = [...root.querySelectorAll('[data-provider]')];
  let alive = true;
  const off = new Set(); // 쓸 수 없는 회사
  const serverDown = () => { slot.innerHTML = serverDownNote(); buttons.forEach((b) => { b.disabled = true; }); };

  authClient.getProviders().then((info) => {
    if (!alive) return;
    if (info.serverDown) { if (isLoginPreview()) return; serverDown(); return; }
    if (info.devProviderEnabled && !isLoginPreview()) root.querySelector('#au-dev').innerHTML = note('개발용 시험 로그인 사용 중');
    if (!isLoginPreview()) (info.providers || []).forEach((p) => { if (!p.enabled) off.add(p.id); });
    buttons.forEach((b) => { if (off.has(b.dataset.provider)) b.disabled = true; });
  });

  const onClick = async (e) => {
    const b = e.target.closest('[data-provider]'); if (!b || b.disabled) return;
    haptic('select');
    buttons.forEach((x) => { x.disabled = true; });
    try {
      await authClient.startOAuth(b.dataset.provider, { mode: 'login', next });
    } catch (err) {
      if (!alive) return;
      if (err?.serverDown) { serverDown(); return; }
      buttons.forEach((x) => { x.disabled = off.has(x.dataset.provider); });
      slot.innerHTML = note(authClient.errorMessage(err), { role: 'alert' });
      b.focus();
    }
  };
  root.addEventListener('click', onClick);
  return () => { alive = false; stopWave(); root.removeEventListener('click', onClick); };
}
