// O5 · 내 시작점 결과 — 시작 단계 + 첫 20자모 소리 지도 + 첫 5분 연습 시작 (도카가 나오는 자리)
import { button, listRow, notice, doka } from '../components.js';
import { USER, TODAY, PHONEMES, BAND_LABEL, NOTICE, LING6 } from '../data.js';
import { staggerIn } from '../motion.js';
import { useCss, get } from './dc1-extra.js';
import { applyLearning } from '../learn-store.js';

// 연습 시작점 5칸 (앱의 BAND_NAME)
const BANDS = ['눈으로 먼저', '소리 알아차리기', '모음', '자음', '잡음 속 자음'];
const NOW = 3;
const START = ['ㅅ', 'ㅈ', 'ㅊ'];

function map() {
  return (['low', 'mid', 'high']).map((b) => `<div class="dc1-map__band" data-band="${b}">
    <p class="dc1-map__label"><span class="dc1-map__bar" aria-hidden="true"></span>${BAND_LABEL[b]}</p>
    <div class="dc1-map__grid">${PHONEMES.filter((p) => p.band === b).map((p) => `<span class="dc1-jamo${START.includes(p.label) ? ' is-start' : ''}" aria-label="${p.label}${START.includes(p.label) ? ', 처음 연습할 소리' : ''}">${p.label}</span>`).join('')}</div>
  </div>`).join('');
}

export function render() {
  applyLearning();
  useCss();
  const chk = get('check', null);
  const rows = [
    listRow({ title: '착용 기기', value: get('lv0', USER.device) }),
    listRow({ title: '첫 연습', value: TODAY.title }),
    listRow({ title: '하루 연습', value: get('lv4', '5분') }),
    chk ? listRow({ title: '소리 체크', value: chk.skipLing ? '건너뜀' : `들린 소리 ${chk.heard} / ${LING6.length}` }) : '',
  ].join('');
  const ruler = BANDS.map((b, i) => `<div class="dc1-ruler__step${i === NOW ? ' is-on' : i < NOW ? ' is-before' : ''}"${i === NOW ? ' aria-current="step"' : ''}><span class="dc1-ruler__tick"></span>${b}</div>`).join('');
  return `<div class="page dc1-page">
    <div class="dc1-split dc1-split--66">
      <section class="dc1-col" data-stagger aria-label="내 시작점">
        <div class="dc1-panel">
          <div class="dc1-o5__hero">
            ${doka({ pose: 'happy', size: 96 })}
            <h1 class="dc1-title dc1-title--xl">${USER.name}님의 시작점은 ‘자음’이에요</h1>
          </div>
          <div class="dc1-ruler" role="img" aria-label="연습 시작점 다섯 칸 중 네 번째, 자음">${ruler}</div>
          <div class="dc1-rows">${rows}</div>
          <p class="dc1-plain">시작점은 언제든 설정에서 바꿀 수 있어요. 연습하면서 맞춰 가요.</p>
        </div>
        <div class="dc1-actions">
          ${button({ label: '첫 5분 연습 시작', variant: 'primary', href: '#/practice/listen', iconRight: 'arrow-right' })}
          ${button({ label: '대화 카드 먼저 보기', variant: 'secondary', href: '#/cards' })}
          ${button({ label: '답 바꾸기', variant: 'tertiary', href: '#/onboarding/level' })}
        </div>
      </section>
      <section class="dc1-col" data-stagger aria-label="첫 소리 지도">
        <div class="dc1-panel">
          <div class="dc1-panel__head"><h2>내 소리 지도 · 20자모</h2></div>
          <div class="dc1-map">${map()}</div>
          <div class="dc1-key"><span><i class="is-start"></i>처음 연습할 소리</span><span><i></i>차례로 만나요</span></div>
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root) { staggerIn(root); }
