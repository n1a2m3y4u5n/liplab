// S6 · 계정·내 데이터 — 실제 API 연결(로그인 상태, 연결 수단 추가/해제, 로그인된 기기 목록·끊기, 로그아웃, 모든 기기 로그아웃, 내보내기, 계정 삭제 재확인)
import { appHeader, button, toggleRow, listRow, icon, openModal, toast, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss, get, set } from './dc1-extra.js';
import { isExhibit } from '../exhibit.js';
import authClient from '../auth-client.js';
import { serverAllowed, setServerConsent, pullHearing, pushHearing, clearServerHearing } from '../hearing-sync.js';

const PROVIDERS = [
  { id: 'kakao', label: '카카오' },
  { id: 'naver', label: '네이버' },
  { id: 'google', label: '구글' },
  { id: 'apple', label: '애플' },
];

const CLIENT_KO = {
  web: '웹 브라우저',
  ios: 'iPhone · iPad 앱',
  android: '안드로이드 앱',
};

function ensureAuthCss() {
  if (document.querySelector('link[href*="au-auth.css"]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./au-auth.css', import.meta.url).href;
  document.head.appendChild(l);
}

function fmtDate(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  } catch {
    return '';
  }
}

function nodes(linked) {
  return `<div class="dc1-nodes" role="img" aria-label="${linked ? '이 기기의 기록이 백업돼요' : '기록은 이 기기에만 있어요'}">
    <span class="dc1-node is-on"><i>${icon('phone')}</i>이 기기</span>
    <span class="dc1-node__line${linked ? ' is-on' : ''}"></span>
    <span class="dc1-node${linked ? ' is-on' : ' is-far'}"><i>${icon('download')}</i>${linked ? '백업 켜짐' : '백업 없음'}</span>
  </div>`;
}

function renderLoggedOut({ serverDown, flash }) {
  const downBanner = serverDown
    ? `<div class="au-alert au-alert--warn" role="status">${icon('warning', { size: 'sm' })}<span>${esc(authClient.SERVER_DOWN_MSG)}</span></div>`
    : '';
  const flashBanner = flash
    ? `<div class="au-alert au-alert--info" role="status">${icon('info', { size: 'sm' })}<span>${esc(flash)}</span></div>`
    : '';
  return `<section class="dc1-panel" aria-label="지금 상태">
      <h2>지금은 이 기기에만 있어요</h2>
      ${downBanner}
      ${flashBanner}
      ${nodes(false)}
      <div class="dc1-rows dc1-done-rows">
        ${listRow({ title: '연습', icon: 'ear', value: '로그인 없이 그대로 가능' })}
        ${listRow({ title: '기록 백업', icon: 'download', value: '로그인하면 암호화 보관' })}
        ${listRow({ title: '기기 옮기기', icon: 'phone', value: '새 기기에서 이어서' })}
      </div>
      <div class="au-acct-actions">
        ${button({ label: '로그인 · 계정 만들기', variant: 'primary', href: '#/auth?next=/settings/account', id: 's6-go-auth' })}
        ${button({ label: '이메일로 바로 로그인', variant: 'secondary', href: '#/auth/email?next=/settings/account', id: 's6-go-email' })}
      </div>
    </section>`;
}

function renderLoggedIn({ user, identities, hasPassword, sessions, providers, flash, flashTone }) {
  const display = authClient.formatAccountLabel(user);
  const linkedMap = new Map((identities || []).map((i) => [i.provider, i]));
  const totalMethods = (hasPassword ? 1 : 0) + linkedMap.size;
  const provMap = new Map((providers || []).map((p) => [p.id, p]));

  const flashBanner = flash
    ? `<div class="au-alert au-alert--${flashTone || 'ok'}" role="status">${icon(flashTone === 'err' ? 'warning' : 'check-circle', { size: 'sm' })}<span>${esc(flash)}</span></div>`
    : '';

  const identityRows = [
    `<div class="au-item-row">
      <div class="au-item-row__main">
        <span class="au-item-row__title">이메일 비밀번호</span>
        <span class="au-pill${hasPassword ? ' au-pill--ok' : ''}">${hasPassword ? '사용 중' : '미설정'}</span>
      </div>
      <span class="au-item-row__val">${esc(user.email)}</span>
    </div>`,
    // 한 계정에 외부 로그인은 하나만(2026-12-10): 연결된 것이 있으면 그것만, 없으면 넷 중 하나를 고르게
    ...(() => {
      const linkedP = PROVIDERS.find((p) => linkedMap.has(p.id));
      if (linkedP) {
        const linked = linkedMap.get(linkedP.id);
        return [`<div class="au-item-row">
          <div class="au-item-row__main">
            <span class="au-item-row__title">${esc(linkedP.label)}</span>
            <span class="au-pill au-pill--ok">연결됨</span>
            ${linked.email ? `<span class="au-item-row__val">${esc(linked.email)}</span>` : ''}
          </div>
          ${hasPassword ? `<button type="button" class="btn btn-chip is-line" data-unlink="${linkedP.id}"><span>해제</span></button>` : ''}
        </div>`];
      }
      return [`<div class="au-item-row s6-pick-row">
        <div class="au-item-row__main"><span class="au-item-row__title">외부 로그인 하나 연결</span></div>
        <div class="s6-pick">${PROVIDERS.map((p) => {
          const pInfo = provMap.get(p.id);
          const canLink = !pInfo || pInfo.enabled;
          return `<button type="button" class="btn btn-chip is-line" data-link="${p.id}" ${canLink ? '' : 'disabled'}><span>${esc(p.label)}</span></button>`;
        }).join('')}</div>
      </div>`];
    })(),
  ].join('');

  const sessionRows = (sessions || []).length
    ? sessions.map((s) => `
      <div class="au-item-row" data-session-id="${esc(s.id)}">
        <div class="au-item-row__main">
          <span class="au-item-row__title">${esc(CLIENT_KO[s.client] || s.client)}</span>
          ${s.current ? '<span class="au-pill">이 기기</span>' : ''}
          <span class="au-item-row__val num">최근 ${esc(fmtDate(s.lastSeenAt))}</span>
        </div>
        ${s.current
          ? '<span class="au-item-row__val">사용 중</span>'
          : `<button type="button" class="btn btn-chip is-line" data-revoke-session="${esc(s.id)}"><span>끊기</span></button>`}
      </div>
    `).join('')
    : '<p class="au-item-row__val">활성 기기를 불러오고 있어요.</p>';

  return `
    <section class="dc1-panel" aria-label="로그인 상태">
      <div class="dc1-panel__head">
        <h2>${esc(display)}</h2>
        <span class="au-pill au-pill--ok">로그인됨</span>
      </div>
      ${flashBanner}
      ${nodes(true)}
      <div class="dc1-rows dc1-done-rows">
        ${listRow({ title: '이메일', icon: 'user', value: user.email })}
        ${listRow({ title: '백업 상태', icon: 'download', value: '암호화 보관 중' })}
      </div>
      <div class="au-acct-actions">
        ${button({ label: '로그아웃', variant: 'secondary', id: 's6-out', icon: 'sign-out' })}
        ${button({ label: '모든 기기 로그아웃', variant: 'secondary', id: 's6-out-all', icon: 'lock' })}
      </div>
    </section>

    <section class="dc1-panel" aria-label="연결된 로그인 수단">
      <div class="dc1-panel__head">
        <h2>로그인 수단</h2>
      </div>
      <div class="au-item-list">${identityRows}</div>
    </section>

    <section class="dc1-panel" aria-label="로그인된 기기 목록">
      <div class="dc1-panel__head">
        <h2>로그인된 기기</h2>
        <span class="dc1-panel__meta num">${(sessions || []).length} / 5대</span>
      </div>
      <div class="au-item-list" id="s6-sessions-list">${sessionRows}</div>
    </section>
  `;
}

export function render(ctx) {
  useCss();
  ensureAuthCss();
  const embedded = !!ctx?.embedded;
  return `<div class="${embedded ? 's6-embedded au-page' : 'page dc1-page au-page'}">
    ${embedded ? '' : appHeader({ title: '계정·내 데이터', back: '#/settings', settings: false })}
    <div class="dc1-split dc1-split--66">
      <div class="dc1-col" id="s6-left">
        <section class="dc1-panel" aria-label="계정 불러오는 중">
          <h2>계정 확인 중…</h2>
        </section>
      </div>
      <div class="dc1-col" data-stagger>
        <section class="dc1-panel" aria-label="내 데이터">
          <h2>내 데이터</h2>
          <div class="dc1-data-actions">
            ${button({ label: '표 파일 내려받기', variant: 'secondary', icon: 'download', id: 's6-csv' })}
            ${button({ label: '전체 기록 파일 내려받기', variant: 'secondary', icon: 'download', id: 's6-json' })}
          </div>
          ${toggleRow({ label: serverAllowed() ? '청력 정보를 립랩 서버에 저장해도 좋아요' : '건강정보 저장에 동의해요', checked: !!get('hcConsent', false), name: 'hc' })}
          ${serverAllowed() ? `<p class="t-meta">청력 정보를 립랩 서버에 암호화해 저장해요. 설정에서 언제든 지울 수 있어요.</p>${button({ label: '서버에서 내 청력 정보 지우기', variant: 'secondary', icon: 'trash', id: 's6-hear-del' })}` : ''}
          <div class="dc1-rows dc1-done-rows">
            ${listRow({ title: '이용 약관 · 개인정보 안내', icon: 'file', href: '#/settings/help' })}
          </div>
        </section>

        <section class="dc1-panel" aria-label="계정 지우기" id="s6-del-panel">
          <h2>계정 지우기</h2>
          <div class="dc1-rows dc1-done-rows">
            ${listRow({ title: '삭제 유예 기간', icon: 'clock', value: '7일 안에 복구 가능' })}
          </div>
          ${button({ label: '계정과 기록 지우기', variant: 'secondary', id: 's6-del', icon: 'trash' })}
        </section>
      </div>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  const left = root.querySelector('#s6-left');
  let alive = true;
  let currentSnap = authClient.getCachedSession();
  let currentSessions = [];
  let currentIdentities = [];
  let hasPassword = true;
  let providersList = [];

  const linkedParam = ctx.query.get('linked') || '';
  const oauthErrParam = ctx.query.get('oauth_error') || '';
  const PROV_MAP = { kakao: '카카오', naver: '네이버', google: '구글', apple: '애플' };
  let flash = PROV_MAP[linkedParam]
    ? `${PROV_MAP[linkedParam]} 계정을 연결했어요.`
    : oauthErrParam
      ? authClient.errorMessage({ code: oauthErrParam })
      : '';
  let flashTone = oauthErrParam ? 'err' : 'ok';

  async function refreshAll() {
    const [snap, prov] = await Promise.all([
      authClient.getSession({ force: true }),
      authClient.getProviders(),
    ]);
    if (!alive) return;
    currentSnap = snap;
    providersList = prov.providers || [];
    if (snap.authenticated && snap.user) {
      hasPassword = snap.user.hasPassword !== false;
      try {
        const [sess, idRes] = await Promise.all([
          authClient.listSessions(),
          authClient.listIdentities(),
        ]);
        if (!alive) return;
        currentSessions = sess || [];
        currentIdentities = idRes?.identities || [];
        hasPassword = Boolean(idRes?.hasPassword);
      } catch {
        // Keep partial state if secondary call fails
      }
    } else {
      currentSessions = [];
      currentIdentities = [];
    }
    paint();
  }

  function paint() {
    if (!alive) return;
    if (isExhibit()) {
      // 전시 모드: 체험 계정 한 줄만. 로그아웃·삭제·연결 단추는 보이지 않는다.
      left.innerHTML = `<section class="dc1-panel" aria-label="체험 계정"><h2>체험 계정으로 둘러보는 중</h2></section>`;
      return;
    }
    if (currentSnap.authenticated && currentSnap.user) {
      left.innerHTML = renderLoggedIn({
        user: currentSnap.user,
        identities: currentIdentities,
        hasPassword,
        sessions: currentSessions,
        providers: providersList,
        flash,
        flashTone,
      });
    } else {
      left.innerHTML = renderLoggedOut({
        serverDown: currentSnap.serverDown,
        flash,
      });
    }
    staggerIn(left);
    bindLeft();
  }

  function bindLeft() {
    left.querySelector('#s6-out')?.addEventListener('click', () => openModal({
      title: '이 기기에서 로그아웃할까요?',
      body: '<p class="t-body">연습은 로그인 없이도 계속할 수 있어요. 다시 로그인하면 기록이 이어져요.</p>',
      actions: [
        { label: '그대로 두기', variant: 'secondary' },
        {
          label: '로그아웃',
          variant: 'primary',
          onClick: async () => {
            await authClient.logout();
            flash = '로그아웃했어요.';
            flashTone = 'ok';
            toast('로그아웃했어요', { icon: 'info' });
            location.hash = '#/auth';
          },
        },
      ],
    }));

    left.querySelector('#s6-out-all')?.addEventListener('click', () => openModal({
      title: '모든 기기에서 로그아웃할까요?',
      body: '<p class="t-body">지금 쓰는 기기와 다른 모든 기기의 로그인을 한 번에 끊어요.</p>',
      actions: [
        { label: '그대로 두기', variant: 'secondary' },
        {
          label: '모든 기기 로그아웃',
          variant: 'primary',
          onClick: async () => {
            await authClient.logoutAll();
            flash = '모든 기기에서 로그아웃했어요.';
            flashTone = 'ok';
            toast('모든 기기에서 로그아웃했어요', { icon: 'info' });
            location.hash = '#/auth';
          },
        },
      ],
    }));

    left.querySelectorAll('[data-link]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const p = btn.dataset.link;
        haptic('select');
        btn.disabled = true;
        try {
          await authClient.startOAuth(p, { mode: 'link', next: '/settings/account' });
        } catch (err) {
          btn.disabled = false;
          toast(authClient.errorMessage(err), { icon: 'warning' });
        }
      });
    });

    left.querySelectorAll('[data-unlink]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.unlink;
        if (btn.getAttribute('aria-disabled') === 'true') {
          toast('마지막 로그인 수단은 해제할 수 없어요. 다른 방법을 먼저 연결해 주세요.', { icon: 'warning' });
          return;
        }
        openModal({
          title: `${PROV_MAP[p] || p} 연결을 해제할까요?`,
          body: '<p class="t-body">해제해도 계정과 기록은 그대로 남아요. 남은 로그인 수단으로 계속 로그인할 수 있어요.</p>',
          actions: [
            { label: '그대로 두기', variant: 'secondary' },
            {
              label: '연결 해제',
              variant: 'primary',
              onClick: async () => {
                try {
                  await authClient.unlinkIdentity(p);
                  haptic('ok');
                  flash = `${PROV_MAP[p] || p} 연결을 해제했어요.`;
                  flashTone = 'ok';
                  toast(flash, { icon: 'check-circle' });
                  await refreshAll();
                } catch (err) {
                  toast(authClient.errorMessage(err), { icon: 'warning' });
                }
              },
            },
          ],
        });
      });
    });

    left.querySelectorAll('[data-revoke-session]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.revokeSession;
        openModal({
          title: '이 기기의 로그인을 끊을까요?',
          body: '<p class="t-body">해당 기기는 바로 로그아웃돼요.</p>',
          actions: [
            { label: '취소', variant: 'secondary' },
            {
              label: '기기 끊기',
              variant: 'primary',
              onClick: async () => {
                try {
                  await authClient.revokeSession(sid);
                  haptic('ok');
                  flash = '선택한 기기의 로그인을 끊었어요.';
                  flashTone = 'ok';
                  toast('기기 로그인을 끊었어요', { icon: 'check-circle' });
                  await refreshAll();
                } catch (err) {
                  toast(authClient.errorMessage(err), { icon: 'warning' });
                }
              },
            },
          ],
        });
      });
    });
  }

  root.querySelector('#s6-csv')?.addEventListener('click', () => {
    toast('이 기기의 표 파일을 준비했어요', { icon: 'download' });
  });

  root.querySelector('#s6-json')?.addEventListener('click', async () => {
    if (currentSnap.authenticated) {
      try {
        await authClient.exportData();
        toast('전체 기록 파일을 내려받았어요', { icon: 'download' });
      } catch (err) {
        toast(authClient.errorMessage(err), { icon: 'warning' });
      }
    } else {
      toast('로그인하면 서버 백업 전체 기록을 내려받을 수 있어요', { icon: 'info' });
    }
  });

  pullHearing().then((r) => { const cb = root.querySelector('input[name="hc"]'); if (r.used && cb) cb.checked = true; });
  root.querySelector('#s6-hear-del')?.addEventListener('click', () => openModal({
    title: '서버에 있는 청력 정보를 지울까요?',
    body: '<p class="t-body">서버에 저장한 청력 숫자와 기기 정보를 지우고 동의도 거둬요. 이 기기에 있는 값도 함께 지워요. 연습은 그대로 할 수 있어요.</p>',
    actions: [
      { label: '그대로 두기', variant: 'secondary' },
      { label: '서버에서 지우기', variant: 'primary', onClick: async () => { const ok = await clearServerHearing(); set('hcConsent', false); set('audiogram', null); set('check', null); const cb = root.querySelector('input[name="hc"]'); if (cb) cb.checked = false; toast(ok ? '서버에서 청력 정보를 지웠어요' : '이 기기에서만 지웠어요. 서버에는 연결이 안 됐어요', { icon: ok ? 'check-circle' : 'info' }); } },
    ],
  }));
  root.querySelector('input[name="hc"]')?.addEventListener('change', (e) => {
    if (e.target.checked) {
      set('hcConsent', true);
      haptic('select');
      toast(serverAllowed() ? '청력 정보를 서버에 암호화해 저장해요' : '건강정보 저장에 동의했어요', { icon: 'check-circle' });
      if (serverAllowed()) setServerConsent(true).then(() => pushHearing());
      return;
    }
    e.target.checked = true;
    openModal({
      title: '건강정보 동의를 거둘까요?',
      body: '<p class="t-body">청력 검사표 숫자와 소리 체크 결과를 이 기기에서 지워요. 연습은 그대로 할 수 있어요.</p>',
      actions: [
        { label: '그대로 두기', variant: 'secondary' },
        {
          label: '동의 거두기',
          variant: 'primary',
          onClick: () => {
            e.target.checked = false;
            if (serverAllowed()) clearServerHearing();
            set('hcConsent', false);
            set('audiogram', null);
            set('check', null);
            haptic('select');
            toast('동의를 거두고 건강정보를 지웠어요', { icon: 'info' });
          },
        },
      ],
    });
  });

  root.querySelector('#s6-del')?.addEventListener('click', () => {
    if (!currentSnap.authenticated || !currentSnap.user) {
      openModal({
        title: '이 기기의 기록을 지울까요?',
        body: '<p class="t-body">로그인된 계정은 없어요. 이 기기에 저장된 설정과 연습 기록을 초기화해요.</p>',
        actions: [
          { label: '그대로 두기', variant: 'secondary' },
          {
            label: '기기 기록 지우기',
            variant: 'primary',
            onClick: () => {
              try { localStorage.removeItem('liplab.dc1.v1'); } catch { /* ignore */ }
              toast('이 기기의 기록을 지웠어요', { icon: 'info' });
            },
          },
        ],
      });
      return;
    }

    const user = currentSnap.user;
    const bodyHtml = hasPassword
      ? `<p class="t-body" style="margin-bottom:14px">삭제를 요청하면 바로 로그아웃되며 7일 뒤에 모든 기록과 암호화 키가 영구 파기돼요.</p>
         <div class="au-field">
           <label class="au-field__label" for="s6-del-reauth">비밀번호 재확인</label>
           <input class="au-input" id="s6-del-reauth" type="password" autocomplete="current-password" placeholder="현재 비밀번호 입력" />
           <p class="au-field__err" id="s6-del-err" role="alert"></p>
         </div>`
      : `<p class="t-body" style="margin-bottom:14px">삭제를 요청하면 바로 로그아웃되며 7일 뒤에 모든 기록과 암호화 키가 영구 파기돼요. 확인을 위해 가입 이메일(<strong>${esc(user.email)}</strong>)을 입력해 주세요.</p>
         <div class="au-field">
           <label class="au-field__label" for="s6-del-reauth">이메일 재확인</label>
           <input class="au-input" id="s6-del-reauth" type="email" autocomplete="email" placeholder="${esc(user.email)}" />
           <p class="au-field__err" id="s6-del-err" role="alert"></p>
         </div>`;

    openModal({
      title: '계정과 기록을 지울까요?',
      body: bodyHtml,
      actions: [
        { label: '그대로 두기', variant: 'secondary' },
        {
          label: '계정 삭제 요청',
          variant: 'primary',
          keepOpen: true,
          onClick: async (_ev, close) => {
            const inp = document.getElementById('s6-del-reauth');
            const errEl = document.getElementById('s6-del-err');
            const val = inp?.value || '';
            if (!val.trim()) {
              if (errEl) errEl.textContent = hasPassword ? '비밀번호를 입력해 주세요.' : '이메일을 입력해 주세요.';
              inp?.focus();
              return;
            }
            try {
              await authClient.deleteAccount(hasPassword ? { password: val } : { confirmEmail: val.trim() });
              close();
              flash = '계정 삭제가 예약됐어요. 7일 안에 복구할 수 있어요.';
              flashTone = 'ok';
              toast('계정 삭제를 요청했어요', { icon: 'info' });
              await refreshAll();
            } catch (err) {
              if (errEl) errEl.textContent = authClient.errorMessage(err);
              inp?.focus();
            }
          },
        },
      ],
    });
  });

  refreshAll();
  return () => { alive = false; };
}
