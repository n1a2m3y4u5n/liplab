// S5 · 요금제 (피그마 '설정' 확정 화면)
// 처음에는 내 요금, ?view=intro 는 요금제 소개(한 달·1년). 돈을 내는 분 모습은 ?plan=solo 로만 본다(결제 서버가 아직 없다).
import { nIcon, esc } from '../nd.js';
import { toast } from '../components.js';
import { haptic } from '../motion.js';
import { get, set } from './dc1-extra.js';
import { nsHead, nsRow2, nsSwitchRow, nsToggle, nsAsk } from './nd-settings.js';
import { api } from '../api-client.js';

export const nd = true;

const PLANS = [
  { name: '기본', month: '0원', year: '0원', free: true },
  { name: '혼자 쓰기', month: '7,900원', year: '59,000원', best: true },
  { name: '가족', month: '12,900원', year: '99,000원' },
];
// [글 또는 요금제마다 다른 글, 요금제마다 있는지]
const FEATURES = [
  ['소리 체크와 대화 카드', [1, 1, 1]],
  [['연습과 복습 하루 한 번씩', '연습과 복습 마음껏', '연습과 복습 마음껏'], [1, 1, 1]],
  [['말하기 참고 점수 하루 5번', '말하기 참고 점수 하루 300번', '말하기 참고 점수 하루 300번'], [1, 1, 1]],
  ['연습할 소리 직접 고르기', [0, 1, 1]],
  ['모든 목소리와 소음', [0, 1, 1]],
  ['입 모양 수업 전체', [0, 1, 1]],
  ['상황별 듣기 연습', [0, 1, 1]],
  ['자세한 기록', [0, 1, 1]],
  ['4명까지 함께 쓰기', [0, 0, 1]],
  ['보호자가 기록 자세히 보기', [0, 0, 1]],
];
const won = (n) => `${n.toLocaleString('ko-KR')}원`;
/** 서버 가격표(/billing/catalog)가 있으면 그 값으로 가격을 맞춘다. 없으면 위의 기본 표를 그대로 쓴다. */
function applyCatalog(cat) {
  if (!cat?.skus) return false;
  const by = (planId, period) => cat.skus.find((x) => x.plan === planId && x.period === period && x.renews)?.priceKrw;
  const map = { '혼자 쓰기': 'plus', 가족: 'family' };
  let changed = false;
  PLANS.forEach((p) => {
    const id = map[p.name]; if (!id) return;
    const m = by(id, 'month'); const y = by(id, 'year');
    if (m && won(m) !== p.month) { p.month = won(m); changed = true; }
    if (y && won(y) !== p.year) { p.year = won(y); changed = true; }
  });
  return changed;
}
const PAY = { name: '혼자 쓰기', price: '7,900원', next: '1월 11일', card: '1234' };

const plan = (p, i, per) => `<section class="ns-plan${p.best ? ' is-best' : ''}" aria-label="${esc(p.name)}">${p.best ? '<p class="ns-plan__band n-t-sub-b">추천</p>' : ''}<div class="ns-plan__in">
    <div class="ns-plan__head"><h2 class="ns-plan__name n-t-body-b">${esc(p.name)}</h2><p class="ns-plan__price"><strong class="n-t-title n-num">${p[per]}</strong>${p.free ? '' : `<span class="n-t-sub n-c-sub">${per === 'year' ? '1년' : '한 달'}</span>`}</p></div>
    <ul class="ns-plan__list">${FEATURES.map(([t, has]) => `<li${has[i] ? '' : ' class="is-no"'}>${nIcon(has[i] ? 'yes' : 'no')}<span>${has[i] ? '' : '<span class="sr-only">없음: </span>'}${esc(Array.isArray(t) ? t[i] : t)}</span></li>`).join('')}</ul>
  </div></section>`;
const plans = (per) => PLANS.map((p, i) => plan(p, i, per)).join('');

function intro() {
  return `${nsHead({ title: '요금제 소개', back: '#/settings/plans', plainBack: true })}
    <div class="ns-intro__top"><div class="ns-intro__text"><h2 class="n-t-card">지금은 모두 무료예요</h2><p class="ns-intro__note">아래는 출시 뒤 요금이에요. 세금 포함이고, <br class="ns-only-small"/>60일 전에 먼저 알려 드려요.</p></div>${nsToggle({ options: [{ value: 'month', label: '한 달' }, { value: 'year', label: '1년' }], value: 'month', label: '내는 기간', id: 's5-per' })}</div>
    <div class="ns-plans" id="s5-plans">${plans('month')}</div>`;
}

function mine(paying) {
  const card = paying
    ? `<h2 class="n-t-body-b">${PAY.name}</h2><p class="ns-plan__price"><strong class="n-t-title n-num">${PAY.price}</strong><span class="n-t-sub n-c-sub">한 달</span></p><p class="n-t-body">다음 결제는 ${PAY.next}이에요.</p>`
    : '<h2 class="n-t-body-b">무료 기간</h2><p class="ns-plan__price"><strong class="n-t-title n-num">0원</strong></p><p class="n-t-body">모든 기능을 쓸 수 있어요. <br class="ns-only-phone"/>동의 없이 결제되지 않아요.</p>';
  const rows = paying
    ? `${nsRow2({ label: '다른 요금', value: '요금제 소개 보기', href: '#/settings/plans?view=intro' })}${nsRow2({ label: '결제 방법', value: `카드 끝 번호 ${PAY.card}`, id: 's5-card' })}`
    : `${nsRow2({ label: '출시 뒤 요금', value: '요금제 소개 보기', href: '#/settings/plans?view=intro' })}${nsSwitchRow({ label: '출시 소식 한 번 받기', on: !!get('launchNews', false), id: 's5-news' })}`;
  return `${nsHead({ title: '요금제 설정' })}
    <div class="ns-two"><section class="ns-card ns-plan__now" style="align-self:start" aria-label="내 요금">${card}</section>
    <div class="ns-group"><div class="ns-rows">${rows}</div>${paying ? '<button type="button" class="ns-small" id="s5-stop">해지하기</button>' : ''}</div></div>`;
}

export function render(ctx) {
  const q = ctx?.query;
  return `<div class="n-page ns-page${q?.get('view') === 'intro' ? ' ns-intro' : ''}">${q?.get('view') === 'intro' ? intro() : mine(q?.get('plan') === 'solo')}</div>`;
}

export function mount(root) {
  let gone = false;
  api('/billing/catalog').then((r) => {
    if (gone || !r.ok || !applyCatalog(r.data)) return;
    const box = root.querySelector('#s5-plans');
    const per = root.querySelector('#s5-per [aria-checked="true"], #s5-per [aria-pressed="true"]')?.dataset.value || 'month';
    if (box) box.innerHTML = plans(per === 'year' ? 'year' : 'month');
  });
  root.querySelector('#s5-per')?.addEventListener('n-pick', (e) => { root.querySelector('#s5-plans').innerHTML = plans(e.detail.value); haptic('select'); });
  root.querySelector('#s5-news')?.addEventListener('n-switch', (e) => { set('launchNews', e.detail.on); haptic('select'); });
  root.querySelector('#s5-card')?.addEventListener('click', () => toast('미리보기라 결제 방법은 바꿀 수 없어요', { icon: 'info' }));
  root.querySelector('#s5-stop')?.addEventListener('click', () => nsAsk({
    title: `${PAY.name}를 해지할까요?`, text: `${PAY.next}까지 쓰고, 기록은 남아요.`,
    actions: [{ label: '그대로 쓰기' }, { label: '해지하기', onClick: () => toast('미리보기라 실제로 해지되지는 않아요', { icon: 'info' }) }],
  }));
  return () => { gone = true; };
}
