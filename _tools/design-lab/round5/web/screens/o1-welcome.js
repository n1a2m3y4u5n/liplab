// O1 · 환영 — 한 줄 소개, 비의료 고지, 정도 분류 시작 (도카가 나오는 자리)
import { button, listRow, notice } from '../components.js';
import { NOTICE } from '../data.js';
import { staggerIn } from '../motion.js';
import { useCss, illust } from './dc1-extra.js';

export function render() {
  useCss();
  const lines = [
    listRow({ title: '듣기', icon: 'ear', value: '소리의 모양을 보며' }),
    listRow({ title: '독화', icon: 'lips', value: '입모양을 보며' }),
    listRow({ title: '말하기', icon: 'mic', value: '내 목소리 높낮이를 보며' }),
  ].join('');
  return `<div class="page dc1-page">
    <div class="dc1-split dc1-o1">
      <div class="dc1-o1__art" data-stagger>${illust('app-welcome')}</div>
      <div class="dc1-o1__copy">
        <div class="o1-brand" data-stagger>
          <img src="../brand/lockup-ko.svg" alt="립랩" />
        </div>
        <div data-stagger>
          <h1 class="dc1-title dc1-title--xl">소리가 보이는 연습실, 립랩</h1>
        </div>
        <p class="dc1-lead" data-stagger>하루 5분, 듣기·독화·말하기를 눈으로 확인하며 연습해요. 먼저 1분만 내 연습 시작점을 찾아요.</p>
        <div class="dc1-o1__lines" data-stagger>${lines}</div>
        <div class="dc1-actions" data-stagger>
          ${button({ label: '내 시작점 찾기 · 1분', variant: 'primary', href: '#/onboarding/level', iconRight: 'arrow-right' })}
          ${button({ label: '대화 카드부터 쓸게요', variant: 'secondary', href: '#/cards' })}
        </div>
        <div data-stagger>${notice('청력검사가 아니며 진단·치료하지 않아요. 연습 시작점을 찾는 참고 분류예요.')}</div>
      </div>
    </div>
  </div>`;
}

export function mount(root) { staggerIn(root); }
