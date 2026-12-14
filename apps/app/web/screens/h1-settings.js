// H1 · 프로필 (피그마 '설정' 페이지 확정 화면)
// 이름표를 누르면 내 계정. 진동 · 연습 알림은 여기서 바로, 나머지는 다섯 줄로 들어간다.
import { nIcon, nMePhoto, nSwitch, nButton, setShellUser, esc, loginProvider } from '../nd.js';
import { prefs, get, set } from './dc1-extra.js';
import { status as notifyStatus, enable as notifyEnable, disable as notifyDisable, openOsSettings, devSoon } from '../notify.js';
import { haptic } from '../motion.js';
import { applyLearning } from '../learn-store.js';
import authClient from '../auth-client.js';
import { nsHead, nsRow, nsSwitchRow, sizeName, bindPrefs, askChoice, userName } from './nd-settings.js';
import { versionLine, mountVersion } from './s7-version.js';
import { listTickets } from '../support-client.js';
import { hasNewAnswer } from '../feedback-store.js';
import { isExhibit } from '../exhibit.js';
import { devNow } from '../review.js';
import { usage } from '../usage-log.js';
import { USAGE_OPTIONS, usageLabel, applyUsageLevel } from '../usage-consent.js';

export const nd = true;

/** 연습 알림 상태(권한 포함). 화면을 열면 status() 로 채운다 */
let bell = { on: false, perm: 'prompt', kind: 'web' };
let bellDenied = false; // 방금 켜 보려다 거절됐을 때
const DEV = () => { try { return new URLSearchParams(location.search).get('dev') === '1' || localStorage.getItem('liplab.dev') === '1'; } catch { return false; } };

/** 답이 왔는데 아직 열어 보지 않은 문의가 있는지(화면을 연 뒤 한 번 확인). 있으면 문의하기 줄에 점 */
let newAnswer = false;
const rows = () => [
  { icon: 'listen', label: '내 듣기 정보', href: '#/settings/profile' },
  { icon: 'view', label: '보기·접근성', note: sizeName(), href: '#/settings/accessibility' },
  { icon: 'homework', label: '숙제', href: '#/settings/homework' },
  { icon: 'plan', label: '요금제', href: '#/settings/plans' },
  { icon: 'help', label: '문의하기', href: '#/help/contact?from=/settings', dot: newAnswer },
  { icon: 'report', label: '사용 기록 보내기', note: usageLabel(usage.level()), id: 'h1-usage' }, // 버튼: 누르면 고르는 창
];
const rowHtml = (r) => nsRow(r).replace('</span>', `</span>${r.dot ? '<span class="fb-dot" aria-hidden="true"></span><span class="sr-only">새 답이 있어요</span>' : ''}`)
  + (r.label === '요금제' ? nsSwitchRow({ label: '출시 소식 한 번 받기', on: !!get('launchNews', false), id: 'h1-news' }) : ''); // 요금제 소개는 바로 열리고, 소식 받기는 이 줄 바로 아래

/** 스위치 아래 한 줄 안내(굵은 이름 + 작은 설명 줄이 아니라 따로 놓은 한 줄) */
function bellNote() {
  if (bell.perm === 'denied' || bellDenied) {
    return `<p class="ns-bellnote n-t-body" role="status">알림이 꺼져 있어요. 설정에서 켤 수 있어요.</p>${bell.kind === 'native' ? nButton({ label: '설정 열기', id: 'h1-os', cls: 'ns-bellnote__btn' }) : ''}`;
  }
  if (bell.kind === 'none') return '<p class="ns-bellnote n-t-body" role="status">이 브라우저는 알림을 지원하지 않아요. 앱에서 받을 수 있어요.</p>';
  if (bell.kind === 'web') return '<p class="ns-bellnote n-t-body" role="status">앱에서 잘 와요. 웹은 이 화면을 열어 둔 동안만 알려 드려요.</p>';
  return '';
}
function tiles() {
  const vib = !!prefs().vib;
  const noBell = bell.kind === 'none';
  return `<div class="ns-tile"><p class="ns-tile__name">${nIcon('vibrate')}<span>진동</span></p><span class="ns-tile__value">${vib ? '켜짐' : '꺼짐'}</span>${nSwitch({ on: vib, label: '진동', attrs: { 'data-ns-pref': 'vib' } })}</div>
    <div class="ns-tile"><p class="ns-tile__name">${nIcon('bell')}<span>연습 알림 받기</span></p><span class="ns-tile__value">${bell.on ? '켜짐' : '꺼짐'}</span>${noBell ? '' : nSwitch({ on: bell.on, label: '연습 알림 받기', id: 'h1-bell' })}</div>`;
}

export function render() {
  applyLearning();
  return `<div class="n-page ns-page ns-home">
    <h1 class="sr-only">프로필과 설정</h1>
    ${nsHead({ back: '#/today' })}
    <a class="ns-me" href="#/settings/account">${nMePhoto('ns-me__photo', loginProvider(authClient.getCachedSession()))}<span class="ns-me__text"><strong class="ns-me__name n-t-title" id="h1-name">${esc(userName())}</strong><span class="n-t-sub n-c-sub">내 계정 보기</span></span>${nIcon('more', { cls: 'ns-me__more' })}</a>
    ${isExhibit() ? '' : `<button type="button" class="ns-feedback" id="h1-feedback">${nIcon('inquiry')}<span>의견 보내기</span></button>`}
    <div class="ns-two">
      <section class="ns-col" aria-label="바로 바꾸기"><div class="ns-tiles" id="h1-tiles">${tiles()}</div><div id="h1-bellnote" class="ns-bellbox">${bellNote()}</div>${DEV() ? nButton({ label: '1분 뒤 알림 시험(개발용)', id: 'h1-dev', cls: 'ns-bellnote__btn' }) : ''}</section>
      <nav class="ns-rows" id="h1-rows" aria-label="설정">${rows().map(rowHtml).join('')}</nav>
    </div>
    ${DEV() ? nButton({ label: '리뷰 요청 바로 띄우기(개발용)', id: 'h1-rv', cls: 'ns-bellnote__btn' }) : ''}
    ${versionLine()}
  </div>`;
}

export function mount(root, ctx) {
  if (ctx?.query?.get('tab') === 'account') { ctx.go('#/settings/account'); return undefined; }
  const box = root.querySelector('#h1-tiles'); const noteBox = root.querySelector('#h1-bellnote');
  let alive = true;
  const paint = (focusId) => {
    box.innerHTML = tiles(); noteBox.innerHTML = bellNote();
    if (focusId) root.querySelector(focusId)?.focus({ preventScroll: true });
  };
  const refresh = async () => { const st = await notifyStatus(); if (!alive) return; bell = st; if (st.on) bellDenied = false; paint(); };
  refresh();
  const offVersion = mountVersion(root);
  // 새 답 점: 로그인한 사람만, 한 번만 물어본다(실패해도 조용히 점 없음)
  if (authClient.getCachedSession().authenticated && !isExhibit()) {
    listTickets().then((list) => { if (!alive) return; const was = newAnswer; newAnswer = hasNewAnswer(list || []); if (newAnswer !== was) root.querySelector('#h1-rows').innerHTML = rows().map(rowHtml).join(''); }).catch(() => {});
  }
  const offPrefs = bindPrefs(root, (k) => { if (k === 'vib') paint('[data-ns-pref="vib"]'); });
  const onSwitch = async (e) => {
    if (e.target.id === 'h1-news') { set('launchNews', e.detail.on); haptic('select'); return; }
    if (e.target.id !== 'h1-bell') return;
    haptic('select');
    if (e.detail.on) {
      const r = await notifyEnable();
      if (!r.ok) { bellDenied = r.reason === 'denied'; if (r.reason === 'unsupported') bell = { ...bell, kind: 'none' }; }
    } else { await notifyDisable(); bellDenied = false; }
    await refresh(); paint('#h1-bell');
  };
  const onClick = async (e) => {
    if (e.target.closest('#h1-usage')) {
      askChoice({ title: '사용 기록 보내기', options: USAGE_OPTIONS, value: usage.level() === 'pending' ? 'off' : usage.level(), onSave: async (v) => { await applyUsageLevel(v); haptic('ok'); const note = root.querySelector('#h1-usage .ns-row__note'); if (note) note.textContent = usageLabel(usage.level()); } });
      return;
    }
    if (e.target.closest('#h1-os')) { await openOsSettings(); return; }
    if (e.target.closest('#h1-feedback')) { haptic('select'); import('../feedback-ui.js').then((m) => m.openFeedbackSheet({ entry: 'menu' })); return; }
    if (e.target.closest('#h1-rv')) {
      const r = await devNow();
      if (r.card) { import('../feedback-ui.js').then((m) => m.openFeedbackSheet({ entry: 'menu' })); return; }
      const b = root.querySelector('#h1-rv span'); if (b) b.textContent = r.ok ? '리뷰 창을 요청했어요(뜰지는 구글이 정해요)' : '이 기기에서는 쓸 수 없어요';
      return;
    }
    if (e.target.closest('#h1-dev')) {
      const r = await devSoon(1);
      const b = root.querySelector('#h1-dev');
      if (b) b.querySelector('span').textContent = r.ok ? `1분 뒤 도착: ${r.title}` : '먼저 알림을 켜 주세요';
    }
  };
  root.addEventListener('n-switch', onSwitch); root.addEventListener('click', onClick);
  const onVisible = () => { if (document.visibilityState === 'visible') refresh(); }; // 설정 앱에서 돌아오면 권한을 다시 본다
  document.addEventListener('visibilitychange', onVisible);

  const name = root.querySelector('#h1-name');
  const paintName = (snap) => { const n = userName(snap); name.textContent = n; setShellUser({ name: n, provider: loginProvider(snap) }); };
  const offAuth = authClient.subscribe(paintName);
  authClient.getSession();
  return () => { alive = false; offVersion?.(); offPrefs(); offAuth(); document.removeEventListener('visibilitychange', onVisible); root.removeEventListener('n-switch', onSwitch); root.removeEventListener('click', onClick); };
}
