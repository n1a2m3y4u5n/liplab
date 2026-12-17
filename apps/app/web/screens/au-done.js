// AU4 · 로그인 완료 (피그마 '처음 만나는 화면' 확정) #/auth/done — layout 'full'
// 로그인이 확인되면 이름을 부르고 도카가 통통 뛴다(손 흔들기는 12-16에 뺌). 저절로 넘어가지 않는다(사장님 12-14):
// 아래쪽 단추를 눌러야 처음 온 사람은 첫 연습 고르기로, 다시 온 사람은 가려던 화면으로 간다.
// 확인이 안 되면 멈춰서 '로그인이 안 됐어요'를 보여 준다.
import { nButton, esc } from '../nd.js';
import { haptic } from '../motion.js';
import authClient, { sanitizeNext } from '../auth-client.js';
import { authFrame, links, contactLink } from './nd-first.js';
import { mountVoyage, voyageHtml, greetDoka } from './nd-voyage.js';

export const nd = true;

const helloView = () => `<div class="nf-done">${voyageHtml()}<h1 class="nf-done__hello" role="status"></h1><div class="nf-done__go" id="au-go" hidden></div></div>`;
/** 단추 이름은 누르면 갈 곳: 처음 온 사람은 시작하기, 다시 온 사람은 가려던 화면 */
// 웹 계정 삭제(/account/delete, 서버 화면)에서 로그인하러 온 경우: 로그인 뒤 그 화면으로 돌아간다(새 계정이어도 첫 안내로 가지 않음).
const WEB_DELETE = '/account/delete';
const goLabel = (to, fresh) => (to === WEB_DELETE ? '계정 삭제 화면으로' : fresh ? '시작하기' : to === '/today' ? '오늘 화면으로' : '하던 곳으로 가기');
const failView = (next) => authFrame({
  back: { label: '로그인', href: `#/auth?next=${encodeURIComponent(next)}` },
  title: '로그인이 안 됐어요', text: '연결이 잠깐 끊겼을 수 있어요.\n다시 한번 해 볼까요?',
  body: `<div class="nf-form">${nButton({ label: '다시 해 보기', kind: 'main', block: true, id: 'au-retry' })}${nButton({ label: '다른 방법으로 로그인', block: true, href: `#/auth?next=${encodeURIComponent(next)}` })}</div>${links([contactLink('/auth/done')], '도움')}`,
});

export const render = () => helloView();

export function mount(root, ctx) {
  document.querySelectorAll('.toast-stack .toast').forEach((el) => el.remove());
  const next = sanitizeNext(ctx.query.get('next'));
  const fresh = ctx.query.get('new') === '1' && next !== WEB_DELETE;
  const to = fresh ? '/onboarding/welcome' : next;
  let alive = true; let stopWave = () => {};
  const wave = (opt) => { stopWave(); stopWave = mountVoyage(root.querySelector('[data-nf-voyage]'), opt); };

  function showFail() {
    root.innerHTML = failView(next); wave({ first: 'boat' });
    const h = root.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true });
    haptic('err');
    root.querySelector('#au-retry').addEventListener('click', () => { root.innerHTML = helloView(); check(); });
  }
  function check() {
    wave({ view: 'full', first: 'surf', hold: true });
    authClient.getSession({ force: true }).then((snap) => {
      if (!alive) return;
      if (!snap.authenticated || !snap.user) { showFail(); return; }
      const name = (snap.user.displayName || '').trim();
      root.querySelector('.nf-done__hello').innerHTML = `${name && name !== '나' ? `${esc(name)} 님, ` : ''}반가워요`;
      haptic('ok');
      greetDoka(root.querySelector('[data-nf-voyage]'));
      const go = root.querySelector('#au-go');
      go.innerHTML = nButton({ label: goLabel(to, fresh), kind: 'white', block: true, id: 'au-go-btn' });
      go.hidden = false;
      const btn = go.querySelector('button');
      btn.addEventListener('click', () => { if (to === WEB_DELETE) location.assign(WEB_DELETE); else location.replace(`#${to}`); });
      btn.focus({ preventScroll: true });
    });
  }
  check();
  return () => { alive = false; stopWave(); document.documentElement.classList.remove('boot-hello'); };
}
