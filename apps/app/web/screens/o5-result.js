// O5 · 내 시작점 (피그마 '처음 만나는 화면' 확정) #/onboarding/result
// 소리 체크에서 나온 시작점 한 곳에 도카가 떠 있고, 정도 질문에서 고른 첫 연습을 바로 시작한다.
import { nButton, esc } from '../nd.js';
import { get } from './dc1-extra.js';
import { applyLearning } from '../learn-store.js';
import { firstFrame, question, userName, startPoint, START_POINTS, PRACTICES } from './nd-first.js';
import { startScene, picture } from './nd-first-art.js';
import { startHref } from '../learner.js';

export const nd = true;

/** 정도 질문의 답. 건너뛰었으면 '눈으로 먼저'는 입 모양 보기, 나머지는 듣기 */
const firstPractice = (point) => PRACTICES.find((p) => p.value === get('lvGoal', '')) ?? PRACTICES[point === 0 ? 1 : 0];

export function render() {
  applyLearning();
  const point = startPoint(); const first = firstPractice(point);
  return firstFrame({
    label: '내 시작점', skip: { label: '나중에 하기', href: '#/today' },
    body: `${question({ title: [`${userName()} 님은`, '여기서 시작해요'], text: '시작점은 나중에 다시 찾을 수 있어요.' })}
      ${startScene(START_POINTS, point)}
      <div class="nf-result"><div class="nf-result__first">${picture(first.pic)}<p><span class="n-t-sub n-c-sub">첫 연습</span><br><strong class="n-t-card">${esc(first.label)}</strong></p></div>
        <div class="nf-result__btns">${nButton({ label: '청력 검사표 넣기', href: '#/onboarding/audiogram' })}${nButton({ label: '첫 연습 5분 시작', kind: 'main', href: first.value === 'listen' ? startHref() : first.href })}</div></div>`,
  });
}
