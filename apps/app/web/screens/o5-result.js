// O5 · 내 시작점 (피그마 '처음 만나는 화면' 확정) #/onboarding/result
// 소리 체크에서 나온 시작점 한 곳에 도카가 떠 있고, 정도 질문에서 고른 첫 연습을 바로 시작한다.
import { nButton, esc } from '../nd.js';
import { get } from './dc1-extra.js';
import { applyLearning } from '../learn-store.js';
import { firstFrame, question, userName, startPoint, hasStartPoint, START_POINTS, PRACTICES } from './nd-first.js';
import { startScene, picture } from './nd-first-art.js';
import { startHref } from '../learner.js';

export const nd = true;

/** 정도 질문의 답. 건너뛰었으면 '눈으로 먼저'는 입 모양 보기, 나머지는 듣기 */
const firstPractice = (point) => PRACTICES.find((p) => p.value === get('lvGoal', '')) ?? PRACTICES[point === 0 ? 1 : 0];

export function render() {
  applyLearning();
  const point = startPoint(); const first = firstPractice(point);
  const checked = hasStartPoint(); const name = userName();
  // 소리 체크를 건너뛰었으면 기본 시작점이라고 알리고, 나중에 다시 할 수 있게 한다
  const title = checked ? [name ? `${name} 님은` : '처음에는', '여기서 시작해요'] : ['소리 체크를 건너뛰어서', '기본 시작점이에요'];
  const text = checked ? '시작점은 나중에 다시 찾을 수 있어요.' : '지금은 기본값인 낱말·문장에서 시작해요. 소리 체크를 하면 내게 맞는 시작점을 찾아요.';
  const more = checked ? nButton({ label: '청력 검사표 넣기', href: '#/onboarding/audiogram' }) : nButton({ label: '소리 체크 하기', href: '#/onboarding/sound-check' });
  return firstFrame({
    label: '내 시작점', back: '#/onboarding/sound-check', skip: { label: '나중에 하기', href: '#/today' },
    body: `${question({ title, text })}
      ${startScene(START_POINTS, point)}
      <div class="nf-result"><div class="nf-result__first">${picture(first.pic)}<p><span class="n-t-sub n-c-sub">첫 연습</span><br><strong class="n-t-card">${esc(first.label)}</strong></p></div>
        <div class="nf-result__btns">${more}${nButton({ label: '첫 연습 5분 시작', kind: 'main', href: first.value === 'listen' ? startHref() : first.href })}</div></div>`,
  });
}
