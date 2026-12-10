// S5 · 요금제 — 베타 전부 무료 안내 / 출시 뒤 요금. 내 상황 맞춤 연습(P9)은 출시 뒤 유료 기능
import { appHeader, toggleRow, icon, toast, notice } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss, illust, get, set } from './dc1-extra.js';
import { api } from '../api-client.js';

const FREE_NOW = ['카드 번호 같은 결제 정보를 받지 않아요', '내가 동의하지 않으면 결제되지 않아요', '어떤 요금이든 내 기록은 그대로 남아요'];
const ALWAYS_FREE = ['내 듣기 프로필과 소리 체크', '대화 카드, 상황 카드 읽기', '‘나와 대화하는 법’ 카드, 가족 1분 안내', '어려웠던 말 모음과 병원용 내보내기', '기록 내려받기, 계정 지우기', '글씨 크기·진하게 보기·진동·재생 속도 설정 전부', '피로 점검, 매달 한 번 실제 대화 확인', '선생님이 낸 숙제 하기'];
const TIERS = [
  { name: '기본', month: '0원', year: null, gives: '언제나 무료인 것 전부, 오늘의 연습 하루 1회(약 10분)' },
  { name: '혼자 쓰기', month: '7,900원', year: '59,000원', gives: '무제한 연습, 모든 목소리·소음, 자세한 기록, 내 상황 맞춤 연습(출시 뒤)' },
  { name: '가족', month: '12,900원', year: '99,000원', gives: '학습자 4명까지 혼자 쓰기와 같은 기능, 보호자 자세히 보기' },
  { name: '선생님', month: '19,900원', year: '199,000원', gives: '언어재활사·청능사용. 학습자 30명, 숙제 묶음, 어려워하는 소리 보기' },
];
const STEPS = [['지금', '무료 기간이에요'], ['출시일', '30일 동안 모든 기능이 그대로예요'], ['출시 30일 뒤', '고른 요금으로, 안 고르면 기본(무료)으로 돌아가요. 기록은 그대로예요']];

const won = (n) => `${n.toLocaleString('ko-KR')}원`;

/** 서버 가격표(/billing/catalog)가 있으면 그 값으로 가격을 맞춘다. 없으면 위의 기본 표를 그대로 쓴다. */
function tiersFrom(cat) {
  if (!cat?.skus) return TIERS;
  const by = (plan, period) => cat.skus.find((x) => x.plan === plan && x.period === period && x.renews)?.priceKrw;
  const map = { '혼자 쓰기': 'plus', 가족: 'family', 선생님: 'therapist' };
  return TIERS.map((t) => {
    const plan = map[t.name];
    if (!plan) return t;
    const m = by(plan, 'month');
    const y = by(plan, 'year');
    return { ...t, month: m ? won(m) : t.month, year: y ? won(y) : t.year };
  });
}

function tiersHtml(list) {
  return list.map((t) => `<details class="dc1-tier"><summary><span class="dc1-tier__name">${t.name}</span><span class="dc1-tier__price num">${t.month}${t.year ? '<small>한 달</small>' : ''}</span></summary>
    <div class="dc1-tier__body"><p>${t.gives}</p>${t.year ? `<p>1년이면 <b class="num">${t.year}</b></p>` : '<p>결제 없이 써요</p>'}</div></details>`).join('');
}

export function render() {
  useCss();
  const tier = (t) => `<details class="dc1-tier"><summary><span class="dc1-tier__name">${t.name}</span><span class="dc1-tier__price num">${t.month}${t.year ? '<small>한 달</small>' : ''}${icon('caret-down', { size: 'xs' })}</span></summary>
    <div class="dc1-tier__body"><p>${t.gives}</p>${t.year ? `<p>1년이면 <b class="num">${t.year}</b></p>` : '<p>결제 없이 써요</p>'}</div></details>`;
  return `<div class="page dc1-page">
    ${appHeader({ title: '요금제', back: '#/settings', settings: false })}
    <div class="dc1-split dc1-split--66">
      <div class="dc1-col" data-stagger>
        <section class="dc1-panel dc1-now" aria-label="지금은 모두 무료">
          <div class="dc1-plan-art">${illust('app-plan')}</div>
          <p class="dc1-now__big">지금은 모든 기능이 무료예요</p>
          <ul class="dc1-ticks">${FREE_NOW.map((t) => `<li>${icon('check-circle', { size: 'sm', fill: true })}<span>${t}</span></li>`).join('')}</ul>
        </section>
        <section class="dc1-panel" aria-label="출시 일정">
          <h2>출시 일정</h2>
          <div>${STEPS.map(([k, t], i) => `<div class="dc1-date${i === 0 ? ' is-now' : ''}"><b>${k}</b><span>${t}</span></div>`).join('')}</div>
          ${toggleRow({ label: '출시 소식 한 번 받기(광고 없음)', name: 'news', checked: !!get('newsOpt', false) })}
        </section>
      </div>
      <div class="dc1-col" data-stagger>
        <section class="dc1-panel" aria-label="출시 뒤 요금">
          <div class="dc1-panel__head"><h2>출시 뒤 요금</h2><span class="dc1-panel__meta">세금 포함, 바뀔 수 있어요</span></div>
          <div id="s5-tiers">${TIERS.map(tier).join('')}</div>
          <div class="dc1-rows dc1-done-rows">
            <a class="row" href="#/practice/my-situation">
              <span class="row__left">${icon('chat', { size: 'sm' })}<span class="row__title">내 상황 맞춤 연습</span></span>
              <span class="row__right"><span class="row__value" style="white-space:normal;text-align:right">베타 동안 무료 · 출시 뒤 혼자 쓰기부터</span>${icon('caret-right', { size: 'sm' })}</span>
            </a>
          </div>
          <p class="t-meta">나눔 요금은 혼자 쓰기 1년 <span class="num">12,000원</span>, 가족 1년 <span class="num">19,000원</span>이에요. 소득 지원을 받으면 체크만 해요.</p>
        </section>
        <section class="dc1-panel" aria-label="출시 뒤에도 언제나 무료">
          <div class="dc1-panel__head"><h2>출시 뒤에도 언제나 무료</h2><span class="dc1-panel__meta num">${ALWAYS_FREE.length}가지</span></div>
          <p class="dc1-plain">소통과 안전에 필요한 것은 돈으로 막지 않아요. 연습 도중에 결제를 묻지 않아요.</p>
          <ul class="dc1-ticks">${ALWAYS_FREE.map((t) => `<li>${icon('check', { size: 'sm' })}<span>${t}</span></li>`).join('')}</ul>
        </section>
      </div>
    </div>
  </div>`;
}

export function mount(root) {
  root.querySelector('input[name="news"]').addEventListener('change', (e) => {
    haptic('select');
    set('newsOpt', e.target.checked);
    toast(e.target.checked ? '출시 소식 받기를 이 기기에 저장했어요' : '소식 받기를 껐어요', { icon: e.target.checked ? 'check-circle' : 'info' });
  });
  let gone = false;
  api('/billing/catalog').then((r) => {
    const el = root.querySelector('#s5-tiers');
    if (gone || !el || !r.ok) return;
    el.innerHTML = tiersHtml(tiersFrom(r.data));
  });
  staggerIn(root);
  return () => { gone = true; };
}
