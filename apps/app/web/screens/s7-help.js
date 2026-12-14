// S7 · 도움말과 문의 (피그마 '설정' 확정 화면): 자주 묻는 다섯 가지 · 글로 물어보기
import { nButton } from '../nd.js';
import { nsHead, nsFolds, bindFolds } from './nd-settings.js';
import { versionBlock, mountVersion } from './s7-version.js';

export const nd = true;

const FAQ = [
  ['소리가 안 나와요', '음량과 무음 스위치를 먼저 확인해 주세요.\n소리 없이 화면으로도 연습할 수 있어요.'],
  ['입 모양이 잘 안 보여요', '화면을 밝게 하고 느리게 보기를 눌러 보세요.'],
  ['인터넷이 끊겨도 쓸 수 있나요?', '네. 대화 카드는 인터넷 없이도 쓸 수 있어요.'],
  ['연습 기록은 어디에 있나요?', '지금 쓰는 기기에 있어요.\n로그인하면 백업도 할 수 있어요.'],
  ['립랩은 병원 검사인가요?', '아니에요. 일상 듣기와 말하기 연습을 돕는 도구예요.\n청력검사를 대신하지 않아요.'],
];

export function render() {
  return `<div class="n-page ns-page is-near">
    ${nsHead({ title: '도움말과 문의' })}
    <div class="ns-two">
      <section aria-label="자주 묻는 질문">${nsFolds(FAQ, 0)}</section>
      <section class="ns-card ns-ask-card" aria-label="글로 물어보기"><div><h2 class="n-t-card">글로 물어보세요</h2><p class="n-t-body n-c-sub">답장은 이메일로 보내 드려요.</p></div>${nButton({ label: '문의하기', kind: 'main', block: true, href: '#/help/contact?from=/settings/help' })}</section>
    </div>
    ${versionBlock()}
  </div>`;
}

export function mount(root) { const a = bindFolds(root); const b = mountVersion(root); return () => { a?.(); b?.(); }; }
