// O1 · 환영 (피그마 '처음 만나는 화면' 확정) #/onboarding/welcome — 세 단계 가운데 1
// 귀에 쓰는 기기를 그림으로 고른다. 설정의 '내 듣기 정보 > 쓰는 기기'와 같은 말, 같은 저장 자리(lv0)를 쓴다.
import { nButton } from '../nd.js';
import { get, set } from './dc1-extra.js';
import { firstFrame, question, pictureCells, bindCells, userName } from './nd-first.js';

export const nd = true;

const DEVICES = [
  { value: '보청기', label: '보청기', pic: 'aid' },
  { value: '인공와우', label: '인공와우', pic: 'implant' },
  { value: '둘 다', label: '둘 다', pic: 'both' },
  { value: '쓰지 않아요', label: '쓰지 않아요', pic: 'none' },
];
const NEXT = '#/onboarding/level';

export function render() {
  const saved = DEVICES.some((d) => d.value === get('lv0', '')) ? get('lv0', '') : '';
  return firstFrame({
    label: '쓰는 기기', skip: { label: '건너뛰기', href: NEXT },
    body: `${question({ step: 1, title: ['귀에 어떤 기기를', '쓰고 있나요?'], text: ['세 단계만 거치면', userName() ? `${userName()} 님에게 맞는 연습이 나와요.` : '나에게 맞는 연습이 나와요.'] })}
      ${pictureCells({ options: DEVICES, value: saved, label: '쓰는 기기' })}
      <div class="nf-foot"><div class="nf-foot__btns">${nButton({ label: '다음으로', kind: 'main', id: 'o1-next', disabled: !saved })}</div></div>`,
  });
}

export function mount(root, ctx) {
  const next = root.querySelector('#o1-next');
  bindCells(root, (v) => { set('lv0', v); next.disabled = false; });
  next.addEventListener('click', () => ctx.go(NEXT));
}
