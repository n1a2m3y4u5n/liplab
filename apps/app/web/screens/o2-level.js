// O2 · 정도 질문 (피그마 '처음 만나는 화면' 확정) #/onboarding/level — 세 단계 가운데 2
// 무엇부터 연습할지 고른다. 고른 것(lvGoal)이 결과 화면의 '첫 연습'이 된다.
import { nButton } from '../nd.js';
import { get, set } from './dc1-extra.js';
import { firstFrame, question, pictureCells, bindCells, PRACTICES } from './nd-first.js';

export const nd = true;

const NEXT = '#/onboarding/sound-check';

export function render() {
  const saved = PRACTICES.some((p) => p.value === get('lvGoal', '')) ? get('lvGoal', '') : '';
  return firstFrame({
    label: '먼저 할 연습', back: '#/onboarding/welcome', skip: { label: '건너뛰기', href: NEXT },
    body: `${question({ step: 2, title: ['무엇부터', '연습하고 싶어요?'], text: ['고른 것이 첫 연습으로 나와요.', '나중에 다른 연습도 할 수 있어요.'] })}
      ${pictureCells({ options: PRACTICES, value: saved, label: '먼저 할 연습' })}
      <div class="nf-foot"><div class="nf-foot__btns">${nButton({ label: '이전', href: '#/onboarding/welcome', cls: 'is-prev' })}${nButton({ label: '다음으로', kind: 'main', id: 'o2-next', disabled: !saved })}</div></div>`,
  });
}

export function mount(root, ctx) {
  const next = root.querySelector('#o2-next');
  bindCells(root, (v) => { set('lvGoal', v); next.disabled = false; });
  next.addEventListener('click', () => ctx.go(NEXT));
}
