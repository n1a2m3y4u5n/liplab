// S6 · 계정 (피그마 '설정' 확정 화면)
// 내 정보 · 비밀번호 · 내 기록 내려받기 · 약관(로그인 방식 연결·끊기는 같은 화면 안에 바로), 오른쪽에 로그인한 기기와 탈퇴하기.
// 서버 일은 auth-client 가 그대로 한다. ?view=terms 는 약관과 개인정보 안내, ?state=sample 은 서버 없이 보는 본보기.
import { nButton, nField, nIcon, nMePhoto, setShellUser, esc, loginProvider } from '../nd.js';
import { toast } from '../components.js';
import { haptic } from '../motion.js';
import { isExhibit } from '../exhibit.js';
import authClient from '../auth-client.js';
import { USER } from '../data.js';
import { resetLearning } from '../learn-store.js';
import { applyPrefs } from './dc1-extra.js';
import { termsUrl, privacyUrl, NEW_TAB } from '../legal-links.js';
import { nsHead, nsRow, nsFolds, bindFolds, nsAsk, askError, setAskError, setFieldError, userName, EMAIL_RE } from './nd-settings.js';

export const nd = true;

const PROVIDERS = [{ id: 'kakao', label: '카카오' }, { id: 'naver', label: '네이버' }, { id: 'google', label: '구글' }];
const provName = (id) => PROVIDERS.find((p) => p.id === id)?.label ?? id;

/* ───────── 약관과 개인정보 안내 ───────── */
// 이용약관·개인정보 처리방침 본문은 서버 페이지(/terms·/privacy, 앱 껍데기 없음)를 새 탭으로 연다(legal-links.js).
// 여기에는 두 문서로 가는 줄과, 화면마다 붙이지 않기로 한 '알아 둘 점'(결정 0026)만 둔다.
const TERMS = [
  ['notes', '알아 둘 점', [
    ['소리 체크', '연습을 시작할 곳을 찾는 참고용이에요.\n청력검사가 아니에요.'],
    ['목소리와 얼굴', '연습 소리는 기계 생성 음성이에요.\n입 모양 얼굴도 기계로 만들었어요.'],
    ['말하기 점수', '연습을 돕는 참고 점수예요.'],
  ]],
];
// 가입 화면에서 온 사람은 로그인 화면으로 돌아간다
const loggedOut = () => { const s = authClient.getCachedSession?.(); return !!s && !s.authenticated && !s.serverDown; };
const terms = () => `${nsHead({ title: '약관과 개인정보 안내', back: loggedOut() ? '#/auth' : '#/settings/account', plainBack: true })}
  <div class="ns-terms"><section class="ns-terms__group" data-g="docs"><h2 class="n-t-card">약관과 개인정보</h2><div class="ns-rows">${nsRow({ label: '이용약관', href: termsUrl(), attrs: NEW_TAB })}${nsRow({ label: '개인정보 처리방침', href: privacyUrl(), attrs: NEW_TAB })}</div></section>
  ${TERMS.map(([g, t, items]) => `<section class="ns-terms__group" data-g="${g}"><h2 class="n-t-card">${t}</h2>${nsFolds(items, -1)}</section>`).join('')}</div>`;

/* ───────── 계정 ───────── */
/** '로그인한 기기' 이름: 서버가 로그인할 때 적어 둔 짧은 이름(예: Chrome · Windows 11). 예전에 만든 로그인은 이름이 없다 */
const deviceName = (d) => d.deviceName || '알 수 없는 기기';

function sample() {
  return {
    sample: true, user: { displayName: USER.name, email: 'yeongsuk@example.com' }, hasPassword: true, providers: PROVIDERS.map((p) => ({ ...p, enabled: true })), identities: [],
    sessions: [{ id: 's1', client: 'web', current: true, deviceName: 'Chrome · Windows 11' }, { id: 's2', client: 'android', current: false, deviceName: '립랩 앱 · SM-S921N (Android 15)' }],
  };
}

/** 이메일 없는 소셜 계정의 탈퇴 확인 낱말(서버 auth.service.DELETE_CONFIRM_WORD 와 같아야 함) */
const WORD = '삭제';
const card = (name, mail, provider = '') => `<section class="ns-acct" aria-label="내 계정">${nMePhoto('ns-acct__photo', provider)}<div class="ns-acct__text"><h2 class="ns-acct__name n-t-title">${esc(name)}</h2>${mail ? `<p class="ns-acct__mail">${esc(mail)}</p>` : ''}</div></section>`;
const TERMS_ROW = nsRow({ label: '약관과 개인정보 안내', href: '#/settings/account?view=terms' });


/** 로그인 방식: 연결된 것 하나(끊기) 또는 연결할 수 있는 것(연결). 이메일은 계정 카드에 이미 보인다 */
function loginRows(s) {
  const linked = s.identities?.[0]; // 한 계정에 다른 로그인은 하나만
  const enabled = (id) => s.providers.find((p) => p.id === id)?.enabled !== false;
  const row = (ic, name, btn, prov = '') => `<div class="ns-row"${prov ? ` data-provider="${prov}"` : ''}>${nIcon(ic)}<div class="ns-row__text"><span class="ns-row__value">${esc(name)}</span></div>${btn}</div>`;
  const rows = linked
    ? row(linked.provider, provName(linked.provider), s.hasPassword ? nButton({ label: '끊기', attrs: { 'data-unlink': linked.provider, 'aria-label': `${provName(linked.provider)} 끊기` } }) : '')
    : PROVIDERS.map((p) => row(p.id, p.label, nButton({ label: '연결', disabled: !enabled(p.id), attrs: { 'data-link': p.id, 'aria-label': `${p.label} 연결` } }), p.id)).join('');
  return `<div class="ns-rows ns-logins" aria-label="다른 로그인 연결">${rows}</div>`;
}

function signedIn(s) {
  return `<div class="ns-two">
    <div class="ns-col">${card(authClient.formatAccountLabel(s.user), s.user.email, s.identities?.[0]?.provider || s.user.providers?.[0] || '')}
      <div class="ns-rows ns-acct-rows">${nsRow({ label: '내 정보 변경', attrs: { 'data-do': 'info' } })}${s.hasPassword ? nsRow({ label: '비밀번호 변경', attrs: { 'data-do': 'password' } }) : ''}${nsRow({ label: '내 기록 내려받기', attrs: { 'data-do': 'export' } })}${TERMS_ROW}</div>${s.loading ? '' : loginRows(s)}</div>
    <section class="ns-group ns-dev" aria-labelledby="s6-dev"><h2 class="n-t-card" id="s6-dev">로그인한 기기</h2>
      <div class="ns-rows">${s.sessions.map((d) => {
        const name = deviceName(d);
        return `<div class="ns-row"><div class="ns-row__text"><span class="ns-row__value">${esc(name)}${d.current ? '<span class="ns-here">이 기기</span>' : ''}</span></div>${nButton({ label: '로그아웃', attrs: { 'data-out': d.id, 'data-cur': d.current ? '1' : false, 'data-name': name, 'aria-label': `${name} 로그아웃` } })}</div>`;
      }).join('') || (s.loading ? '' : '<p class="n-t-body n-c-sub">기기를 불러오지 못했어요.</p>')}</div>
      <button type="button" class="ns-small" data-do="leave">탈퇴하기</button></section>
  </div>`;
}
/** 로그인하지 않았을 때 (피그마에 없는 모습이라 같은 틀로 만든다) */
const signedOut = (down) => `<div class="ns-two">
    <div class="ns-col">${card(USER.name || '로그인 전', '이 기기에만 저장돼요')}<div class="ns-rows ns-acct-rows">${nsRow({ label: '이 기기의 기록 지우기', attrs: { 'data-do': 'wipe' } })}${TERMS_ROW}</div></div>
    <section class="ns-card ns-ask-card" aria-label="로그인"><div><h2 class="n-t-card">로그인하면 이어서 할 수 있어요</h2><p class="n-t-body n-c-sub">${down ? '지금은 로그인할 수 없어요.<br/>연습은 그대로 돼요.' : '다른 기기에서도 내 기록을 볼 수 있어요.'}</p></div>${nButton({ label: '로그인하기', kind: 'main', block: true, href: '#/auth?next=/settings/account' })}</section>
  </div>`;
const exhibit = () => `<div class="ns-two"><div class="ns-col">${card(USER.name || '체험 계정', '체험 계정으로 둘러보는 중')}<div class="ns-rows ns-acct-rows">${TERMS_ROW}</div></div></div>`;

const isTerms = (ctx) => ctx?.query?.get('view') === 'terms';
export function render(ctx) {
  return `<div class="n-page ns-page${isTerms(ctx) ? ' is-far' : ''}">${isTerms(ctx) ? terms() : `${nsHead({ title: '계정' })}<div id="s6-root"></div>`}</div>`;
}

/** 이름 바꾸기: 로그인한 사람 본인의 이름은 서버의 배우는 사람(learners) 정보에 있다 */
async function saveName(displayName) {
  const head = { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRF-Token': authClient.getCachedSession().csrfToken || '' };
  const call = async (path, opts) => {
    let r;
    try { r = await fetch(`/api/v1${path}`, { credentials: 'same-origin', cache: 'no-store', headers: head, ...opts }); } catch { throw Object.assign(new Error('offline'), { code: 'SERVER_UNAVAILABLE' }); }
    const d = await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(new Error('fail'), { code: r.status >= 502 ? 'SERVER_UNAVAILABLE' : d?.code, detail: d?.detail });
    return d;
  };
  const me = (await call('/learners')).find((l) => l.kind === 'self');
  if (me) await call(`/learners/${encodeURIComponent(me.id)}`, { method: 'PATCH', body: JSON.stringify({ displayName }) });
  else await call('/learners', { method: 'POST', body: JSON.stringify({ kind: 'self', displayName }) });
}

const pwField = (label, id, ac) => `<div class="ns-pw">${nField({ label, id, type: 'password', attrs: { autocomplete: ac } }).replace('</div>', `<button type="button" class="ns-pw__see" data-see="${id}" aria-label="${esc(label)} 보기">보기</button></div>`)}</div>`;

// 비밀번호 변경 실패를 어느 칸에 어떤 말로 보여 줄지
const WEAK = { length: '8자 이상 적어 주세요', common: '너무 흔한 비밀번호예요. 다른 걸 적어 주세요', email: '이메일과 다른 비밀번호를 적어 주세요', repetitive: '같은 글자가 너무 많아요. 섞어서 적어 주세요' };
function pwError(err) {
  const code = err?.code;
  if (code === 'REAUTH_FAILED') return ['cur', '지금 비밀번호가 맞지 않아요'];
  if (code === 'WEAK_PASSWORD') return ['new', WEAK[err.extra?.reason] || '다른 비밀번호를 적어 주세요'];
  if (code === 'SAME_PASSWORD') return ['new', '지금 비밀번호와 다르게 적어 주세요'];
  if (code === 'ACCOUNT_LOCKED') return ['', '틀린 시도가 많았어요. 15분 뒤에 다시 해 주세요'];
  if (code === 'RATE_LIMITED') return ['', '요청이 많아요. 잠시 뒤에 다시 해 주세요'];
  if (err?.serverDown) return ['', typeof navigator !== 'undefined' && navigator.onLine === false ? '인터넷에 연결되지 않았어요. 연결한 뒤 다시 해 주세요' : '지금은 바꿀 수 없어요. 잠시 뒤에 다시 해 주세요'];
  if (code === 'UNAUTHENTICATED') return ['', '로그인이 끝났어요. 다시 로그인한 뒤 바꿔 주세요'];
  return ['', authClient.errorMessage(err)];
}

export function mount(root, ctx) {
  if (isTerms(ctx)) return bindFolds(root);
  const host = root.querySelector('#s6-root');
  const demo = ctx.query.get('state') === 'sample' && isExhibit(); // 본보기 화면은 전시 모드에서만(실제 모드에 예시 계정이 나오지 않게)
  let alive = true;
  let s = demo ? sample() : null; // 로그인했을 때의 정보
  let down = false;

  const paint = () => { if (alive) host.innerHTML = isExhibit() ? exhibit() : s ? signedIn(s) : signedOut(down); };
  async function refresh() {
    if (demo) { paint(); return; }
    const [snap, prov] = await Promise.all([authClient.getSession({ force: true }), authClient.getProviders()]);
    if (!alive) return;
    down = !!snap.serverDown;
    if (!snap.authenticated || !snap.user) { s = null; paint(); return; }
    const next = { user: snap.user, hasPassword: snap.user.hasPassword !== false, providers: prov.providers || [], sessions: s?.sessions ?? [], identities: s?.identities ?? [] };
    try {
      const [sess, ids] = await Promise.all([authClient.listSessions(), authClient.listIdentities()]);
      next.sessions = sess || []; next.identities = ids?.identities || []; next.hasPassword = Boolean(ids?.hasPassword);
    } catch { /* 못 가져온 것은 아는 만큼만 보여 준다 */ }
    if (!alive) return;
    s = next; setShellUser({ name: userName(snap), provider: loginProvider(snap) }); paint();
  }
  const ok = (t) => toast(t, { icon: 'check-circle' });
  const bad = (err) => toast(authClient.errorMessage(err), { icon: 'warning' });
  const sampleStop = () => { if (demo) toast('본보기 화면이라 바뀌지 않아요', { icon: 'info' }); return demo; };

  /* 창 */
  function infoWin() {
    const o = nsAsk({
      form: true, title: '내 정보 변경',
      body: `${nField({ label: '이름', id: 's6-name', value: (s.user.displayName || '').trim(), attrs: { maxlength: 40, autocomplete: 'name' } })}${s.user.email ? nField({ label: '이메일', id: 's6-mail', type: 'email', value: s.user.email, attrs: { autocomplete: 'email' } }) : ''}${askError()}`,
      actions: [{ label: '취소' }, {
        label: '저장하기', keepOpen: true,
        onClick: async (e, close) => {
          const nameIn = o.win.querySelector('#s6-name'); const mailIn = o.win.querySelector('#s6-mail'); const name = nameIn.value.trim();
          setFieldError(nameIn, ''); if (mailIn) setFieldError(mailIn, ''); setAskError(o.win, '');
          if (!name) { setFieldError(nameIn, '이름을 적어 주세요'); nameIn.focus(); return; }
          if (mailIn && mailIn.value.trim() !== s.user.email) { setFieldError(mailIn, '이메일은 아직 바꿀 수 없어요'); mailIn.focus(); return; } // 서버에 이메일 바꾸기가 아직 없다
          if (name === (s.user.displayName || '').trim()) { close(); return; }
          if (sampleStop()) { close(); return; }
          const b = e.target.closest('button'); b.disabled = true;
          try { await saveName(name); close(); haptic('ok'); ok('저장했어요'); await refresh(); } catch (err) { setAskError(o.win, authClient.errorMessage(err)); b.disabled = false; }
        },
      }],
    });
  }
  function passwordWin() {
    const o = nsAsk({
      form: true, title: '비밀번호 변경',
      body: `${pwField('지금 비밀번호', 's6-pw', 'current-password')}${pwField('새 비밀번호 (8자 이상)', 's6-new', 'new-password')}${askError()}`,
      actions: [{ label: '취소' }, {
        label: '저장하기', keepOpen: true,
        onClick: async (e, close) => {
          const a = o.win.querySelector('#s6-pw'); const b = o.win.querySelector('#s6-new');
          setFieldError(a, ''); setFieldError(b, ''); setAskError(o.win, '');
          if (!a.value) { setFieldError(a, '지금 비밀번호를 적어 주세요'); a.focus(); return; }
          if (b.value.length < 8) { setFieldError(b, '8자 이상 적어 주세요'); b.focus(); return; }
          if (b.value === a.value) { setFieldError(b, '지금 비밀번호와 다르게 적어 주세요'); b.focus(); return; }
          if (sampleStop()) { close(); return; }
          if (typeof navigator !== 'undefined' && navigator.onLine === false) { setAskError(o.win, '인터넷에 연결되지 않았어요. 연결한 뒤 다시 해 주세요'); return; }
          const btn = e.target.closest('button'); btn.disabled = true;
          try {
            const r = await authClient.changePassword({ currentPassword: a.value, newPassword: b.value });
            close(); haptic('ok');
            ok(r?.signedOutOthers ? '비밀번호를 바꿨어요. 다른 기기에서는 로그아웃됐어요' : '비밀번호를 바꿨어요');
            await refresh();
          } catch (err) {
            btn.disabled = false;
            const [field, text] = pwError(err);
            if (field === 'cur') { setFieldError(a, text); a.focus(); a.select?.(); }
            else if (field === 'new') { setFieldError(b, text); b.focus(); }
            else setAskError(o.win, text);
          }
        },
      }],
    });
    o.win.addEventListener('click', (e) => {
      const b = e.target.closest('[data-see]'); if (!b) return;
      const i = o.win.querySelector(`#${b.dataset.see}`); const show = i.type === 'password';
      i.type = show ? 'text' : 'password'; b.textContent = show ? '숨기기' : '보기';
      b.setAttribute('aria-label', b.getAttribute('aria-label').replace(/(보기|숨기기)$/, b.textContent)); i.focus();
    });
  }
  const exportWin = () => nsAsk({
    title: '내 기록을 내려받을까요?', text: '파일 하나로 저장돼요.\n녹음은 들어 있지 않아요.',
    actions: [{ label: '취소' }, { label: '내려받기', onClick: async () => { if (sampleStop()) return; try { await authClient.exportData(); ok('내려받았어요'); } catch (err) { bad(err); } } }],
  });
  const outWin = (b) => {
    const cur = !!b.dataset.cur;
    const name = b.dataset.name;
    nsAsk({
      title: `${name}에서 로그아웃할까요?`, text: '다시 로그인하면 기록이 이어져요.',
      actions: [{ label: '그대로 두기' }, {
        label: '로그아웃',
        onClick: async () => {
          if (sampleStop()) return;
          if (cur) { try { await authClient.logout(); } catch { /* 서버가 꺼져 있어도 이 기기에서는 나간다 */ } toast('로그아웃했어요', { icon: 'check-circle' }); location.hash = '#/auth'; return; }
          try { await authClient.revokeSession(b.dataset.out); haptic('ok'); ok('로그아웃했어요'); await refresh(); } catch (err) { bad(err); }
        },
      }],
    });
  };
  function leaveWin() {
    const pw = s.hasPassword;
    const word = !pw && !s.user.email; // 이메일 없이 소셜로 가입: 다시 적을 주소가 없으니 '삭제'를 적어 확인(서버 DELETE_CONFIRM_WORD)
    const o = nsAsk({
      title: '탈퇴할까요?', text: `7일 안에는 되돌릴 수 있어요.\n그 뒤에는 기록이 모두 지워져요.${word ? `\n확인을 위해 아래 칸에 '${WORD}'를 적어 주세요.` : ''}`,
      body: pw ? nField({ label: '비밀번호', id: 's6-re', type: 'password', attrs: { autocomplete: 'current-password' } })
        : word ? nField({ label: `'${WORD}' 적기`, id: 's6-re', attrs: { autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: 10 } })
          : nField({ label: '가입한 이메일', id: 's6-re', type: 'email', placeholder: s.user.email, attrs: { autocomplete: 'email' } }),
      actions: [{ label: '그대로 쓰기' }, {
        label: '탈퇴하기', keepOpen: true,
        onClick: async (e, close) => {
          const i = o.win.querySelector('#s6-re'); const v = i.value;
          setFieldError(i, '');
          if (!v.trim()) { setFieldError(i, pw ? '비밀번호를 적어 주세요' : word ? `'${WORD}'를 적어 주세요` : '이메일을 적어 주세요'); i.focus(); return; }
          if (word && v.trim() !== WORD) { setFieldError(i, `'${WORD}' 두 글자를 그대로 적어 주세요`); i.focus(); return; }
          if (!pw && !word && !EMAIL_RE.test(v.trim())) { setFieldError(i, '주소 뒷부분을 더 적어 주세요'); i.focus(); return; }
          if (sampleStop()) { close(); return; }
          const b = e.target.closest('button'); b.disabled = true;
          try {
            await authClient.deleteAccount(pw ? { password: v } : { confirmEmail: v.trim() });
            close(); toast('7일 안에 다시 쓸 수 있어요', { icon: 'check-circle' }); await refresh();
          } catch (err) { setFieldError(i, authClient.errorMessage(err)); b.disabled = false; i.focus(); }
        },
      }],
    });
  }
  const wipeWin = () => nsAsk({
    title: '이 기기의 기록을 지울까요?', text: '이 기기에 저장된 설정과\n연습 기록이 지워져요.',
    actions: [{ label: '그대로 두기' }, { label: '지우기', onClick: () => { try { localStorage.removeItem('liplab.dc1.v1'); } catch { /* 저장소 없음 */ } resetLearning(); applyPrefs(); ok('기록을 지웠어요'); } }],
  });
  const WINS = { info: infoWin, password: passwordWin, export: exportWin, leave: leaveWin, wipe: wipeWin };
  const onClick = async (e) => {
    const out = e.target.closest('[data-out]'); if (out) { outWin(out); return; }
    const link = e.target.closest('[data-link]'); const cut = e.target.closest('[data-unlink]');
    if (link) {
      haptic('select'); if (sampleStop()) return;
      link.disabled = true;
      try { await authClient.startOAuth(link.dataset.link, { mode: 'link', next: '/settings/account' }); } catch (err) { link.disabled = false; bad(err); }
      return;
    }
    if (cut) {
      const p = cut.dataset.unlink;
      nsAsk({
        title: `${provName(p)} 로그인을 끊을까요?`, text: '계정과 기록은 그대로 남아요.',
        actions: [{ label: '그대로 두기' }, {
          label: '끊기',
          onClick: async () => { if (sampleStop()) return; try { await authClient.unlinkIdentity(p); haptic('ok'); ok(`${provName(p)} 로그인을 끊었어요`); await refresh(); } catch (err) { bad(err); } },
        }],
      });
      return;
    }
    WINS[e.target.closest('[data-do]')?.dataset.do]?.();
  };
  host.addEventListener('click', onClick);

  // 다른 로그인 연결을 마치고 돌아왔을 때
  const linked = ctx.query.get('linked'); const oauthErr = ctx.query.get('oauth_error');
  if (PROVIDERS.some((p) => p.id === linked)) ok(`${provName(linked)} 로그인을 연결했어요`);
  else if (oauthErr) bad({ code: oauthErr });

  const snap = authClient.getCachedSession();
  if (!demo && snap.authenticated && snap.user) s = { user: snap.user, hasPassword: snap.user.hasPassword !== false, providers: [], sessions: [], identities: [], loading: true };
  if (s || snap.loaded || isExhibit()) paint();
  refresh();
  return () => { alive = false; };
}
