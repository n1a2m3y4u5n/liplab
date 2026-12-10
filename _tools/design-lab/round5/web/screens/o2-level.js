// O2 · 정도 분류 질문 — 한 화면 한 질문 (5문항), 건너뛰기·잘 모르겠어요 상시
import { button, progress, setProgress, notice, icon } from '../components.js';
import { LEVEL_QUESTIONS, NOTICE } from '../data.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss, get, set, choiceList, bindChoices, guideList } from './dc1-extra.js';

const SHORT = ['착용 기기', '평소 듣기', '주 대화 방법', '힘든 순간', '하루 연습 시간'];
const N = LEVEL_QUESTIONS.length;

function view(i, sel) {
  const q = LEVEL_QUESTIONS[i];
  const last = i === N - 1;
  return `<div class="dc1-split dc1-split--57" id="o2-in">
    <section class="dc1-panel dc1-panel--tall" data-stagger aria-label="질문">
      <div class="dc1-step">
        <span class="dc1-step__text num" id="o2-count">${i + 1} / ${N}</span>
        ${progress({ value: i, max: N, size: 'thin', label: '정도 분류 진행', id: 'o2-bar' })}
      </div>
      <h1 class="dc1-title dc1-title--xl" id="o2-q">${q.q}</h1>
      ${guideList(SHORT, i)}
    </section>
    <section class="dc1-col" data-stagger aria-label="답 고르기">
      ${choiceList(q.options, { selected: sel, label: q.q })}
      <div class="dc1-actions">
        ${button({ label: last ? '내 시작점 보기' : '다음 질문으로', variant: 'primary', id: 'o2-next', disabled: !sel, iconRight: 'arrow-right' })}
        ${last ? button({ label: '소리 체크도 해 볼게요 · 2분', variant: 'secondary', href: '#/onboarding/sound-check', icon: 'ear' })
          : button({ label: '소리 체크로 바로 찾기', variant: 'secondary', href: '#/onboarding/sound-check', icon: 'ear' })}
        ${i === 1 ? button({ label: '청력 검사표 숫자가 있어요', variant: 'tertiary', href: '#/onboarding/audiogram', icon: 'notebook' }) : ''}
        ${i > 0 ? button({ label: '이전 질문', variant: 'tertiary', id: 'o2-prev', icon: 'arrow-left' }) : ''}
      </div>
    </section>
  </div>`;
}

export function render() {
  useCss();
  return `<div class="page dc1-page" id="o2-root">${view(0, get('lv0', ''))}</div>`;
}

export function mount(root, ctx) {
  const host = root.querySelector('#o2-root');
  let i = 0;
  let sel = get('lv0', '');
  const onKey = (e) => {
    if (document.querySelector('#overlay-root .scrim')) return;
    if (/^[1-9]$/.test(e.key) && api) api.pick(Number(e.key) - 1);
    else if (e.key === 'Enter' && sel) { e.preventDefault(); next(); }
  };
  let api = null;
  function bind() {
    api = bindChoices(host, (v) => {
      sel = v; set(`lv${i}`, v); haptic('select');
      const b = host.querySelector('#o2-next');
      b.disabled = false; b.removeAttribute('aria-disabled');
    });
    host.querySelector('#o2-next')?.addEventListener('click', next);
    host.querySelector('#o2-prev')?.addEventListener('click', () => go(i - 1));
    staggerIn(host);
  }
  function go(n) {
    i = n; sel = get(`lv${i}`, '');
    host.innerHTML = view(i, sel);
    bind();
    requestAnimationFrame(() => setProgress(host.querySelector('#o2-bar'), i + 1, N));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function next() {
    if (!sel) return;
    if (i < N - 1) go(i + 1);
    else ctx.go('#/onboarding/result');
  }
  bind();
  requestAnimationFrame(() => setProgress(host.querySelector('#o2-bar'), 1, N));
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}
