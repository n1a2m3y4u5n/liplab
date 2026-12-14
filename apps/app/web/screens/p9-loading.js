// P9-2 · 대화 만드는 중: 적은 문장을 그대로 두고 아래에 얼마나 걸리는지 보여 준다.
// 다 만들면 바로 대화로 들어가고, 못 만들면 '다시 만들기'와 '문장 고치기'.
import { nButton, nIcon, appear } from '../nd.js';
import { p9State, generateDialogue } from './p9-data.js';
import { sentence, fitSentence, blanksFull } from './p9-setup.js';

export const nd = true;
export const layout = 'sub'; // 메뉴가 있는 화면

const SETUP = '#/practice/my-situation';
const waiting = () => `<div class="nk-wait" role="status"><p class="n-t-title" data-say>10초 안에 끝나요</p><div class="nk-wait__bar" aria-hidden="true"><i></i></div>${nButton({ label: '그만 만들기', id: 'nk-stop' })}</div>`;
/** 못 만든 까닭 중에 사람이 알면 도움이 되는 것만 한 줄 */
function why() {
  const n = p9State.genNote || '';
  if (/로그인/.test(n)) return '로그인하면 만들 수 있어요';
  if (/일상 상황/.test(n)) return '일상에서 있을 만한 상황으로 적어 주세요';
  if (/너무 자주/.test(n)) return '잠시 뒤에 다시 만들어 주세요';
  return '';
}
const failed = () => `<div>${why() ? `<p class="nk-wait__why n-t-body n-c-sub">${why()}</p>` : ''}<div class="nk-make__acts is-stack">${nButton({ label: '다시 만들기', kind: 'main', id: 'nk-retry' })}${nButton({ label: '문장 고치기', id: 'nk-fix', cls: 'nk-make__sub' })}</div></div>`;

export function render() {
  return `<div class="n-page nk-make">
    <header class="n-head"><h1 class="n-head__title n-t-title" id="nk-title" tabindex="-1">대화를 만들고 있어요</h1></header>
    ${sentence()}
    <div data-foot>${waiting()}</div>
  </div>`;
}

export function mount(root, ctx) {
  if (!blanksFull()) { location.replace(SETUP); return undefined; }
  document.querySelectorAll('[data-tab="practice"]').forEach((el) => { el.classList.add('is-active'); el.setAttribute('aria-current', 'page'); });
  const foot = root.querySelector('[data-foot]');
  const head = root.querySelector('.n-head'); const title = root.querySelector('#nk-title');
  let raf = 0; let seq = 0; let dead = false;

  function start() {
    const me = ++seq; const t0 = performance.now();
    foot.innerHTML = waiting();
    title.textContent = '대화를 만들고 있어요'; head.classList.remove('is-fail'); head.querySelector('.n-ico')?.remove();
    const bar = foot.querySelector('.nk-wait__bar > i'); const say = foot.querySelector('[data-say]');
    foot.querySelector('#nk-stop').addEventListener('click', () => { seq += 1; ctx.go(SETUP); });
    const tick = (now) => { // 10초에 열에 아홉까지 차고, 더 걸리면 거기서 천천히
      if (me !== seq || dead) return;
      const s = (now - t0) / 1000;
      bar.style.setProperty('--p', (s < 10 ? 0.9 * (s / 10) : 0.9 + 0.08 * (1 - Math.exp((10 - s) / 8))).toFixed(3));
      if (s >= 10 && say.dataset.late !== '1') { say.dataset.late = '1'; say.textContent = '조금 더 걸려요'; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    (p9State.genPromise || generateDialogue()).then((ok) => {
      if (me !== seq || dead) return;
      cancelAnimationFrame(raf);
      if (ok) { bar.style.setProperty('--p', 1); location.replace('#/practice/my-situation/play'); return; }
      foot.innerHTML = failed(); appear(foot.firstElementChild);
      title.textContent = '대화를 못 만들었어요'; head.classList.add('is-fail'); title.insertAdjacentHTML('beforebegin', nIcon('alert'));
      foot.querySelector('#nk-retry').addEventListener('click', start);
      foot.querySelector('#nk-fix').addEventListener('click', () => ctx.go(SETUP));
      title.focus({ preventScroll: true });
    });
  }
  start();
  fitSentence(root);
  document.fonts?.ready.then(() => { if (!dead) fitSentence(root); });
  const onResize = () => fitSentence(root);
  window.addEventListener('resize', onResize);
  return () => { dead = true; cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
}
