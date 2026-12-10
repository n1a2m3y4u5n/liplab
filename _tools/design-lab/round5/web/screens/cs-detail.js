// CS4 · 문의 상세 대화 (#/help/inquiries/:id 및 #/help/inquiries/lookup?no=...&t=...)
import { appHeader, button, icon, toast, esc } from '../components.js';
import { staggerIn, haptic } from '../motion.js';
import authClient from '../auth-client.js';
import {
  CATEGORY_LABEL,
  STATUS_LABEL,
  getTicket,
  addTicketMessage,
  lookupTicket,
  addLookupMessage,
  attachmentUrl,
  fetchLookupAttachmentBlob,
} from '../support-client.js';

function ensureAuthCss() {
  if (document.querySelector('link[href*="au-auth.css"]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./au-auth.css', import.meta.url).href;
  document.head.appendChild(l);
}

function fmtDateTime(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  } catch {
    return '';
  }
}

export function render() {
  ensureAuthCss();
  return `<div class="page au-page">
    ${appHeader({ title: '문의 내용', back: '#/help/inquiries', settings: false })}
    <div id="cs-detail-root">
      <section class="au-card"><h2 class="t-section">문의 내용을 불러오는 중…</h2></section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  const slot = root.querySelector('#cs-detail-root');
  const paramId = ctx.params?.id || '';
  const isLookup = paramId === 'lookup';
  const lookupNo = ctx.query.get('no') || '';
  const lookupTok = ctx.query.get('t') || '';
  if (isLookup && lookupTok && typeof history !== 'undefined' && history.replaceState) {
    // Strip the 30-day lookup token from browser address bar & history immediately after reading into memory.
    history.replaceState(null, '', `${location.pathname}${location.search}#/help/inquiries/lookup`);
  }
  const blobUrls = [];
  let alive = true;
  let busy = false;

  async function loadDetail() {
    if (isLookup && (!lookupNo || !lookupTok)) {
      slot.innerHTML = `<section class="au-card">
        <div class="au-alert au-alert--info" role="status">${icon('info', { size: 'sm' })}<span>접수 번호와 확인 코드를 입력하면 문의 내용을 볼 수 있어요.</span></div>
        <div style="max-width:280px">${button({ label: '내 문의에서 찾기', variant: 'primary', block: true, href: '#/help/inquiries' })}</div>
      </section>`;
      return;
    }
    try {
      const data = isLookup
        ? await lookupTicket(lookupNo, lookupTok)
        : await getTicket(paramId);
      if (!alive) return;
      paint(data);
    } catch (err) {
      if (!alive) return;
      const msg = authClient.errorMessage(err, '문의를 찾을 수 없어요.');
      slot.innerHTML = `<section class="au-card">
        <div class="au-alert au-alert--err" role="alert">${icon('warning', { size: 'sm' })}<span>${esc(msg)}</span></div>
        <div style="max-width:280px">${button({ label: '내 문의로 돌아가기', variant: 'secondary', block: true, href: '#/help/inquiries' })}</div>
      </section>`;
    }
  }

  function paint(t) {
    const msgBubbles = (t.messages || []).map((m) => {
      const isStaff = m.authorRole === 'staff';
      return `<article class="cs-msg ${isStaff ? 'is-staff' : 'is-user'}" aria-label="${isStaff ? '립랩 답변' : '내 문의'}">
        <div class="cs-msg__head">
          <strong>${isStaff ? '립랩 답변' : '내 질문'}</strong>
          <span class="num">${esc(fmtDateTime(m.createdAt))}</span>
        </div>
        <p class="cs-msg__body">${esc(m.body)}</p>
      </article>`;
    }).join('');

    const attHtml = (t.attachments || []).length
      ? `<div class="cs-detail-atts">
          ${t.attachments.map((a) => {
            if (isLookup) {
              return `<div class="cs-att-chip" data-lk-att="${esc(a.id)}">
                <img class="cs-att-thumb" alt="${esc(a.filename)}" />
                <span class="cs-att-name">${esc(a.filename)}</span>
              </div>`;
            }
            const url = attachmentUrl(t.id, a.id);
            return `<a class="cs-att-chip" href="${esc(url)}" target="_blank" rel="noopener">
              <img class="cs-att-thumb" src="${esc(url)}" alt="${esc(a.filename)}" />
              <span class="cs-att-name">${esc(a.filename)}</span>
            </a>`;
          }).join('')}
        </div>`
      : '';

    slot.innerHTML = `<div class="au-grid">
      <section class="au-card" data-stagger aria-label="문의 대화">
        <div class="cs-detail-head">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="cs-status-chip is-${esc(t.status)}">${esc(STATUS_LABEL[t.status] || t.status)}</span>
            <span class="au-pill">${esc(CATEGORY_LABEL[t.category] || t.category)}</span>
            <span class="au-item-row__val num">${esc(t.ticketNo)}</span>
          </div>
          <h2 class="au-hero__title" style="margin-top:8px">${esc(t.title)}</h2>
        </div>

        ${attHtml}

        <div class="cs-thread" id="cs-thread">${msgBubbles}</div>

        <form class="au-form" id="cs-reply-form" novalidate>
          <div class="au-field">
            <label class="au-field__label" for="cs-reply-body">추가 질문 쓰기</label>
            <textarea
              class="au-input cs-textarea"
              id="cs-reply-body"
              rows="3"
              maxlength="2000"
              placeholder="더 궁금한 점이 있으면 이어서 적어 주세요."
              aria-describedby="cs-reply-err"
              required
            ></textarea>
            <p class="au-field__err" id="cs-reply-err" role="alert"></p>
          </div>
          <button type="submit" class="btn btn-primary is-block" id="cs-reply-send"><span>추가 질문 보내기</span></button>
        </form>
      </section>

      <section class="au-hero" data-stagger aria-label="문의 정보">
        <h2 class="au-hero__title">접수 정보</h2>
        <div class="au-hero__list">
          <div class="row"><span class="row__left">${icon('file', { size: 'sm' })}<span class="row__title">접수 번호</span></span><span class="row__right"><span class="row__value num">${esc(t.ticketNo)}</span></span></div>
          <div class="row"><span class="row__left">${icon('lock', { size: 'sm' })}<span class="row__title">답장 받는 곳</span></span><span class="row__right"><span class="row__value">${esc(t.email)}</span></span></div>
          <div class="row"><span class="row__left">${icon('clock', { size: 'sm' })}<span class="row__title">접수 시각</span></span><span class="row__right"><span class="row__value num">${esc(fmtDateTime(t.createdAt))}</span></span></div>
        </div>
      </section>
    </div>`;
    staggerIn(slot);

    if (isLookup && lookupNo && lookupTok) {
      slot.querySelectorAll('[data-lk-att]').forEach((wrap) => {
        const aid = wrap.dataset.lkAtt;
        const img = wrap.querySelector('img');
        if (!aid || !img) return;
        fetchLookupAttachmentBlob(aid, lookupNo, lookupTok).then((url) => {
          if (!alive) { URL.revokeObjectURL(url); return; }
          blobUrls.push(url);
          img.src = url;
        }).catch(() => {});
      });
    }

    const form = slot.querySelector('#cs-reply-form');
    const ta = slot.querySelector('#cs-reply-body');
    const errEl = slot.querySelector('#cs-reply-err');
    const btn = slot.querySelector('#cs-reply-send');

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      errEl.textContent = '';
      const body = ta.value.trim();
      if (!body) {
        errEl.textContent = '추가 질문 내용을 입력해 주세요.';
        ta.setAttribute('aria-invalid', 'true');
        ta.focus();
        return;
      }
      busy = true;
      btn.disabled = true;
      try {
        if (isLookup) await addLookupMessage(lookupNo, lookupTok, body);
        else await addTicketMessage(t.id, body);
        if (!alive) return;
        haptic('ok');
        toast('추가 질문을 보냈어요', { icon: 'check-circle' });
        await loadDetail();
      } catch (err) {
        if (!alive) return;
        errEl.textContent = authClient.errorMessage(err, '보내지 못했어요. 다시 해 주세요.');
      } finally {
        busy = false;
        if (alive && btn) btn.disabled = false;
      }
    });
  }

  loadDetail();
  return () => {
    alive = false;
    blobUrls.forEach((u) => URL.revokeObjectURL(u));
  };
}
