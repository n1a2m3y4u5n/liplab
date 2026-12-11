// AU4 · 로그인 완료 (피그마 '처음 만나는 화면' 확정) #/auth/done — layout 'full'
// 잠깐 지나가는 화면: 로그인이 확인되면 이름을 부르고, 처음 온 사람은 환영으로, 다시 온 사람은 가려던 화면으로 간다.
// 확인이 안 되면 멈춰서 '로그인이 안 됐어요'를 보여 준다.
import { nButton, esc } from '../nd.js';
import { haptic } from '../motion.js';
import authClient, { sanitizeNext } from '../auth-client.js';
import { authFrame, links, contactLink } from './nd-first.js';
import { mountVoyage, voyageHtml } from './nd-voyage.js';

export const nd = true;

const STAY = 1800; // 인사가 보이는 시간

const helloView = () => `<div class="nf-done">${voyageHtml()}<h1 class="nf-done__hello" role="status"></h1></div>`;
const failView = (next) => authFrame({
  back: { label: '로그인', href: `#/auth?next=${encodeURIComponent(next)}` },
  title: '로그인이 안 됐어요', text: '연결이 잠깐 끊겼을 수 있어요.\n다시 한번 해 볼까요?',
  body: `<div class="nf-form">${nButton({ label: '다시 해 보기', kind: 'main', block: true, id: 'au-retry' })}${nButton({ label: '다른 방법으로 로그인', block: true, href: `#/auth?next=${encodeURIComponent(next)}` })}</div>${links([contactLink('/auth/done')], '도움')}`,
});

export const render = () => helloView();

export function mount(root, ctx) {
  document.querySelectorAll('.toast-stack .toast').forEach((el) => el.remove());
  const next = sanitizeNext(ctx.query.get('next'));
  const to = ctx.query.get('new') === '1' ? '/onboarding/welcome' : next;
  let alive = true; let timer = 0; let stopWave = () => {};
  const wave = (opt) => { stopWave(); stopWave = mountVoyage(root.querySelector('[data-nf-voyage]'), opt); };

  function showFail() {
    root.innerHTML = failView(next); wave({ first: 'boat' });
    const h = root.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true });
    haptic('err');
    root.querySelector('#au-retry').addEventListener('click', () => { root.innerHTML = helloView(); check(); });
  }
  function check() {
    wave({ view: 'full', first: 'surf' });
    authClient.getSession({ force: true }).then((snap) => {
      if (!alive) return;
      if (!snap.authenticated || !snap.user) { showFail(); return; }
      const name = (snap.user.displayName || '').trim();
      root.querySelector('.nf-done__hello').innerHTML = `${name && name !== '나' ? `${esc(name)} 님, ` : ''}반가워요`;
      haptic('ok');
      timer = setTimeout(() => { location.replace(`#${to}`); }, STAY);
    });
  }
  check();
  return () => { alive = false; clearTimeout(timer); stopWave(); };
}
