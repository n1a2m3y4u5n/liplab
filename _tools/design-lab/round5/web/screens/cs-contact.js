// CS1 · 문의 쓰기 (#/help/contact)
// - 유형 큰 타일 6개 → 이메일(비로그인 노출 / 로그인 시 자동 채움) → 제목·내용(최대 2000자) → 그림 붙이기(최대 3장) → 화면 정보 함께 보내기 스위치 → 보내기
import { appHeader, toggleRow, icon, toast, esc } from '../components.js';
import { staggerIn, haptic } from '../motion.js';
import authClient from '../auth-client.js';
import {
  SUPPORT_CATEGORIES,
  createTicket,
  uploadAttachment,
  saveLastCreated,
} from '../support-client.js';

function ensureAuthCss() {
  if (document.querySelector('link[href*="au-auth.css"]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./au-auth.css', import.meta.url).href;
  document.head.appendChild(l);
}

export function render(ctx) {
  ensureAuthCss();
  const qCat = ctx.query.get('category') || 'usage';
  const initCat = SUPPORT_CATEGORIES.some((c) => c.id === qCat) ? qCat : 'usage';
  const fromPath = ctx.query.get('from') || '';
  const snap = authClient.getCachedSession();
  const initEmail = snap.authenticated && snap.user ? snap.user.email : '';

  const catTiles = SUPPORT_CATEGORIES.map((c) => `
    <button
      type="button"
      class="cs-cat-tile"
      data-cat="${c.id}"
      aria-pressed="${c.id === initCat}"
      data-ripple
    >
      <span class="cs-cat-tile__ico" aria-hidden="true">${icon(c.icon, { size: 'sm' })}</span>
      <span class="cs-cat-tile__label">${esc(c.label)}</span>
    </button>
  `).join('');

  return `<div class="page au-page">
    ${appHeader({ title: '문의하기', back: '#/settings/help', settings: false })}

    <div class="au-grid">
      <section class="au-card" data-stagger aria-label="문의 작성">
        <div id="cs-banner"></div>

        <form class="au-form" id="cs-form" novalidate>
          <div class="au-field">
            <span class="au-field__label" id="cs-cat-label">무엇을 도와드릴까요?</span>
            <div class="cs-cat-grid" role="group" aria-labelledby="cs-cat-label">${catTiles}</div>
          </div>

          <div class="au-field">
            <label class="au-field__label" for="cs-email">답장 받을 이메일</label>
            <input
              class="au-input"
              id="cs-email"
              name="email"
              type="email"
              inputmode="email"
              autocomplete="email"
              value="${esc(initEmail)}"
              placeholder="name@example.com"
              aria-describedby="cs-err-email"
              required
            />
            <p class="au-field__err" id="cs-err-email" role="alert"></p>
          </div>

          <div class="au-field">
            <label class="au-field__label" for="cs-title">제목</label>
            <input
              class="au-input"
              id="cs-title"
              name="title"
              type="text"
              maxlength="120"
              placeholder="예: 소리가 작게 들려요"
              aria-describedby="cs-err-title"
              required
            />
            <p class="au-field__err" id="cs-err-title" role="alert"></p>
          </div>

          <div class="au-field">
            <div class="cs-label-row">
              <label class="au-field__label" for="cs-body">내용</label>
              <span class="cs-counter num" id="cs-count">0 / 2000</span>
            </div>
            <textarea
              class="au-input cs-textarea"
              id="cs-body"
              name="body"
              maxlength="2000"
              rows="5"
              placeholder="불편하신 점이나 궁금한 내용을 편하게 적어 주세요."
              aria-describedby="cs-err-body"
              required
            ></textarea>
            <p class="au-field__err" id="cs-err-body" role="alert"></p>
          </div>

          <div class="au-field">
            <div class="cs-label-row">
              <span class="au-field__label">그림 붙이기 (선택 · 최대 3장)</span>
              <span class="cs-counter num" id="cs-att-count">0 / 3</span>
            </div>
            <div class="cs-att-bar">
              <label class="btn btn-secondary cs-file-btn" for="cs-file-input">
                ${icon('plus', { size: 'sm' })}<span>그림 고르기</span>
                <input id="cs-file-input" type="file" accept="image/png,image/jpeg,image/webp" hidden />
              </label>
            </div>
            <div class="cs-att-list" id="cs-att-list"></div>
            <p class="au-field__err" id="cs-err-att" role="alert"></p>
          </div>

          <div class="cs-switch-box">
            ${toggleRow({ label: '지금 화면 정보 함께 보내기', checked: Boolean(fromPath), name: 'includeAppInfo' })}
          </div>

          <button type="submit" class="btn btn-primary is-block" id="cs-submit">
            <span>문의 보내기</span>
          </button>
        </form>
      </section>

      <section class="au-hero" data-stagger aria-label="문의 안내">
        <h2 class="au-hero__title">글로 편하게 물어보세요</h2>
        <div class="au-hero__list">
          <div class="row"><span class="row__left">${icon('chat', { size: 'sm' })}<span class="row__title">문의 방식</span></span><span class="row__right"><span class="row__value">글로만 접수 (전화 없음)</span></span></div>
          <div class="row"><span class="row__left">${icon('lock', { size: 'sm' })}<span class="row__title">개인정보 보호</span></span><span class="row__right"><span class="row__value">이메일·내용 암호화 보관</span></span></div>
          <div class="row"><span class="row__left">${icon('check-circle', { size: 'sm' })}<span class="row__title">그림 위치 정보</span></span><span class="row__right"><span class="row__value">올릴 때 자동 제거</span></span></div>
        </div>
        <div style="margin-top:4px">
          <a class="btn btn-secondary is-block" href="#/help/inquiries" id="cs-go-list"><span>내 문의 확인하기</span></a>
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  staggerIn(root);
  const qCat = ctx.query.get('category') || 'usage';
  let category = SUPPORT_CATEGORIES.some((c) => c.id === qCat) ? qCat : 'usage';
  const fromPath = ctx.query.get('from') || '/settings/help';
  const attachments = []; // [{ id, claimToken, filename, sizeBytes, previewUrl }]
  let busy = false;
  let alive = true;

  const form = root.querySelector('#cs-form');
  const banner = root.querySelector('#cs-banner');
  const emailIn = root.querySelector('#cs-email');
  const titleIn = root.querySelector('#cs-title');
  const bodyIn = root.querySelector('#cs-body');
  const countEl = root.querySelector('#cs-count');
  const fileIn = root.querySelector('#cs-file-input');
  const attList = root.querySelector('#cs-att-list');
  const attCount = root.querySelector('#cs-att-count');
  const appInfoIn = root.querySelector('input[name="includeAppInfo"]');
  const submitBtn = root.querySelector('#cs-submit');

  const errEmail = root.querySelector('#cs-err-email');
  const errTitle = root.querySelector('#cs-err-title');
  const errBody = root.querySelector('#cs-err-body');
  const errAtt = root.querySelector('#cs-err-att');

  // 로그인 세션 있으면 이메일 자동 채움 (이미 사용자가 적지 않았을 때만)
  authClient.getSession().then((snap) => {
    if (!alive) return;
    if (snap.authenticated && snap.user && !emailIn.value.trim()) {
      emailIn.value = snap.user.email;
    }
    if (snap.serverDown) {
      banner.innerHTML = `<div class="au-alert au-alert--warn" role="status">${icon('warning', { size: 'sm' })}<span>지금은 문의를 보낼 수 없어요. 연습은 그대로 돼요.</span></div>`;
    }
  });

  root.querySelectorAll('.cs-cat-tile').forEach((btn) => {
    btn.addEventListener('click', () => {
      category = btn.dataset.cat;
      haptic('select');
      root.querySelectorAll('.cs-cat-tile').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
    });
  });

  bodyIn.addEventListener('input', () => {
    countEl.textContent = `${bodyIn.value.length} / 2000`;
    errBody.textContent = '';
    bodyIn.removeAttribute('aria-invalid');
  });
  emailIn.addEventListener('input', () => { errEmail.textContent = ''; emailIn.removeAttribute('aria-invalid'); });
  titleIn.addEventListener('input', () => { errTitle.textContent = ''; titleIn.removeAttribute('aria-invalid'); });

  function renderAttachments() {
    attCount.textContent = `${attachments.length} / 3`;
    if (!attachments.length) {
      attList.innerHTML = '';
      return;
    }
    attList.innerHTML = attachments.map((a, idx) => `
      <div class="cs-att-chip">
        <img class="cs-att-thumb" src="${esc(a.previewUrl)}" alt="${esc(a.filename)}" />
        <span class="cs-att-name">${esc(a.filename)}</span>
        <button type="button" class="btn btn-icon cs-att-del" data-del-att="${idx}" aria-label="${esc(a.filename)} 지우기">${icon('x', { size: 'xs' })}</button>
      </div>
    `).join('');
    attList.querySelectorAll('[data-del-att]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.delAtt);
        const removed = attachments.splice(idx, 1)[0];
        if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
        renderAttachments();
      });
    });
  }

  fileIn.addEventListener('change', async () => {
    errAtt.textContent = '';
    const file = fileIn.files?.[0];
    fileIn.value = '';
    if (!file) return;
    if (attachments.length >= 3) {
      errAtt.textContent = '그림은 최대 3장까지 붙일 수 있어요.';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      errAtt.textContent = '그림 한 장은 5MB 이하만 올릴 수 있어요.';
      return;
    }
    try {
      const up = await uploadAttachment(file);
      if (!alive) return;
      attachments.push({
        id: up.id,
        claimToken: up.claimToken,
        filename: up.filename,
        sizeBytes: up.sizeBytes,
        previewUrl: URL.createObjectURL(file),
      });
      renderAttachments();
      toast('그림을 붙였어요', { icon: 'check-circle' });
    } catch (err) {
      if (!alive) return;
      errAtt.textContent = err?.detail || 'PNG·JPG·WebP 그림 파일(5MB 이하)만 올릴 수 있어요.';
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    [errEmail, errTitle, errBody, errAtt].forEach((el) => { el.textContent = ''; });
    [emailIn, titleIn, bodyIn].forEach((el) => el.removeAttribute('aria-invalid'));

    const email = emailIn.value.trim();
    const title = titleIn.value.trim();
    const body = bodyIn.value.trim();
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) {
      errEmail.textContent = '답장 받을 이메일을 정확히 입력해 주세요.';
      emailIn.setAttribute('aria-invalid', 'true');
      emailIn.focus();
      return;
    }
    if (!title) {
      errTitle.textContent = '제목을 입력해 주세요.';
      titleIn.setAttribute('aria-invalid', 'true');
      titleIn.focus();
      return;
    }
    if (!body) {
      errBody.textContent = '문의 내용을 입력해 주세요.';
      bodyIn.setAttribute('aria-invalid', 'true');
      bodyIn.focus();
      return;
    }

    const includeAppInfo = Boolean(appInfoIn?.checked);
    const deviceKind = window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches ? 'desktop' : 'mobile';

    busy = true;
    submitBtn.disabled = true;
    try {
      const res = await createTicket({
        email,
        category,
        title,
        body,
        attachments: attachments.map((a) => ({ id: a.id, claimToken: a.claimToken })),
        includeAppInfo,
        appInfo: includeAppInfo ? { screenPath: fromPath, deviceKind, appVersion: 'round5-web' } : null,
      });
      if (!alive) return;
      saveLastCreated(res, { authenticated: authClient.getCachedSession().authenticated });
      document.querySelectorAll('.toast-stack .toast').forEach((el) => el.remove());
      haptic('ok');
      ctx.go('#/help/contact/done');
    } catch (err) {
      if (!alive) return;
      const msg = authClient.errorMessage(err, '문의를 보내지 못했어요. 다시 해 주세요.');
      if (err?.serverDown) {
        banner.innerHTML = `<div class="au-alert au-alert--warn" role="status">${icon('warning', { size: 'sm' })}<span>${esc(msg)}</span></div>`;
      } else {
        errBody.textContent = msg;
      }
      toast(msg, { icon: 'warning' });
    } finally {
      busy = false;
      if (alive) submitBtn.disabled = false;
    }
  });

  return () => {
    alive = false;
    attachments.forEach((a) => { if (a.previewUrl) URL.revokeObjectURL(a.previewUrl); });
  };
}
