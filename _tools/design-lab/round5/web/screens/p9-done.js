// P9-5 · 내 상황 대화 연습 마침 (다시 하기 · 대화 카드로 저장 · 어려웠던 말 복습 · 기기 내 목록 저장)
import {
  card, button, listRow, list, toast, esc,
} from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { finishSession } from '../learn-store.js';
import { illust } from './dc2-illust.js';
import { ensurePracticeCSS } from './practice-extra.js';
import {
  ensureP9CSS, p9State, getActiveTurns, getPlaceMeta, getModeMeta,
  saveCurrentSituation, saveDialogueToCards,
} from './p9-data.js';

export function render() {
  ensurePracticeCSS();
  ensureP9CSS();
  const turns = getActiveTurns();
  const place = getPlaceMeta(p9State.place);
  const mode = getModeMeta(p9State.mode);
  const title = (p9State.prompt || '다음 주 치과 스케일링').trim();

  const heroBody = `
    <div class="p9-done-head">
      <span class="p9-beta-badge">베타 동안 무료</span>
      <span class="p9-sample-tag">시안 예시 대화예요</span>
    </div>
    <div class="p8-hero">
      ${illust('app-complete')}
      <h1 class="p8-title">내 상황 연습을 마쳤어요</h1>
      <p class="p8-praise">‘${esc(title)}’ 대화를 끝까지 연습했어요. 이 상황은 내 상황 목록에 기기 안에만 남겼어요.</p>
      <div class="p8-metrics" aria-label="연습 요약">
        <div class="p8-metric-cell">
          <span class="p8-metric-label">장소 · 상대</span>
          <strong class="metric__num">${esc(place.label)} · ${esc(p9State.role)}</strong>
        </div>
        <div class="p8-metric-cell">
          <span class="p8-metric-label">대화 길이</span>
          <strong class="metric__num num">${turns.length}턴</strong>
        </div>
        <div class="p8-metric-cell">
          <span class="p8-metric-label">연습 방식</span>
          <strong class="metric__num">${esc(mode.label)}</strong>
        </div>
      </div>
    </div>
  `;

  const nextList = list([
    listRow({ title: '내 상황 목록에서 다시 열기', icon: 'list', value: '기기 내 보관', href: '#/practice/my-situation' }),
    listRow({ title: '어려웠던 말 복습', icon: 'replay', value: `${p9State.bookmarked.size}개 담음`, href: '#/records/hard-words' }),
    listRow({ title: '오늘 화면으로 돌아가기', icon: 'home', href: '#/today' }),
  ], { label: '다음 행동' });

  return `<div class="page p8-page p9-done-page">
    <div class="p8-grid">
      <div data-stagger>
        ${card({ body: heroBody, label: '내 상황 연습 완료' })}
      </div>

      <div class="prac-stack">
        <div data-stagger>
          ${card({
            title: '이어서 할 수 있어요',
            titleSize: 'md',
            body: `
              <div class="prac-card-body">
                ${button({ label: '다시 하기', variant: 'primary', icon: 'replay', href: '#/practice/my-situation/play', id: 'btn-p9-again' })}
                ${button({ label: '이 대화를 대화 카드로 저장', variant: 'secondary', block: true, icon: 'cards', id: 'btn-p9-save-cards' })}
                ${button({ label: '어려웠던 말 복습', variant: 'secondary', block: true, icon: 'notebook', href: '#/records/hard-words', id: 'btn-p9-hard-words' })}
              </div>
            `,
            label: '완료 뒤 행동',
          })}
        </div>

        <div data-stagger>${nextList}</div>
      </div>
    </div>
  </div>`;
}

export function mount(root) {
  saveCurrentSituation();
  finishSession('talk');

  root.querySelector('#btn-p9-save-cards')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const added = saveDialogueToCards();
    haptic('ok');
    toast(
      added > 0 ? `내 차례 문장 ${added}개를 대화 카드에 저장했어요` : '이미 대화 카드에 저장되어 있어요',
      { icon: 'check-circle', duration: 2400 },
    );
    const sp = btn.querySelector('span');
    if (sp) sp.textContent = '대화 카드에 저장했어요';
  });

  staggerIn(root);
}
