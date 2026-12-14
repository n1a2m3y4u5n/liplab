// AU1 · 로그인 (피그마 '처음 만나는 화면' 확정) #/auth
// 파도 장면 옆(위)에서 회사 로그인 세 개(카카오·네이버·구글, 공식 로고·색: brand-logos.js) 가운데 하나를 고른다.
// 이메일 로그인 경로(#/auth/email)는 남아 있지만 이 화면에는 단추가 없다. 이 기기에서 이메일 계정을 쓴 적이 있으면(rememberEmailLogin)
// 아래 링크 줄에만 '이메일 계정으로 로그인'이 나온다. 주소에 ?email=1 을 붙여도 보인다(문의 답장용).
// 상황: 회사 로그인이 취소되거나 안 됐을 때(?oauth_error=) · 서버가 꺼졌을 때 · 그 회사 로그인을 못 쓸 때(단추 꺼짐)
// ?preview=login(외부 공유용 미리보기): 서버 꺼짐 안내·단추 꺼짐을 보이지 않는다(실제 로그인은 app.js가 막음).
import { esc, at } from '../nd.js';
import { BRAND_LOGO } from '../brand-logos.js';
import { isLoginPreview } from '../exhibit.js';
import { haptic } from '../motion.js';
import authClient, { sanitizeNext } from '../auth-client.js';
import { authFrame, note, serverDownNote, links, contactLink, usedEmailLogin, orLine, lastProvider, rememberLastProvider } from './nd-first.js';
import { termsUrl, privacyUrl, NEW_TAB } from '../legal-links.js';
import { mountVoyage } from './nd-voyage.js';

export const nd = true;

const SOCIAL = [['kakao', '카카오로 시작하기'], ['naver', '네이버로 시작하기'], ['google', '구글로 시작하기']];
const ENVELOPE = '<svg class="nf-alt__ico" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="m4 8 8 5.5L20 8"/></svg>';
const socialButton = (last) => ([id, label]) => `<button type="button" class="n-btn" data-provider="${id}">${BRAND_LOGO[id]}<span>${esc(label)}</span>${id === last ? '<span class="nf-recent">최근 사용</span>' : ''}</button>`;

export function render(ctx) {
  const next = sanitizeNext(ctx.query.get('next'));
  const oauthError = ctx.query.get('oauth_error') || '';
  const msg = oauthError === 'cancelled' ? note('소셜 로그인이 취소됐어요. 다른 방법을 골라 주세요.')
    : oauthError ? note('소셜 로그인을 완료하지 못했어요. 다시 해 주세요.', { role: 'alert' }) : '';
  return authFrame({
    start: true,
    title: '립랩 시작하기', hideTitle: true,
    body: `<div class="nf-auth__slot" id="au-slot">${msg}</div>
      <div class="nf-social" role="group" aria-label="회사 계정으로 로그인">${SOCIAL.map(socialButton(lastProvider())).join('')}</div>
      <p class="nf-legal n-t-sub" id="au-legal">시작하면 <a class="nf-legal__a"${at({ href: termsUrl(), ...NEW_TAB })}>이용약관</a>에 동의하고 <a class="nf-legal__a"${at({ href: privacyUrl(), ...NEW_TAB })}>개인정보 처리방침</a>을 확인한 것으로 봐요. 만 14세 이상만 가입할 수 있어요.</p>
      ${usedEmailLogin() || ctx.query.get('email') === '1' ? `${orLine('다른 방법으로 로그인')}<div class="nf-alts"><a class="nf-alt" id="au-go-email" href="#/auth/email?mode=login&next=${encodeURIComponent(next)}"><span class="nf-alt__btn">${ENVELOPE}</span><span class="nf-alt__t">이메일</span></a></div>` : ''}
      ${links([contactLink('/auth')], '문의')}
      <div class="nf-auth__slot" id="au-dev"></div>`,
  });
}

export function mount(root, ctx) {
  const wave = root.querySelector('[data-nf-voyage]');
  const stopWave = wave ? mountVoyage(wave, { first: 'surf' }) : () => {}; // 첫 화면은 파도 장면 없이 로고·도카
  const next = sanitizeNext(ctx.query.get('next'));
  const slot = root.querySelector('#au-slot');
  const buttons = [...root.querySelectorAll('[data-provider]')];
  let alive = true;
  const off = new Set(); // 쓸 수 없는 회사
  let down = false;
  /* 누른 단추 하나만 잠깐 잠근다. 회사 화면에서 뒤로 오면(웹: 뒤로가기 캐시 복원, 앱: 외부 브라우저 닫힘)
     잠금이 남아 다른 단추가 안 눌리던 문제: 돌아온 순간(pageshow·보이기·포커스)과 몇 초 뒤에 꼭 푼다. */
  let lockTimer = 0;
  const unlock = () => {
    clearTimeout(lockTimer);
    if (down) return;
    buttons.forEach((x) => { x.disabled = off.has(x.dataset.provider); x.removeAttribute('aria-busy'); });
  };
  const lock = (b) => { b.disabled = true; b.setAttribute('aria-busy', 'true'); clearTimeout(lockTimer); lockTimer = setTimeout(unlock, 4000); };
  const serverDown = () => { down = true; clearTimeout(lockTimer); slot.innerHTML = serverDownNote(); buttons.forEach((b) => { b.disabled = true; }); };
  const onShow = (e) => { if (e.type !== 'visibilitychange' || document.visibilityState === 'visible') unlock(); };
  // 앱: 외부 브라우저 로그인이 끝나지 않고 돌아옴(native/boot.js oauth). 닫은 것이면 알리지 않고, 실패면 한 줄로 알린다.
  const onAppFail = (e) => {
    unlock();
    const why = e.detail?.reason;
    if (why && why !== 'closed') slot.innerHTML = note('소셜 로그인을 완료하지 못했어요. 다시 해 주세요.', { role: 'alert' });
  };
  window.addEventListener('pageshow', onShow);
  window.addEventListener('focus', onShow);
  document.addEventListener('visibilitychange', onShow);
  window.addEventListener('liplab:login-failed', onAppFail);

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
    rememberLastProvider(b.dataset.provider);
    lock(b);
    try {
      await authClient.startOAuth(b.dataset.provider, { mode: 'login', next });
    } catch (err) {
      if (!alive) return;
      if (err?.serverDown) { serverDown(); return; }
      unlock();
      slot.innerHTML = note(authClient.errorMessage(err), { role: 'alert' });
      b.focus();
    }
  };
  root.addEventListener('click', onClick);
  return () => {
    alive = false; clearTimeout(lockTimer); stopWave(); root.removeEventListener('click', onClick);
    window.removeEventListener('pageshow', onShow); window.removeEventListener('focus', onShow);
    document.removeEventListener('visibilitychange', onShow); window.removeEventListener('liplab:login-failed', onAppFail);
  };
}
