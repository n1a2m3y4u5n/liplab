// S1 · 내 듣기 정보 (피그마 '설정' 확정 화면): 내 답 여섯 줄 · 건강정보 동의 · 연습 시작점
import { nButton, esc } from '../nd.js';
import { toast } from '../components.js';
import { LEVEL_QUESTIONS } from '../data.js';
import { haptic } from '../motion.js';
import { get, set } from './dc1-extra.js';
import { applyLearning } from '../learn-store.js';
import { nsHead, nsRow2, nsSwitchRow, nsAsk, askChoice } from './nd-settings.js';
import { startPoint, hasStartPoint, START_POINTS } from './nd-first.js';
import { serverAllowed, setServerConsent, pullHearing, pushHearing, pushSoon, clearServerHearing } from '../hearing-sync.js';
import { healthConsentBody } from '../legal-links.js';

export const nd = true;

const TITLES = ['쓰는 기기', '평소 듣기', '이야기하는 방법', '힘든 순간', '하루 연습'];
const DEFAULTS = ['', '', '', '', '']; // 고르기 전에는 비워 둔다(내가 고르지 않은 답을 내 답처럼 보이지 않게)
const SHOWN = { '입모양을 같이 봐야 이해됨': '입 모양을 같이 봐요' };
const shown = (v) => SHOWN[v] ?? String(v).replace('입모양', '입 모양');

const consent = () => get('hcConsent', undefined);
/** 쓰는 기기는 건강정보라 동의를 끄면 비어 있다 */
const answer = (i) => (i === 0 && consent() === false ? '' : get(`lv${i}`, DEFAULTS[i]) || '');

function rows() {
  const a = get('audiogram', null);
  return `${TITLES.map((t, i) => nsRow2({ label: t, value: answer(i) ? shown(answer(i)) : '고르기', attrs: { 'data-edit': i } })).join('')}${nsRow2({ label: '청력 검사표', value: a ? '숫자 바꾸기' : '숫자 넣기', href: '#/onboarding/audiogram' })}${nsSwitchRow({ label: '건강정보 저장에 동의해요', on: consent() === true, id: 's1-consent' })}`;
}

export function render() {
  applyLearning();
  const STEPS = START_POINTS; const NOW = startPoint(); // 소리 체크가 찾은 시작점 (처음 만나는 화면과 같은 값)
  return `<div class="n-page ns-page is-near">
    ${nsHead({ title: '내 듣기 정보' })}
    <div class="ns-two">
      <section class="ns-rows" id="s1-rows" aria-label="내 답">${rows()}</section>
      <section class="ns-card ns-start" aria-label="연습 시작점">
        <h2 class="ns-start__title n-t-card">연습 시작점</h2>
        <p class="ns-start__now"><span class="n-t-sub n-c-sub">${hasStartPoint() ? '연습 시작점' : '기본 시작점 · 소리 체크 전'}</span><strong class="n-t-card">${STEPS[NOW]}</strong></p>
        <div class="ns-start__bars" role="img" aria-label="다섯 단계 중 ${NOW + 1}번째">${STEPS.map((_, i) => `<i${i === NOW ? ' class="is-on"' : ''}></i>`).join('')}</div>
        <ol class="ns-start__steps">${STEPS.map((s, i) => `<li${i === NOW ? ' class="is-now" aria-current="step"' : ''}><i aria-hidden="true"></i>${esc(s)}</li>`).join('')}</ol>
        <div class="ns-start__foot">${nButton({ label: hasStartPoint() ? '소리 체크 다시 하기' : '소리 체크 하기', kind: 'main', block: true, href: '#/onboarding/sound-check' })}<p class="n-t-sub n-c-sub">4주마다 한 번 해요. 청력검사가 아니에요.</p></div>
      </section>
    </div>
  </div>`;
}

export function mount(root) {
  const box = root.querySelector('#s1-rows');
  const paint = (focus) => { box.innerHTML = rows(); if (focus) box.querySelector(focus)?.focus({ preventScroll: true }); };
  // 동의가 서버에 있으면 서버 값이 기준(전시 모드는 서버로 보내지 않음)
  let alive = true;
  pullHearing().then((r) => { if (alive && r.used) paint(); });
  const grant = () => { set('hcConsent', true); if (serverAllowed()) setServerConsent(true).then(() => pushHearing()); };
  const edit = (i) => askChoice({
    title: LEVEL_QUESTIONS[i].q,
    options: LEVEL_QUESTIONS[i].options.map((o) => ({ value: o, label: shown(o) })),
    value: answer(i),
    onSave: (v) => { if (!v) return; set(`lv${i}`, v); if (i === 0) pushSoon(); haptic('ok'); toast('저장했어요', { icon: 'check-circle' }); paint(`[data-edit="${i}"]`); },
  });
  const onClick = (e) => {
    const b = e.target.closest('[data-edit]'); if (!b) return;
    const i = Number(b.dataset.edit);
    if (i !== 0 || consent() === true) { edit(i); return; }
    // 쓰는 기기는 동의해야 저장한다
    nsAsk({
      title: '건강정보 저장에 동의할까요?', body: healthConsentBody(),
      actions: [{ label: '취소' }, { label: '동의하기', onClick: () => { grant(); paint('[data-edit="0"]'); edit(0); } }],
    });
  };
  const onSwitch = (e) => {
    if (e.target.id !== 's1-consent') return;
    if (e.detail.on) {
      // 켜기 전에 무엇을·왜·얼마나 두는지와 거부해도 된다는 것을 보여 주고 동의를 받는다(개인정보 보호법 제23조 별도 동의)
      e.target.setAttribute('aria-checked', 'false');
      nsAsk({
        title: '건강정보 저장에 동의할까요?', body: healthConsentBody(),
        actions: [{ label: '취소' }, { label: '동의하기', onClick: () => { grant(); haptic('select'); if (serverAllowed()) toast('청력 정보를 서버에 암호화해 저장해요', { icon: 'check-circle' }); paint('#s1-consent'); } }],
      });
      return;
    }
    e.target.setAttribute('aria-checked', 'true'); // 확인하기 전에는 그대로 켜 둔다
    nsAsk({
      title: '건강정보 동의를 끌까요?', text: '쓰는 기기와 청력 검사표를 지워요.\n연습은 그대로 할 수 있어요.',
      actions: [{ label: '그대로 두기' }, {
        label: '끄고 지우기',
        onClick: () => {
          if (serverAllowed()) clearServerHearing();
          set('hcConsent', false); set('audiogram', null); set('check', null); set('lv0', '');
          haptic('select'); toast('건강정보를 지웠어요', { icon: 'check-circle' }); paint('#s1-consent');
        },
      }],
    });
  };
  root.addEventListener('click', onClick); root.addEventListener('n-switch', onSwitch);
  return () => { alive = false; root.removeEventListener('click', onClick); root.removeEventListener('n-switch', onSwitch); };
}
