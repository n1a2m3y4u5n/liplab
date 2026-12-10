// E1 · 오류 · 오프라인 안내 화면 (사장님 결정 0025: 도카 'oops' + 쉬운 원인 + 재시도/오프라인 대화 카드 이동)
import { button, doka, notice, toast, esc } from '../components.js';
import { NOTICE } from '../data.js';
import { haptic, staggerIn } from '../motion.js';

const COPY = {
  offline: {
    title: '인터넷 연결이 끊어졌어요',
    text: '연결이 필요한 연습 화면은 잠시 열 수 없어요. 대화 카드는 인터넷 없이도 지금 바로 쓸 수 있어요.',
    retryLabel: '연결 다시 확인하기',
  },
  load: {
    title: '화면을 불러오지 못했어요',
    text: '일시적인 연결 문제이거나 파일이 잠시 응답하지 않았어요. 다시 시도하거나 대화 카드를 바로 열 수 있어요.',
    retryLabel: '다시 시도하기',
  },
  notfound: {
    title: '찾으시는 화면을 열 수 없어요',
    text: '주소가 바뀌었거나 없는 화면이에요. 오늘 화면이나 대화 카드로 돌아가 이어서 쓸 수 있어요.',
    retryLabel: '오늘 화면으로 가기',
  },
};

export function render(ctx) {
  const rawKind = ctx.query?.get('kind');
  const kind = rawKind && COPY[rawKind]
    ? rawKind
    : (typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'load');
  const info = COPY[kind];
  const fromPath = ctx.query?.get('from') || '';
  const reportHref = `#/help/contact?category=bug&from=${encodeURIComponent(fromPath || '/error')}`;

  return `<div class="page e1-page">
    <section class="e1-card" role="alert" aria-live="polite" data-stagger>
      <div class="e1-art">${doka({ pose: 'oops', size: 104, label: '연결 오류를 안내하는 도카' })}</div>
      <h1 class="e1-title">${esc(info.title)}</h1>
      <p class="e1-text">${esc(info.text)}</p>
      ${fromPath && kind === 'notfound' ? `<p class="t-meta">입력한 경로: ${esc(fromPath)}</p>` : ''}
      <div class="e1-actions">
        ${button({ label: '오프라인 대화 카드 열기', variant: 'secondary', icon: 'cards', href: '#/cards', block: true })}
        ${button({ label: info.retryLabel, variant: 'primary', icon: 'replay', id: 'e1-retry', block: true })}
      </div>
      <div class="e1-home" style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
        ${button({ label: '문제 알리기', variant: 'tertiary', icon: 'chat', href: reportHref, id: 'e1-report' })}
        ${kind !== 'notfound' ? button({ label: '오늘 화면으로 돌아가기', variant: 'tertiary', href: '#/today' }) : ''}
      </div>
    </section>
    <div data-stagger>${notice('대화 카드는 인터넷 없이도 바로 쓸 수 있어요.', { center: true })}</div>
  </div>`;
}

export function mount(root, ctx) {
  const rawKind = ctx.query?.get('kind');
  const kind = rawKind && COPY[rawKind]
    ? rawKind
    : (typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'load');
  const retryHash = ctx.query?.get('retry') || ctx.lastValidHash || '#/today';

  root.querySelector('#e1-retry')?.addEventListener('click', () => {
    haptic('select');
    if (kind === 'offline' && typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast('아직 인터넷이 연결되지 않았어요. 대화 카드는 그대로 쓸 수 있어요.', { icon: 'info' });
      return;
    }
    if (kind === 'notfound') {
      ctx.go('#/today');
      return;
    }
    const target = retryHash && !retryHash.startsWith('#/error') ? retryHash : '#/today';
    if (location.hash === target) {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } else {
      ctx.go(target);
    }
  });

  staggerIn(root);
}
