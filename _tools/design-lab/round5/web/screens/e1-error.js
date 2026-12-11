// E1 · 연결 안내 (피그마 '설정' 확정 화면): 무슨 일인지 한 줄, 할 일 단추 하나
import { nButton, nIcon, esc } from '../nd.js';
import { toast } from '../components.js';
import { haptic } from '../motion.js';

export const nd = true;
export const layout = 'sub'; // PC에서는 옆 메뉴가 보인다

const COPY = {
  offline: { icon: 'offline', title: '인터넷이 끊겼어요', action: '다시 연결' },
  load: { icon: 'alert', title: '화면을 불러오지 못했어요', action: '다시 불러오기' },
  notfound: { icon: 'help', title: '없는 화면이에요', action: '오늘로 가기' },
};

const kindOf = (ctx) => {
  const k = ctx.query?.get('kind');
  return k && COPY[k] ? k : (typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'load');
};

export function render(ctx) {
  const c = COPY[kindOf(ctx)];
  return `<div class="n-page ns-page ns-err">
    <section class="ns-err__main" role="alert"><span class="ns-err__mark">${nIcon(c.icon)}</span><h1 class="n-t-title">${esc(c.title).replace('화면을 ', '화면을 <br class="ns-only-phone"/>')}</h1></section>
    ${nButton({ label: c.action, kind: 'main', id: 'e1-retry' })}
  </div>`;
}

export function mount(root, ctx) {
  const kind = kindOf(ctx);
  const retryHash = ctx.query?.get('retry') || ctx.lastValidHash || '#/today';
  root.querySelector('#e1-retry')?.addEventListener('click', () => {
    haptic('select');
    if (kind === 'offline' && typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast('아직 인터넷이 연결되지 않았어요', { icon: 'info' });
      return;
    }
    if (kind === 'notfound') { ctx.go('#/today'); return; }
    const target = retryHash && !retryHash.startsWith('#/error') ? retryHash : '#/today';
    if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
    else ctx.go(target);
  });
}
