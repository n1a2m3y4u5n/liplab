// CS4 · 문의 내용 (피그마 '설정' 확정 화면): 대화처럼 이어지는 글 · 아래에서 더 물어보기
// #/help/inquiries/:id (로그인) · #/help/inquiries/lookup?no=&t= (이메일로 받은 주소)
import { nButton, esc } from '../nd.js';
import { haptic } from '../motion.js';
import authClient from '../auth-client.js';
import { getTicket, addTicketMessage, lookupTicket, addLookupMessage, attachmentUrl, fetchLookupAttachmentBlob } from '../support-client.js';
import { nsHead, dateWord, setFieldError } from './nd-settings.js';

export const nd = true;

const SAMPLES = {
  sample: { id: 'sample', title: '카드 글자가 작아요', status: 'answered', messages: [
    { authorRole: 'user', body: '카드 글자가 작아요.\n더 크게 볼 수 있나요?', createdAt: '2026-12-09T10:00:00' },
    { authorRole: 'staff', body: '네, 볼 수 있어요.\n보기·접근성에서 \'글자 크게\'를 켜 주세요.', createdAt: '2026-12-10T10:00:00' }] },
  'sample-wait': { id: 'sample-wait', title: '가족 요금이 궁금해요', status: 'in_progress', messages: [{ authorRole: 'user', body: '가족 요금이 궁금해요.\n어디에서 볼 수 있나요?', createdAt: '2026-12-08T10:00:00' }] },
};

export function render() {
  return `<div class="n-page ns-page is-far ns-thread-page"><div id="cs-head">${nsHead({ title: '문의 내용', back: '#/help/contact?tab=mine', line: true })}</div><div class="ns-thread" id="cs-thread" aria-live="polite"></div><div id="cs-reply"></div></div>`;
}

const msg = (m, shots = '') => {
  const mine = m.authorRole !== 'staff';
  return `<article class="ns-msg${mine ? ' is-mine' : ''}"><p class="ns-msg__meta"><span>${mine ? '나' : '립랩'}</span><span class="n-num">${esc(dateWord(m.createdAt))}</span></p><p class="ns-msg__bubble">${esc(m.body)}</p>${shots}</article>`;
};

export function mount(root, ctx) {
  const id = ctx.params?.id || '';
  const lookup = id === 'lookup';
  const no = ctx.query.get('no') || ''; const tok = ctx.query.get('t') || '';
  if (lookup && tok && history.replaceState) {
    // 30일 동안 쓰는 확인 코드가 주소창과 방문 기록에 남지 않게 바로 지운다
    history.replaceState(null, '', `${location.pathname}${location.search}#/help/inquiries/lookup`);
  }
  const thread = root.querySelector('#cs-thread'); const reply = root.querySelector('#cs-reply');
  const blobs = []; let alive = true; let busy = false;

  const stop = (text) => {
    thread.innerHTML = `<p class="n-t-body n-c-sub" role="status">${esc(text)}</p><div>${nButton({ label: '내 문의로 가기', kind: 'main', href: '#/help/contact?tab=mine' })}</div>`;
    reply.innerHTML = '';
  };
  const toEnd = () => setTimeout(() => { if (alive) window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }); }, 80);

  async function load() {
    if (SAMPLES[id]) { paint(SAMPLES[id]); return; }
    if (lookup && (!no || !tok)) { stop('접수 번호와 확인 코드를 다시 넣어 주세요.'); return; }
    try {
      const t = lookup ? await lookupTicket(no, tok) : await getTicket(id);
      if (alive) paint(t);
    } catch (err) {
      if (alive) stop(err?.serverDown ? '지금은 문의를 볼 수 없어요. 잠시 뒤에 다시 해 주세요.' : authClient.errorMessage(err, '문의를 찾지 못했어요.'));
    }
  }

  function paint(t) {
    const h = root.querySelector('#cs-head .ns-head__title'); h.textContent = t.title; h.title = t.title;
    const shots = (t.attachments || []).length
      ? `<div class="ns-msg__shots">${t.attachments.map((a) => (lookup
        ? `<span class="ns-shot"><img data-shot="${esc(a.id)}" alt="${esc(a.filename)}"/></span>`
        : `<a class="ns-shot" href="${esc(attachmentUrl(t.id, a.id))}" target="_blank" rel="noopener"><img src="${esc(attachmentUrl(t.id, a.id))}" alt="${esc(a.filename)}"/></a>`)).join('')}</div>` : '';
    const list = t.messages || [];
    const waiting = list.length && list[list.length - 1].authorRole !== 'staff';
    thread.innerHTML = `${list.map((m, i) => msg(m, i === 0 ? shots : '')).join('')}${waiting ? '<p class="ns-wait n-t-body">확인하고 있어요.\n답장이 오면 이메일로도 알려 드려요.</p>' : ''}`;
    if (lookup) {
      thread.querySelectorAll('[data-shot]').forEach((img) => fetchLookupAttachmentBlob(img.dataset.shot, no, tok).then((url) => {
        if (!alive) { URL.revokeObjectURL(url); return; }
        blobs.push(url); img.src = url;
      }).catch(() => {}));
    }
    reply.innerHTML = `<form class="ns-reply" novalidate><div class="n-field"><label class="n-field__label" for="cs-more">더 물어보기</label><div class="ns-reply__row"><textarea class="n-input ns-reply__in" id="cs-more" rows="1" maxlength="2000" placeholder="이어서 적어 주세요"></textarea>${nButton({ label: '보내기', kind: 'main', id: 'cs-more-send' })}</div></div></form>`;
    const ta = reply.querySelector('#cs-more'); const btn = reply.querySelector('#cs-more-send');
    ta.addEventListener('input', () => {
      setFieldError(ta, '');
      ta.style.height = 'auto'; ta.style.height = `${Math.min(180, Math.max(60, ta.scrollHeight))}px`;
    });
    const send = async () => {
      const body = ta.value.trim();
      if (busy) return;
      if (!body) { setFieldError(ta, '내용을 적어 주세요'); ta.focus(); return; }
      if (SAMPLES[id]) { paint({ ...t, messages: [...list, { authorRole: 'user', body, createdAt: new Date().toISOString() }] }); toEnd(); return; }
      busy = true; btn.disabled = true;
      try {
        if (lookup) await addLookupMessage(no, tok, body); else await addTicketMessage(t.id, body);
        if (!alive) return;
        haptic('ok'); await load(); toEnd();
      } catch { if (alive) setFieldError(ta, '보내지 못했어요. 다시 보내 주세요'); } finally { busy = false; btn.disabled = false; }
    };
    btn.addEventListener('click', send);
    reply.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); send(); });
    toEnd();
  }

  load();
  return () => { alive = false; blobs.forEach((u) => URL.revokeObjectURL(u)); };
}
