// H1 · 프로필 (피그마 '설정' 페이지 확정 화면)
// 이름표를 누르면 내 계정. 진동 · 연습 알림은 여기서 바로, 나머지는 다섯 줄로 들어간다.
import { nIcon, nMePhoto, nSwitch, setShellUser, esc, loginProvider } from '../nd.js';
import { prefs, getNotifyTime, setNotifyTime, NOTIFY_TIMES } from './dc1-extra.js';
import { haptic } from '../motion.js';
import { applyLearning } from '../learn-store.js';
import authClient from '../auth-client.js';
import { nsHead, nsRow, sizeName, bindPrefs, askChoice, userName } from './nd-settings.js';
import { usage } from '../usage-log.js';
import { USAGE_OPTIONS, usageLabel, applyUsageLevel } from '../usage-consent.js';

export const nd = true;

let lastTime = NOTIFY_TIMES[1];

const rows = () => [
  { icon: 'listen', label: '내 듣기 정보', href: '#/settings/profile' },
  { icon: 'view', label: '보기·접근성', note: sizeName(), href: '#/settings/accessibility' },
  { icon: 'homework', label: '숙제', href: '#/settings/homework' },
  { icon: 'plan', label: '요금제', href: '#/settings/plans' },
  { icon: 'help', label: '도움말과 문의', href: '#/settings/help' },
  { icon: 'report', label: '사용 기록 보내기', note: usageLabel(usage.level()), id: 'h1-usage' }, // 버튼: 누르면 고르는 창
];

function tiles() {
  const vib = !!prefs().vib; const time = getNotifyTime();
  if (time) lastTime = time;
  return `<div class="ns-tile"><p class="ns-tile__name">${nIcon('vibrate')}<span>진동</span></p><span class="ns-tile__value">${vib ? '켜짐' : '꺼짐'}</span>${nSwitch({ on: vib, label: '진동', attrs: { 'data-ns-pref': 'vib' } })}</div>
    <div class="ns-tile"><p class="ns-tile__name">${nIcon('bell')}<span>연습 알림</span></p>${time ? `<button type="button" class="ns-tile__value" id="h1-time" aria-label="연습 알림 시간 바꾸기, 지금 ${esc(time)}"><span>${esc(time)}</span>${nIcon('more')}</button>` : '<span class="ns-tile__value">꺼짐</span>'}${nSwitch({ on: !!time, label: '연습 알림', id: 'h1-bell' })}</div>`;
}

export function render() {
  applyLearning();
  return `<div class="n-page ns-page ns-home">
    <h1 class="sr-only">프로필과 설정</h1>
    ${nsHead({ back: '#/today' })}
    <a class="ns-me" href="#/settings/account">${nMePhoto('ns-me__photo', loginProvider(authClient.getCachedSession()))}<span class="ns-me__text"><strong class="ns-me__name n-t-title" id="h1-name">${esc(userName())}</strong><span class="n-t-sub n-c-sub">내 계정 보기</span></span>${nIcon('more', { cls: 'ns-me__more' })}</a>
    <div class="ns-two">
      <section class="ns-col" aria-label="바로 바꾸기"><div class="ns-tiles" id="h1-tiles">${tiles()}</div></section>
      <nav class="ns-rows" aria-label="설정">${rows().map(nsRow).join('')}</nav>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  if (ctx?.query?.get('tab') === 'account') { ctx.go('#/settings/account'); return undefined; }
  const box = root.querySelector('#h1-tiles');
  const paint = (focusId) => {
    box.innerHTML = tiles();
    if (focusId) box.querySelector(focusId)?.focus({ preventScroll: true });
  };
  const offPrefs = bindPrefs(root, (k) => { if (k === 'vib') paint('[data-ns-pref="vib"]'); });
  const onSwitch = (e) => {
    if (e.target.id !== 'h1-bell') return;
    setNotifyTime(e.detail.on ? lastTime : ''); haptic('select'); paint('#h1-bell');
  };
  const onClick = (e) => {
    if (e.target.closest('#h1-usage')) {
      askChoice({ title: '사용 기록 보내기', options: USAGE_OPTIONS, value: usage.level() === 'pending' ? 'off' : usage.level(), onSave: async (v) => { await applyUsageLevel(v); haptic('ok'); const note = root.querySelector('#h1-usage .ns-row__note'); if (note) note.textContent = usageLabel(usage.level()); } });
      return;
    }
    if (!e.target.closest('#h1-time')) return;
    askChoice({ title: '연습 알림 시간', options: NOTIFY_TIMES, value: getNotifyTime(), onSave: (v) => { setNotifyTime(v); haptic('ok'); paint('#h1-time'); } });
  };
  root.addEventListener('n-switch', onSwitch); root.addEventListener('click', onClick);

  const name = root.querySelector('#h1-name');
  const paintName = (snap) => { const n = userName(snap); name.textContent = n; setShellUser({ name: n, provider: loginProvider(snap) }); };
  const offAuth = authClient.subscribe(paintName);
  authClient.getSession();
  return () => { offPrefs(); offAuth(); root.removeEventListener('n-switch', onSwitch); root.removeEventListener('click', onClick); };
}
