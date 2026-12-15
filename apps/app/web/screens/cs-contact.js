// CS1 · 문의하기 (피그마 '설정' 확정 화면): PC는 새 문의와 내 문의를 나란히, 휴대폰·태블릿은 나눠 보기
// 답이 필요한 1:1(안 됨·계정·결제·오류)만 여기서 받는다. 답 없이 보내는 의견은 '의견 보내기'(feedback-ui.js). 나 목록의 '문의하기'가 이 화면으로 바로 온다.
// 보내고 나면 화면을 옮기지 않고 그 자리에서 알려 준다. 옛 '문의 접수'·'내 문의' 화면은 없앴다: 주소 ?tab=mine 이 '내 문의' 칸으로 연다(옛 #/help/inquiries 도 여기로 넘어온다).
// '사용 기록 그만 보내기' 줄: 설정에서 뺀 사용 기록 고르기 줄을 대신하는 길. 누르면 그 자리에서 보내기를 끄고 서버에 있는 기록도 지운다(문의를 보내지 않아도 된다).
// ?state=sample 은 서버 없이 보는 본보기.
import { nButton, nField, nIcon, nEmpty, esc } from '../nd.js';
import { toast } from '../components.js';
import { haptic } from '../motion.js';
import authClient from '../auth-client.js';
import { ASK_CATEGORIES, SUPPORT_EMAIL, mailtoHref, uploadAttachment, createTicket, listTickets, saveLastCreated, readLastCreated } from '../support-client.js';
import { hasNewAnswer, markAnswersSeen } from '../feedback-store.js';
import { nsHead, nsRow, nsRow2, nsCells, nsToggle, nsAsk, nsSwitchRow, setFieldError, EMAIL_RE } from './nd-settings.js';
import { isNativeApp, platform } from '../native/native.js';
import { BUILD_ID } from '../native/ota.js';
import { usage } from '../usage-log.js';
import { applyUsageLevel } from '../usage-consent.js';
import { isExhibit } from '../exhibit.js';

export const nd = true;

const MAX_SHOTS = 3;
const MAX_BYTES = 5 * 1024 * 1024;
const STATUS = { answered: '답이 왔어요', in_progress: '확인하고 있어요', open: '확인하고 있어요', closed: '마무리됐어요', sent: '방금 보냈어요' };
const SAMPLE = [
  { id: 'sample', status: 'answered', title: '카드 글자가 작아요' },
  { id: 'sample-wait', status: 'in_progress', title: '가족 요금이 궁금해요' },
];
const justSent = new Set(); // 이번에 보낸 문의는 '방금 보냈어요'
const mails = { value: '' }; // 화면을 오가도 적은 이메일을 기억한다
const opt = { wantMail: false }; // '메일로도 답 받기'(기본 꺼짐)
const USAGE_LINE = '\n\n[사용 기록 그만 보내기: 앱에서 껐고 서버 기록도 지웠어요]'; // 문의 글 끝에 남기는 한 줄

const TABS = [{ value: 'new', label: '새 문의' }, { value: 'mine', label: '내 문의' }];
const start = (ctx) => {
  const c = ctx?.query?.get('category');
  return ASK_CATEGORIES.some((x) => x.id === c) ? c : 'usage';
};

const item = (t) => nsRow2({ label: justSent.has(t.id) ? STATUS.sent : STATUS[t.status] ?? '확인하고 있어요', value: t.title, href: t.href ?? `#/help/inquiries/${encodeURIComponent(t.id)}` });

export function view(ctx, tab = 'new') {
  return `<div class="n-page ns-page ns-contact-page">
    ${nsHead({ title: '문의하기', back: '#/settings' })}
    <div class="ns-contact">
      ${nsToggle({ options: TABS, value: tab, label: '새 문의와 내 문의', id: 'cs-tab', cls: 'ns-only-narrow' })}
      <div class="ns-two">
        <form class="ns-contact__form${tab === 'mine' ? ' is-off' : ''}" id="cs-form" novalidate>
          <div class="ns-group"><h2 class="n-t-card ns-only-wide">무엇을 도와드릴까요?</h2>${nsCells({ options: ASK_CATEGORIES.map((c) => ({ value: c.id, label: c.label })), value: start(ctx), label: '무엇을 도와드릴까요?', id: 'cs-cat', n: 3 }).replace('ns-cells', 'ns-cells ns-cats')}</div>
          <div class="n-field"><label class="n-field__label" for="cs-body">내용</label><textarea class="n-input ns-area" id="cs-body" maxlength="2000" placeholder="편하게 적어 주세요."></textarea></div>
          <div class="ns-rows" id="cs-mail-row">${mailRows(false)}</div>
          ${isExhibit() ? '' : `<div class="ns-rows" id="cs-usage-row">${usageRow(false)}</div>`}
          <div class="ns-shots" id="cs-shots" hidden></div>
          <div class="n-btns">${nButton({ label: '그림 붙이기', id: 'cs-add' })}${nButton({ label: '문의 보내기', kind: 'main', id: 'cs-send' })}</div>
          <input type="file" id="cs-file" accept="image/png,image/jpeg,image/webp" hidden/>
          <button type="button" class="ns-small" id="cs-to-feedback">답이 필요 없는 의견은 '의견 보내기'로</button>
          ${directMail()}
        </form>
        <section class="ns-contact__list ns-mine${tab === 'mine' ? '' : ' is-off'}" id="cs-mine" aria-labelledby="cs-mine-t"><h2 class="n-t-card ns-only-wide" id="cs-mine-t">내 문의</h2><div id="cs-list" aria-live="polite"></div></section>
      </div>
    </div>
    <div id="cs-fail"></div>
  </div>`;
}
const mailRow = (label = '답장 받을 이메일') => nsRow2({ label, value: mails.value || '이메일 적기', id: 'cs-mail' });
/** 로그인한 문의: 기본은 앱 '내 문의'에서 답 받기. 메일로도 받고 싶을 때만 켠다. 로그인 전(guest)은 앱에서 답을 볼 수 없어 이메일이 꼭 필요하다 */
const mailRows = (guest) => (guest
  ? `${mailRow('답 받을 이메일 (꼭 적어 주세요)')}<p class="ns-mailnote n-t-sub n-c-sub">로그인하지 않아서 앱에서 답을 볼 수 없어요. 이메일이 없으면 답을 받을 수 없어요.</p>`
  : `${nsSwitchRow({ label: '메일로도 답 받기', on: opt.wantMail, id: 'cs-wantmail' })}${opt.wantMail ? mailRow() : ''}`);
/** 사용 기록 그만 보내기: 이미 보내지 않는 중이면 눌러지지 않고 상태만 보인다 */
const usageRow = (stopped) => { const off = stopped || usage.level() === 'off'; return nsRow({ label: '사용 기록 그만 보내기', note: off ? '보내지 않아요' : usage.level() === 'pending' ? '아직 안 보내요' : '보내는 중', id: 'cs-usage-stop', attrs: off ? { disabled: true } : {} }); };
/** 앱 밖에서 직접 메일로 문의하고 싶은 사람: 눌러서 메일 앱, 주소 글자는 길게 눌러 복사, 복사 단추도 있다 */
const directMail = () => `<div class="ns-directmail"><span class="n-t-sub n-c-sub">메일로 직접 문의하기</span><span class="ns-directmail__row"><a class="ns-directmail__a n-t-body" id="cs-mailto" href="${esc(mailtoHref({ build: BUILD_ID, native: isNativeApp(), platform: platform() }))}">${esc(SUPPORT_EMAIL)}</a><button type="button" class="ns-small ns-directmail__copy" id="cs-copy-mail">복사</button></span></div>`;

export function render(ctx) { return view(ctx, ctx?.query?.get('tab') === 'mine' ? 'mine' : 'new'); }

export function bindContact(root, ctx) {
  const $ = (s) => root.querySelector(s);
  const form = $('#cs-form'); const bodyIn = $('#cs-body'); const list = $('#cs-list'); const send = $('#cs-send'); const fileIn = $('#cs-file');
  const sample = ctx.query.get('state') === 'sample';
  let category = start(ctx); let alive = true; let busy = false; let sent = false;
  const shots = []; // [{ id, claimToken, filename, url }]

  /* 내 문의 */
  const visible = () => $('#cs-mine').offsetParent !== null;
  /** '내 문의 2건' · 답이 왔는데 열어 보지 않은 것이 있으면 점. 내 문의가 보이는 동안 본 것으로 친다 */
  const paintCount = (items) => {
    const n = items.length; const fresh = hasNewAnswer(items);
    const tab = $('#cs-tab [data-value="mine"]');
    const dot = fresh && !visible() ? '<span class="fb-dot" aria-hidden="true"></span><span class="sr-only"> 새 답이 있어요</span>' : '';
    if (tab) tab.innerHTML = `내 문의${n ? ` ${n}건` : ''}${dot}`;
    $('#cs-mine-t').innerHTML = `내 문의${n ? ` ${n}건` : ''}`;
    if (visible()) markAnswersSeen(items);
  };
  let lastItems = [];
  const paintList = (items, foot = '') => {
    if (!alive) return;
    lastItems = items; paintCount(items);
    list.innerHTML = `${items.length ? `<div class="ns-rows">${items.map(item).join('')}</div>` : nEmpty({ title: '보낸 문의가 아직 없어요', subHtml: '궁금한 게 생기면 새 문의로 보내 주세요.' })}${foot}`;
  };
  const guest = () => {
    const t = readLastCreated();
    const mine = t?.lookupToken ? [{ id: t.id, status: t.status ?? 'open', title: t.title || '보낸 문의', href: `#/help/inquiries/lookup?no=${encodeURIComponent(t.ticketNo)}&t=${encodeURIComponent(t.lookupToken)}` }] : [];
    paintList(mine, '<button type="button" class="ns-small" data-find>접수 번호로 찾기</button>');
  };
  const listFail = () => { if (alive) list.innerHTML = nEmpty({ title: '내 문의를 불러오지 못했어요', subHtml: '잠시 뒤에 다시 해 보세요.', action: '<button type="button" class="ns-small" data-again>다시 불러오기</button>' }); };
  async function loadList(force) {
    if (sample) { paintList(SAMPLE); return; }
    const snap = await authClient.getSession({ force: !!force });
    if (!alive) return;
    if (snap.serverDown) { listFail(); return; }
    if (!snap.authenticated) { guest(); return; }
    try { paintList((await listTickets()) || []); } catch { listFail(); }
  }
  list.addEventListener('click', (e) => {
    if (e.target.closest('[data-again]')) loadList(true);
    if (e.target.closest('[data-find]')) findWin(ctx);
  });

  /* 나눠 보기 (휴대폰·태블릿) */
  const showTab = (tab) => {
    form.classList.toggle('is-off', tab !== 'new'); $('#cs-mine').classList.toggle('is-off', tab !== 'mine');
    paintCount(lastItems);
    $('#cs-tab').querySelectorAll('.n-pick__opt').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === tab)));
  };
  $('#cs-tab').addEventListener('n-pick', (e) => { haptic('select'); showTab(e.detail.value); });

  $('#cs-to-feedback').addEventListener('click', () => { haptic('select'); import('../feedback-ui.js').then((m) => m.openFeedbackSheet({ entry: 'menu' })); });

  /* 적기 */
  const ready = () => { if (sent) { sent = false; send.disabled = false; } };
  $('#cs-cat').addEventListener('n-pick', (e) => { category = e.detail.value; haptic('select'); ready(); });
  bodyIn.addEventListener('input', () => { if (bodyIn.getAttribute('aria-invalid')) setFieldError(bodyIn, ''); ready(); });

  /* 사용 기록 그만 보내기 */
  let stoppedHere = false; // 이 화면에서 껐다: 문의 글 끝에 한 줄 남긴다
  const usageBox = $('#cs-usage-row');
  usageBox?.addEventListener('click', (e) => {
    if (!e.target.closest('#cs-usage-stop')) return;
    haptic('select');
    nsAsk({
      title: '사용 기록을 그만 보낼까요?', text: '바로 꺼지고, 서버에 있던\n내 기록도 지워요.',
      actions: [{ label: '그대로 두기' }, { label: '그만 보내기', onClick: async () => { await applyUsageLevel('off'); stoppedHere = true; haptic('ok'); if (alive) usageBox.innerHTML = usageRow(true); } }],
    });
  });

  let noLogin = false; // 로그인 전이면 앱에서 답을 볼 수 없어 이메일이 필수
  const paintMail = () => { $('#cs-mail-row').innerHTML = mailRows(noLogin); };
  authClient.getSession().then((snap) => {
    if (!alive) return;
    noLogin = !snap.authenticated && !sample;
    if (!mails.value) { if (snap.authenticated && snap.user?.email) mails.value = snap.user.email; else if (sample) mails.value = 'yeongsuk@example.com'; }
    paintMail();
  });
  function mailWin() {
    const o = nsAsk({
      form: true, title: '답장 받을 이메일',
      body: nField({ label: '이메일', id: 'cs-mail-in', type: 'email', value: mails.value, attrs: { autocomplete: 'email', inputmode: 'email' } }),
      actions: [{ label: '취소' }, {
        label: '저장하기', keepOpen: true,
        onClick: (e, close) => {
          const i = o.win.querySelector('#cs-mail-in'); const v = i.value.trim();
          if (!EMAIL_RE.test(v)) { setFieldError(i, v ? '주소 뒷부분을 더 적어 주세요' : '이메일을 적어 주세요'); i.focus(); return; }
          mails.value = v; close(); paintMail(); $('#cs-mail').focus({ preventScroll: true });
        },
      }],
    });
    const i = o.win.querySelector('#cs-mail-in');
    i.addEventListener('input', () => setFieldError(i, ''));
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); o.win.querySelector('.n-btn.is-main').click(); } });
  }
  $('#cs-mail-row').addEventListener('click', (e) => { if (e.target.closest('#cs-mail')) mailWin(); });
  root.addEventListener('n-switch', (e) => {
    if (e.target.id !== 'cs-wantmail') return;
    opt.wantMail = e.detail.on; haptic('select'); paintMail(); ready();
    if (opt.wantMail && !EMAIL_RE.test(mails.value)) mailWin();
  });
  $('#cs-copy-mail').addEventListener('click', async () => {
    haptic('select');
    try { await navigator.clipboard.writeText(SUPPORT_EMAIL); toast('메일 주소를 복사했어요', { icon: 'check-circle' }); } catch { toast(`메일 주소: ${SUPPORT_EMAIL}`, { icon: 'info' }); }
  });

  /* 그림 */
  const shotsBox = $('#cs-shots');
  const paintShots = () => {
    shotsBox.hidden = !shots.length;
    shotsBox.innerHTML = shots.map((s, i) => `<span class="ns-shot"><img src="${esc(s.url)}" alt="${esc(s.filename)}"/><button type="button" class="ns-shot__x" data-x="${i}" aria-label="${esc(s.filename)} 빼기"><i>${nIcon('close')}</i></button></span>`).join('');
  };
  shotsBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-x]'); if (!b) return;
    const [gone] = shots.splice(Number(b.dataset.x), 1);
    if (gone) URL.revokeObjectURL(gone.url);
    paintShots(); $('#cs-add').focus({ preventScroll: true });
  });
  $('#cs-add').addEventListener('click', () => {
    if (shots.length >= MAX_SHOTS) { toast('그림은 세 장까지 붙일 수 있어요', { icon: 'info' }); return; }
    fileIn.click();
  });
  fileIn.addEventListener('change', async () => {
    const file = fileIn.files?.[0]; fileIn.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) { toast('그림이 너무 커요. 5MB까지 붙일 수 있어요', { icon: 'warning' }); return; }
    try {
      const up = await uploadAttachment(file);
      if (!alive) return;
      shots.push({ id: up.id, claimToken: up.claimToken, filename: up.filename, url: URL.createObjectURL(file) });
      paintShots(); ready();
    } catch (err) { if (alive) toast(err?.detail || '그림을 붙이지 못했어요', { icon: 'warning' }); }
  });

  /* 보내기 */
  const fail = $('#cs-fail');
  const showFail = (on) => {
    fail.innerHTML = on ? `<div class="ns-fail" role="alert">${nIcon('alert')}<span>보내지 못했어요</span><button type="button" id="cs-resend">다시 보내기</button></div>` : '';
  };
  async function submit() {
    if (busy || sent) return;
    showFail(false);
    const text = bodyIn.value.trim();
    if (!text) { setFieldError(bodyIn, '내용을 적어 주세요'); bodyIn.focus(); return; }
    const needMail = noLogin || opt.wantMail; // 메일을 보낼 곳이 필요한 경우만 이메일을 받는다
    if (needMail && !EMAIL_RE.test(mails.value)) { mailWin(); return; }
    busy = true; send.disabled = true;
    const body = stoppedHere ? `${text.slice(0, 2000 - USAGE_LINE.length)}${USAGE_LINE}` : text;
    const title = (text.split('\n').find((l) => l.trim()) || text).trim().replace(/(.)\.+$/, '$1').slice(0, 120); // 제목 칸이 없어 첫 줄을 제목으로
    try {
      const res = await createTicket({ ...(needMail ? { email: mails.value } : {}), wantsEmail: needMail, category: category || 'other', title, body, attachments: shots.map((s) => ({ id: s.id, claimToken: s.claimToken })), includeAppInfo: false, appInfo: null });
      const snap = authClient.getCachedSession();
      saveLastCreated({ ...res, title }, { authenticated: snap.authenticated });
      justSent.add(res.id);
      if (!alive) return;
      // 적은 것을 비우고, 내 문의 맨 위에 올린다
      bodyIn.value = ''; shots.splice(0).forEach((s) => URL.revokeObjectURL(s.url)); paintShots();
      category = ''; $('#cs-cat').querySelectorAll('.n-pick__opt').forEach((b) => b.setAttribute('aria-pressed', 'false'));
      sent = true; haptic('ok'); toast('문의를 보냈어요', { icon: 'check-circle' });
      await loadList(); showTab('mine');
    } catch {
      if (alive) showFail(true); // 적은 글은 그대로 남는다
    } finally {
      busy = false; if (alive) send.disabled = sent;
    }
  }
  send.addEventListener('click', submit);
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  fail.addEventListener('click', (e) => { if (e.target.closest('#cs-resend')) submit(); });

  loadList();
  return () => { alive = false; shots.forEach((s) => URL.revokeObjectURL(s.url)); };
}

/** 로그인하지 않고 보낸 문의: 이메일로 받은 접수 번호와 확인 코드로 찾는다 */
export function findWin(ctx) {
  const o = nsAsk({
    form: true, title: '보낸 문의 찾기',
    body: `${nField({ label: '접수 번호', id: 'cs-no', attrs: { autocomplete: 'off' } })}${nField({ label: '확인 코드', id: 'cs-code', attrs: { autocomplete: 'off' } })}`,
    actions: [{ label: '취소' }, {
      label: '찾기', keepOpen: true,
      onClick: (e, close) => {
        const a = o.win.querySelector('#cs-no'); const b = o.win.querySelector('#cs-code');
        setFieldError(a, a.value.trim() ? '' : '접수 번호를 적어 주세요'); setFieldError(b, b.value.trim() ? '' : '확인 코드를 적어 주세요');
        const miss = [a, b].find((x) => !x.value.trim()); if (miss) { miss.focus(); return; }
        const hash = `/help/inquiries/lookup?no=${encodeURIComponent(a.value.trim())}&t=${encodeURIComponent(b.value.trim())}`;
        close(); ctx.go(hash);
      },
    }],
  });
}

export function mount(root, ctx) { return bindContact(root, ctx); }
