// S1 · 정도 프로필·체크 다시 — 고른 답 고치기, 4주마다 소리 체크 다시
import { appHeader, button, listRow, openSheet, toast, notice, banner } from '../components.js';
import { LEVEL_QUESTIONS, USER, NOTICE } from '../data.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss, get, set, choiceList, bindChoices } from './dc1-extra.js';
import { applyLearning } from '../learn-store.js';
import { pullHearing, pushSoon } from '../hearing-sync.js';

const TITLES = ['착용 기기', '평소 듣기', '주 대화 방법', '힘든 순간', '하루 연습'];
const DEFAULTS = [USER.device, LEVEL_QUESTIONS[1].options[1], LEVEL_QUESTIONS[2].options[0], LEVEL_QUESTIONS[3].options[0], LEVEL_QUESTIONS[4].options[0]];
const val = (i) => get(`lv${i}`, DEFAULTS[i]);
const BANDS = ['눈으로 먼저', '소리 알아차리기', '모음', '자음', '잡음 속 자음'];

function rowsHtml() {
  return LEVEL_QUESTIONS.map((q, i) => `<button type="button" class="row" data-edit="${i}" data-ripple style="width:100%;text-align:left">
    <span class="row__left"><span class="row__title">${TITLES[i]}</span></span>
    <span class="row__right"><span class="row__value" style="white-space:normal;text-align:right">${val(i)}</span><svg class="ico-sm" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M181.66,133.66l-80,80a8,8,0,0,1-11.32-11.32L164.69,128,90.34,53.66a8,8,0,0,1,11.32-11.32l80,80A8,8,0,0,1,181.66,133.66Z"/></svg></span>
  </button>`).join('');
}

export function render() {
  applyLearning();
  useCss();
  const ruler = BANDS.map((b, i) => `<div class="dc1-ruler__step${i === 3 ? ' is-on' : i < 3 ? ' is-before' : ''}"><span class="dc1-ruler__tick"></span>${b}</div>`).join('');
  return `<div class="page dc1-page">
    ${appHeader({ title: '정도 프로필', back: '#/settings', settings: false })}
    <div class="dc1-split dc1-split--75">
      <div class="dc1-col" data-stagger>
        <section class="dc1-panel" aria-label="내가 고른 것">
          <h2>내가 고른 것</h2>
          <div class="dc1-rows" id="s1-rows">${rowsHtml()}</div>
        </section>
        <section class="dc1-panel" aria-label="연습 시작점">
          <h2>연습 시작점</h2>
          <div class="dc1-ruler" role="img" aria-label="연습 시작점 다섯 칸 중 네 번째, 자음">${ruler}</div>
          <p class="dc1-plain">답을 고치면 시작점도 같이 맞춰져요. 연습하는 동안에도 조금씩 바뀌어요.</p>
        </section>
      </div>
      <div class="dc1-col" data-stagger>
        <section class="dc1-panel" aria-label="소리 체크 다시">
          <h2>소리 체크 다시 하기</h2>
          <p class="dc1-plain">4주마다 한 번 다시 해 보면 시작점이 지금 귀에 맞춰져요. 2분이면 돼요.</p>
          ${button({ label: '소리 체크 다시 하기', variant: 'primary', href: '#/onboarding/sound-check', icon: 'ear' })}
          ${button({ label: '청력 검사표 숫자 입력', variant: 'secondary', href: '#/onboarding/audiogram', icon: 'notebook' })}
        </section>
      </div>
    </div>
  </div>`;
}

export function mount(root) {
  const rowsEl = root.querySelector('#s1-rows');
  pullHearing().then((r) => { if (r.used) rowsEl.innerHTML = rowsHtml(); });
  rowsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit]');
    if (!b) return;
    const i = Number(b.dataset.edit);
    const q = LEVEL_QUESTIONS[i];
    let sel = val(i);
    openSheet({
      title: q.q,
      body: choiceList(q.options, { selected: sel, small: true, label: q.q }),
      actions: [
        { label: '취소', variant: 'secondary' },
        { label: '저장', variant: 'primary', onClick: () => { set(`lv${i}`, sel); rowsEl.innerHTML = rowsHtml(); if (i === 0) pushSoon(); toast('저장했어요', { icon: 'check-circle' }); } },
      ],
    });
    const sheet = document.querySelector('#overlay-root .sheet__body');
    bindChoices(sheet, (v) => { sel = v; haptic('select'); });
  });
  staggerIn(root);
}
