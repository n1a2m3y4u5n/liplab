// H1 · 설정 — 카드 속 heroStage 중첩 제거(풀블리드 상단 면), '내 정도 자세히'(정밀 체크·오디오그램) 보존, 중복 링크 정리
import {
  appHeader, speedButtons, getSavedSpeed, setSavedSpeed,
  segmented, visIllust, icon, toast, enhance, esc,
} from '../components.js';
import { USER } from '../data.js';
import { haptic, staggerIn } from '../motion.js';
import {
  useCss, prefs, setPref, applyPrefs, get, PREF_LABEL, NOTIFY_TIMES, getNotifyTime, setNotifyTime,
} from './dc1-extra.js';
import authClient from '../auth-client.js';
import { isExhibit } from '../exhibit.js';
import { applyLearning } from '../learn-store.js';

const SPEED_LABELS = { '0.5': '0.5배', '0.75': '0.75배', '1': '보통', '1.25': '1.25배' };

function getGroups() {
  const p = prefs();
  const deviceVal = get('lv0', USER.device);
  const speedVal = getSavedSpeed(p.slow ? '0.75' : '1');
  const notifyTime = getNotifyTime();
  const viewVal = p.big ? `${p.size || '125'}%` : (p.bigbtn ? '큰 버튼' : '보통');

  const snap = authClient.getCachedSession();
  const acctVal = snap.authenticated ? authClient.formatAccountLabel(snap.user) : '로그인 안 함';
  const acctNav = snap.authenticated ? '로그인됨' : '로그인 안 함';
  const exh = isExhibit();
  const acctHeroTitle = exh ? '체험 계정으로 둘러보는 중' : (snap.authenticated ? `${acctVal} · 백업 켜짐` : '기기 안 저장');
  const acctHeroMeta = exh ? '전시용 체험 계정' : (snap.authenticated ? '연결 수단 · 기기 관리' : '내보내기 · 삭제 가능');

  return [
    { id: 'profile', title: '내 정도 자세히', icon: 'ear', value: deviceVal, illust: 'intro-personal', heroTitle: `${USER.name}님 · ${deviceVal}`, heroMeta: '정밀 소리 체크 · 청력 검사표' },
    { id: 'display', title: '보기', icon: 'text-aa', value: viewVal, illust: 'intro-feat-cards', heroTitle: '보기와 화면', heroMeta: `글자 ${p.size || '100'}% · ${p.bigbtn ? '큰 버튼' : '기본 버튼'}` },
    { id: 'sound', title: '소리와 속도', icon: 'speaker', value: SPEED_LABELS[speedVal] || '보통', illust: 'intro-feat-listen', heroTitle: `기본 속도 ${SPEED_LABELS[speedVal] || '보통'}`, heroMeta: p.autoplay !== false ? '자동 재생 켜짐' : '자동 재생 꺼짐' },
    { id: 'notify', title: '알림', icon: 'bell', value: notifyTime ? `매일 ${notifyTime}` : '꺼짐', illust: 'app-welcome', heroTitle: notifyTime ? `매일 ${notifyTime}` : '알림 꺼짐', heroMeta: '매일 연습 알림' },
    { id: 'plans', title: '요금제', icon: 'heart', value: '지금은 무료', illust: 'app-plan', heroTitle: '지금은 모두 무료', heroMeta: '자동 결제 없음' },
    { id: 'account', title: '계정과 데이터', icon: 'lock', value: acctNav, illust: 'app-empty-history', heroTitle: acctHeroTitle, heroMeta: acctHeroMeta },
    { id: 'help', title: '도움말', icon: 'question', value: '약관·문의', illust: 'intro-hero', heroTitle: '도움말과 약관', heroMeta: 'FAQ · 의견 · 약관' },
  ];
}

function toggleLine({ label, icon: ic, checked, name }) {
  return `<label class="h1-row">
    <span class="h1-row__left">${icon(ic, { size: 'sm' })}<span class="h1-row__title">${esc(label)}</span></span>
    <span class="switch"><input type="checkbox" role="switch" name="${esc(name)}"${checked ? ' checked' : ''}><span class="switch__track"></span><span class="switch__thumb"></span></span>
  </label>`;
}

function linkLine({ label, icon: ic, value = '', href }) {
  return `<a class="h1-row is-link" href="${esc(href)}" data-ripple>
    <span class="h1-row__left">${icon(ic, { size: 'sm' })}<span class="h1-row__title">${esc(label)}</span></span>
    <span class="h1-row__right">${value ? `<span class="h1-row__val num">${esc(value)}</span>` : ''}${icon('caret-right', { size: 'sm' })}</span>
  </a>`;
}

function renderGroupRows(id) {
  const p = prefs();
  const deviceVal = get('lv0', USER.device);
  const speedVal = getSavedSpeed(p.slow ? '0.75' : '1');
  const notifyTime = getNotifyTime();

  if (id === 'profile') {
    return `
      ${linkLine({ label: '내 정도 프로필', icon: 'ear', value: deviceVal, href: '#/settings/profile' })}
      ${linkLine({ label: '정밀 소리 체크 (4단계)', icon: 'waveform', value: '열기', href: '#/onboarding/sound-check?full=1' })}
      ${linkLine({ label: '청력 검사표 숫자 입력', icon: 'notebook', value: '선택', href: '#/onboarding/audiogram' })}
      ${linkLine({ label: '선생님·보호자 숙제', icon: 'school', value: '연결 관리', href: '#/settings/homework' })}
    `;
  }
  if (id === 'display') {
    return `
      ${toggleLine({ label: PREF_LABEL.big, icon: 'text-aa', checked: !!p.big, name: 'big' })}
      ${toggleLine({ label: PREF_LABEL.bigbtn, icon: 'hand', checked: !!p.bigbtn, name: 'bigbtn' })}
      ${toggleLine({ label: PREF_LABEL.calm, icon: 'sliders', checked: !!p.calm, name: 'calm' })}
      ${linkLine({ label: '글자 크기 · 보기 세부 설정', icon: 'gear', value: `${p.size || '100'}%`, href: '#/settings/accessibility' })}
    `;
  }
  if (id === 'sound') {
    return `
      <div class="h1-row is-control">
        <span class="h1-row__left">${icon('timer', { size: 'sm' })}<span class="h1-row__title">기본 속도</span></span>
        <div class="h1-row__speed">${speedButtons({ value: speedVal, id: `h1-speed-${id}`, label: '기본 재생 속도', compact: true })}</div>
      </div>
      ${toggleLine({ label: PREF_LABEL.autoplay, icon: 'play', checked: p.autoplay !== false, name: 'autoplay' })}
      ${toggleLine({ label: PREF_LABEL.silent, icon: 'speaker-off', checked: !!p.silent, name: 'silent' })}
      ${toggleLine({ label: PREF_LABEL.vib, icon: 'waveform', checked: !!p.vib, name: 'vib' })}
    `;
  }
  if (id === 'notify') {
    return `
      ${toggleLine({ label: '매일 연습 알림', icon: 'bell', checked: !!notifyTime, name: 'notify' })}
      <div class="h1-row is-control" id="h1-notify-time-row"${notifyTime ? '' : ' hidden'}>
        <span class="h1-row__left">${icon('clock', { size: 'sm' })}<span class="h1-row__title">알림 시간</span></span>
        <div class="h1-row__seg">${segmented({
          label: '알림 받을 시간',
          value: notifyTime || '오후 2시',
          id: 'h1-notify-time',
          options: NOTIFY_TIMES.map((t) => ({ value: t, label: t })),
        })}</div>
      </div>
    `;
  }
  if (id === 'plans') {
    return linkLine({ label: '요금제 자세히 보기', icon: 'heart', value: '지금은 무료', href: '#/settings/plans' });
  }
  if (id === 'account') {
    const snap = authClient.getCachedSession();
    const val = snap.authenticated ? authClient.formatAccountLabel(snap.user) : '로그인 안 함';
    return linkLine({ label: '계정·내 데이터 관리', icon: 'lock', value: val, href: '#/settings/account' });
  }
  const hiddenCount = window.liplabHowto?.getHidden?.().length ?? 0;
  return `
    ${linkLine({ label: '도움말 · 피드백 · 약관', icon: 'question', value: '열기', href: '#/settings/help' })}
    ${linkLine({ label: '첫 시작 화면 다시 보기', icon: 'play', value: '3화면', href: '#/onboarding/welcome' })}
    <button type="button" class="h1-row is-link" data-howto-reset data-ripple>
      <span class="h1-row__left">${icon('replay', { size: 'sm' })}<span class="h1-row__title">사용법 다시 보기</span></span>
      <span class="h1-row__right"><span class="h1-row__val num">${hiddenCount ? `${hiddenCount}개 숨김` : '초기화'}</span>${icon('caret-right', { size: 'sm' })}</span>
    </button>
  `;
}

function renderDesktopDetail(group) {
  const p = prefs();
  const speedVal = getSavedSpeed(p.slow ? '0.75' : '1');
  const previewText = group.id === 'display'
    ? `지금 글자 크기(${p.size || '100'}%)로 “천천히 말씀해 주세요.”가 이렇게 보여요`
    : group.id === 'sound'
      ? `문제 시작 때 ${SPEED_LABELS[speedVal] || '보통'} 속도로 ${p.autoplay !== false ? '자동 재생돼요' : '누를 때 재생돼요'}`
      : `설정은 바꿀 때마다 이 기기에 즉시 반영돼요`;
  return `
    <div class="h1-detail-card">
      <div>
        <div class="h1-detail-head">
          <div>
            <span class="v4-kicker">${esc(group.heroMeta)}</span>
            <h2 class="v4-h1" style="margin-top:8px">${esc(group.heroTitle)}</h2>
          </div>
          <div class="v4-t1-hero__art">${visIllust(group.illust, { decorative: true })}</div>
        </div>
        <div class="h1-rows">${renderGroupRows(group.id)}</div>
      </div>
      <div class="h1-preview-box" role="status">
        <div>
          <span class="t-meta" style="display:block;margin-bottom:4px">지금 적용 중인 상태</span>
          <strong style="font-size:16px;color:var(--c-ink)">${esc(previewText)}</strong>
        </div>
        ${icon('check-circle', { size: 'md', fill: true })}
      </div>
    </div>
  `;
}

function renderMobileSections(groups) {
  return groups.map((g) => `
    <section class="h1-m-group" aria-label="${esc(g.title)}" data-stagger>
      <h2 class="h1-m-head">${esc(g.title)}</h2>
      <div class="h1-m-card">${renderGroupRows(g.id)}</div>
    </section>
  `).join('');
}

function renderShell(activeId) {
  const groups = getGroups();
  const active = groups.find((g) => g.id === activeId) || groups[2];
  const navItems = groups.map((g) => `
    <button type="button" class="h1-nav-item${g.id === active.id ? ' is-active' : ''}" data-h1-tab="${g.id}" aria-current="${g.id === active.id ? 'true' : 'false'}" data-ripple>
      <span class="h1-row__left">${icon(g.icon, { size: 'sm' })}<span class="h1-row__title">${esc(g.title)}</span></span>
      <span class="h1-row__right"><span class="h1-row__val num">${esc(g.value)}</span>${icon('caret-right', { size: 'xs' })}</span>
    </button>
  `).join('');

  return `
    <div class="h1-desktop only-pc">
      <nav class="h1-nav-card" aria-label="설정 묶음 목록" data-stagger>${navItems}</nav>
      <section class="h1-detail-pane${active.id === 'account' ? ' is-account' : ''}" aria-label="${esc(active.title)} 상세" data-stagger>${active.id === 'account' ? '<div id="h1-acct-embed"></div>' : renderDesktopDetail(active)}</section>
    </div>
    <div class="h1-mobile only-mobile">${renderMobileSections(groups)}</div>
  `;
}

export function render(ctx) {
  applyLearning();
  useCss();
  const reqTab = ctx?.query?.get('tab') || 'sound';
  return `<div class="page dc1-page">
    ${appHeader({ title: '설정', settings: false })}
    <div id="h1-root">${renderShell(reqTab)}</div>
  </div>`;
}

export function mount(root, ctx) {
  applyPrefs();
  let activeId = ctx?.query?.get('tab') || 'sound';
  let lastPicked = getNotifyTime() || '오후 2시';
  let cleanSlot = null;
  const slot = root.querySelector('#h1-root');

  let acctClean = null;
  async function mountAccount() {
    const host = slot.querySelector('#h1-acct-embed');
    if (!host || !host.offsetParent) return; // 휴대폰에서는 따로 화면으로 감
    const mod = await import('./s6-account.js');
    if (!host.isConnected) return;
    host.innerHTML = mod.render({ embedded: true, query: new URLSearchParams() });
    const c1 = enhance(host);
    const c2 = mod.mount(host, { embedded: true, query: new URLSearchParams() });
    acctClean = () => { try { c2?.(); } catch { /* */ } try { c1?.(); } catch { /* */ } };
  }

  function rerender() {
    if (acctClean) { acctClean(); acctClean = null; }
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    slot.innerHTML = renderShell(activeId);
    cleanSlot = enhance(slot);
    bind();
    if (activeId === 'account') mountAccount();
  }

  function bind() {
    slot.querySelectorAll('[data-h1-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.h1Tab;
        if (!next || next === activeId) return;
        activeId = next;
        haptic('select');
        rerender();
      });
    });
    slot.querySelectorAll('[data-speed-group]').forEach((grp) => {
      grp.addEventListener('speed:change', (e) => {
        const v = e.detail.value;
        setSavedSpeed(v);
        setPref('slow', v === '0.75');
        haptic('select');
        toast(`기본 속도 ${SPEED_LABELS[v] || v}`, { icon: 'check-circle' });
        rerender();
      });
    });
    slot.querySelectorAll('.switch input').forEach((inp) => {
      inp.addEventListener('change', () => {
        haptic('select');
        if (inp.name === 'notify') {
          if (inp.checked) { setNotifyTime(lastPicked); toast(`매일 ${lastPicked} 알림 켜짐`, { icon: 'bell' }); }
          else { setNotifyTime(''); toast('알림 꺼짐', { icon: 'info' }); }
          rerender();
          return;
        }
        setPref(inp.name, inp.checked);
        toast(`${PREF_LABEL[inp.name]} ${inp.checked ? '켜짐' : '꺼짐'}`, { icon: inp.checked ? 'check-circle' : 'info' });
        rerender();
      });
    });
    slot.querySelectorAll('#h1-notify-time').forEach((seg) => {
      seg.addEventListener('seg:change', (e) => {
        lastPicked = e.detail.value || '오후 2시';
        setNotifyTime(lastPicked);
        haptic('select');
        toast(`알림 시간 ${lastPicked}`, { icon: 'bell' });
        rerender();
      });
    });
    slot.querySelectorAll('[data-howto-reset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('select');
        if (window.liplabHowto?.reset) {
          window.liplabHowto.reset();
        } else {
          try { localStorage.removeItem('liplab.howto.hidden'); } catch { /* ignore */ }
        }
        toast('숨긴 사용법 팝업을 모두 다시 보게 했어요', { icon: 'check-circle' });
        rerender();
      });
    });
  }

  bind();
  staggerIn(root);
  if (activeId === 'account') mountAccount();
  let alive = true;
  // 계정 칸이 열려 있으면 그 안에서 스스로 새로 그리므로 설정 전체를 다시 그리지 않는다(무한 갱신 방지)
  const unsub = authClient.subscribe(() => { if (alive && activeId !== 'account') rerender(); });
  authClient.getSession().then(() => { if (alive && activeId !== 'account') rerender(); });
  return () => { alive = false; unsub(); if (acctClean) acctClean(); if (cleanSlot) cleanSlot(); };
}
