// 피드백(의견 보내기) 화면 부품. 문의(답이 필요한 1:1)와 따로, 답 없이 보내는 의견을 여러 자리에서 받는다.
//  - 연습 끝 화면의 그림 3개 한 줄 칸(mountDoneFeedback)  - 오늘 탭 의견 칸(feedbackBox)
//  - 의견 보내기 창(openFeedbackSheet: 나 화면·옆 메뉴 공용)  - 문제 화면 구석 '이 문제 알리기'(mountReportCorner)
// 연습 중에는 어떤 것도 저절로 뜨지 않는다. 눌렀을 때만 열린다.
import { esc, nIcon, nButton, nSwitch, openAsk } from './nd.js';
import { toast } from './components.js';
import { haptic } from './motion.js';
import { isExhibit } from './exhibit.js';
import { isNativeApp } from './native/native.js';
import { openStore } from './native/version-check.js';
import { MOODS, REPORT_REASONS, AI_REPORT_REASONS, MAX_BODY, BETA_FEEDBACK, askAfterPractice, cleanBody } from './feedback-plan.js';
import { countDone, lastAsked, markAsked } from './feedback-store.js';
import { sendFeedback, addFeedbackBody } from './feedback-client.js';

export const THANKS = '고마워요. 반영되면 공지로 알려요.';
const FAIL = '보내지 못했어요. 적은 글은 그대로 있어요.';
const area = (id, label, placeholder, rows = 3) => `<div class="n-field"><label class="n-field__label" for="${id}">${esc(label)}</label><textarea class="n-input fb-area" id="${id}" rows="${rows}" maxlength="${MAX_BODY}" placeholder="${esc(placeholder)}"></textarea></div>`;
const status = (text, kind = 'ok') => (text ? `<p class="fb-msg is-${kind}" role="${kind === 'err' ? 'alert' : 'status'}">${kind === 'err' ? nIcon('alert') : ''}<span>${esc(text)}</span></p>` : '');

/** 그림 한 장: 둥근 얼굴. 눈은 같고 입만 다르다(내려감 · 일자 · 올라감). 이모지가 아니라 이 화면의 선 그림 */
const FACE_MOUTH = { 1: 'M15 33C18 28.5 30 28.5 33 33', 2: 'M16 31H32', 3: 'M15 28C18 34.5 30 34.5 33 28' };
export const moodFace = (level) => `<svg class="fb-face" viewBox="0 0 48 48" fill="none" aria-hidden="true"><circle cx="24" cy="24" r="20" stroke="currentColor" stroke-width="2.5"/><circle cx="17.5" cy="20" r="2.2" fill="currentColor"/><circle cx="30.5" cy="20" r="2.2" fill="currentColor"/><path d="${FACE_MOUTH[level]}" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`;
const moods = (label) => `<div class="fb-moods" role="group" aria-label="${esc(label)}">${MOODS.map((m) => `<button type="button" class="fb-mood" data-mood="${m.id}" aria-pressed="false">${moodFace(m.id)}<span>${esc(m.label)}</span></button>`).join('')}</div>`;

/* ───────── 연습 끝 화면: 그림 3개 한 번 → 끝, 그다음 '더 말하기' 한 줄(선택) ───────── */
/** box: 연습 끝 화면의 빈 칸. summary: 방금 마친 회차({at, kind, oks, empty, example}). 안 보일 때는 undefined */
export function mountDoneFeedback(box, summary) {
  if (!box || !summary || summary.empty || summary.example || !(summary.oks || []).length || isExhibit()) return undefined;
  const doneCount = countDone(summary.at || Date.now());
  const now = Date.now();
  if (!askAfterPractice({ doneCount, lastAsked: lastAsked(), now })) return undefined;
  markAsked(now);

  let alive = true; let id = null; let busy = false; let more = '';
  box.innerHTML = `<section class="nfin-card fb-done" aria-labelledby="fb-done-t"><h2 class="n-t-card" id="fb-done-t">이번 연습 어땠어요?</h2>${moods('이번 연습 어땠어요?')}<div class="fb-after" aria-live="polite"></div></section>`;
  const after = box.querySelector('.fb-after');
  const group = box.querySelector('.fb-moods');
  const lock = (v) => group.querySelectorAll('button').forEach((b) => { b.disabled = v; });
  const paintMore = (msg = '', kind = 'ok') => {
    after.innerHTML = `${status(msg, kind)}${id ? `<div class="fb-line"><label class="sr-only" for="fb-more">더 말하기</label><input class="n-input fb-one" id="fb-more" maxlength="${MAX_BODY}" placeholder="더 말하기 (선택)" value="${esc(more)}"/>${nButton({ label: '보내기', id: 'fb-more-send' })}</div>` : ''}`;
  };

  async function pick(level) {
    if (busy) return;
    busy = true; lock(true); haptic('select');
    group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.mood) === level)));
    try {
      const res = await sendFeedback({ kind: 'practice', entry: 'done', mood: level, practiceKind: summary.kind });
      if (!alive) return;
      id = res?.id ?? null;
      paintMore('고마워요.');
      after.querySelector('#fb-more')?.focus({ preventScroll: true });
    } catch {
      if (!alive) return;
      lock(false);
      group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
      after.innerHTML = status('보내지 못했어요. 다시 눌러 주세요.', 'err');
    } finally { busy = false; }
  }
  async function sendMore() {
    const input = after.querySelector('#fb-more'); const btn = after.querySelector('#fb-more-send');
    more = input?.value ?? '';
    if (!cleanBody(more) || !id || busy) { input?.focus(); return; }
    busy = true; btn.disabled = true;
    try {
      await addFeedbackBody(id, more);
      if (!alive) return;
      id = null; after.innerHTML = status(THANKS);
    } catch { if (alive) { paintMore(FAIL, 'err'); after.querySelector('#fb-more')?.focus({ preventScroll: true }); } } finally { busy = false; }
  }
  const onClick = (e) => {
    const m = e.target.closest('.fb-mood'); if (m) { pick(Number(m.dataset.mood)); return; }
    if (e.target.closest('#fb-more-send')) sendMore();
  };
  const onKey = (e) => { if (e.key === 'Enter' && e.target.id === 'fb-more') { e.preventDefault(); sendMore(); } };
  box.addEventListener('click', onClick); box.addEventListener('keydown', onKey);
  return () => { alive = false; box.removeEventListener('click', onClick); box.removeEventListener('keydown', onKey); };
}

/* ───────── 의견 보내기 창 (나 화면 · 옆 메뉴가 같이 쓴다) ───────── */
/** entry: 'menu'(나 화면) | 'sidebar'(PC 옆 메뉴). 열면 바로 글 칸에 커서가 있다 */
export function openFeedbackSheet({ entry = 'menu' } = {}) {
  let busy = false; let sent = false;
  const store = isNativeApp();
  const o = openAsk({
    title: '의견 보내기',
    body: `<div class="fb-sheet">${area('fb-text', '의견', '좋았던 점, 불편한 점, 바라는 점을 편하게 적어 주세요', 5)}<div class="fb-devrow"><span>기기 종류도 같이 보내기</span>${nSwitch({ on: false, label: '기기 종류도 같이 보내기', id: 'fb-dev' })}</div><div class="fb-state" aria-live="polite"></div>${store ? '<button type="button" class="ns-small fb-store" id="fb-store">스토어에 리뷰 남기기</button>' : ''}</div>`,
    actions: [{ label: '닫기' }, {
      label: '의견 보내기', keepOpen: true,
      onClick: async () => {
        if (busy || sent) return;
        const text = cleanBody(o.win.querySelector('#fb-text').value);
        const state = o.win.querySelector('.fb-state');
        if (!text) { state.innerHTML = status('의견을 적어 주세요.', 'err'); o.win.querySelector('#fb-text').focus(); return; }
        busy = true; const send = o.win.querySelector('[data-act="1"]'); send.disabled = true;
        try {
          await sendFeedback({ kind: 'general', entry, body: text, includeDevice: o.win.querySelector('#fb-dev').getAttribute('aria-checked') === 'true' });
          sent = true; haptic('ok');
          o.win.querySelector('#fb-text').closest('.n-field').hidden = true; o.win.querySelector('.fb-devrow').hidden = true;
          state.innerHTML = status(THANKS); send.hidden = true;
        } catch { state.innerHTML = status(FAIL, 'err'); send.disabled = false; } finally { busy = false; }
      },
    }],
  });
  o.over.classList.add('ns-ask', 'is-form');
  o.win.querySelector('#fb-store')?.addEventListener('click', () => openStore());
  o.win.querySelector('#fb-text').focus();
  return o;
}

/* ───────── 오늘 탭 의견 칸 (베타 동안) ───────── */
export const feedbackBox = () => (BETA_FEEDBACK && !isExhibit()
  ? `<section class="nt-box nt-fb" aria-label="의견 보내기"><h2 class="n-t-card">의견 보내기</h2><div class="n-field"><label class="sr-only" for="fb-today">의견</label><textarea class="n-input fb-area" id="fb-today" rows="2" maxlength="${MAX_BODY}" placeholder="불편한 점, 바라는 점을 적어 주세요"></textarea></div><div class="fb-state" aria-live="polite"></div>${nButton({ label: '의견 보내기', kind: 'main', id: 'fb-today-send' })}</section>`
  : '');

/** root 에 한 번 붙이는 눌림(오늘 화면이 다시 그려져도 계속 동작) */
export function mountFeedbackBox(root) {
  let busy = false; let alive = true;
  const onClick = async (e) => {
    if (!e.target.closest('#fb-today-send') || busy) return;
    const box = root.querySelector('.nt-fb'); const input = box?.querySelector('#fb-today'); const state = box?.querySelector('.fb-state');
    if (!input) return;
    const text = cleanBody(input.value);
    if (!text) { state.innerHTML = status('의견을 적어 주세요.', 'err'); input.focus(); return; }
    busy = true; const btn = box.querySelector('#fb-today-send'); btn.disabled = true;
    try {
      await sendFeedback({ kind: 'general', entry: 'today', body: text });
      if (!alive) return;
      haptic('ok');
      box.innerHTML = `<h2 class="n-t-card">의견 보내기</h2>${status(THANKS)}`;
    } catch { if (alive && state) { state.innerHTML = status(FAIL, 'err'); btn.disabled = false; } } finally { busy = false; }
  };
  root.addEventListener('click', onClick);
  return () => { alive = false; root.removeEventListener('click', onClick); };
}

/* ───────── 문제 화면 구석 '이 문제 알리기' ───────── */
/** q: {kind:'listen'|'lips'|'speak'|..., id:'listen:L3-4:소'} */
export function openReportSheet(q) {
  let busy = false;
  const o = openAsk({
    title: '이 문제, 무엇이 이상했나요?',
    body: `<div class="fb-sheet"><div class="fb-reasons">${REPORT_REASONS.map((r) => nButton({ label: r.label, block: true, attrs: { 'data-reason': r.id } })).join('')}</div><div class="fb-other" hidden>${area('fb-other-text', '어떤 점이 이상했나요?', '적어 주시면 고칠 때 도움이 돼요', 3)}${nButton({ label: '알리기', kind: 'main', block: true, id: 'fb-other-send' })}</div><div class="fb-state" aria-live="polite"></div></div>`,
    actions: [{ label: '닫기', kind: 'plain' }],
  });
  o.over.classList.add('ns-ask', 'is-form');
  const state = o.win.querySelector('.fb-state');
  const lock = (v) => o.win.querySelectorAll('[data-reason], #fb-other-send').forEach((b) => { b.disabled = v; });
  const send = async (reason, body = '') => {
    if (busy) return; busy = true; state.innerHTML = ''; lock(true);
    try {
      await sendFeedback({ kind: 'problem', entry: 'problem', reason, itemId: q.id, practiceKind: q.kind, body });
      haptic('ok'); o.close(); toast('알려 주셔서 고마워요', { icon: 'check-circle' });
    } catch {
      state.innerHTML = status('보내지 못했어요. 다시 눌러 주세요.', 'err'); lock(false);
    } finally { busy = false; }
  };
  o.win.addEventListener('click', (e) => {
    const r = e.target.closest('[data-reason]');
    if (r) {
      if (r.dataset.reason === 'other') { o.win.querySelector('.fb-reasons').hidden = true; o.win.querySelector('.fb-other').hidden = false; o.win.querySelector('#fb-other-text').focus(); } else send(r.dataset.reason);
      return;
    }
    if (e.target.closest('#fb-other-send')) send('other', o.win.querySelector('#fb-other-text').value);
  });
  o.win.querySelector('[data-reason]')?.focus();
  return o;
}

/** 위 줄 오른쪽 끝에 작은 단추를 붙인다. getQuestion() 은 누른 순간의 문제를 돌려준다. 떼는 함수를 돌려준다.
    bar: 위 줄 선택자 · label: 단추 글 · open: 누르면 여는 창(기본 '이 문제 알리기') */
export function mountReportCorner(root, getQuestion, { bar: barSel = '.n-topbar', label = '이 문제 알리기', open = openReportSheet } = {}) {
  const bar = root.querySelector(barSel);
  if (!bar || isExhibit()) return () => {};
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'fb-report';
  btn.innerHTML = `${nIcon('alert')}<span>${esc(label)}</span>`;
  const click = () => { const q = getQuestion(); if (q) open(q); };
  btn.addEventListener('click', click);
  bar.append(btn);
  return () => { btn.removeEventListener('click', click); btn.remove(); };
}

/* ───────── 대화 화면 구석 '이 대화 알리기' (AI가 만든 대화 신고: 플레이 정책 필수) ───────── */
/** q: {id:'talk:gen:28e4c710', context:'점원: …'} — 대화 번호와 생성 문장은 자동으로 같이 간다 */
export function openAiReportSheet(q) {
  let busy = false; let reason = '';
  const o = openAsk({
    title: '이 대화, 무엇이 문제였나요?',
    body: `<div class="fb-sheet"><div class="fb-reasons" role="group" aria-label="이유">${AI_REPORT_REASONS.map((r) => nButton({ label: r.label, block: true, attrs: { 'data-ai-reason': r.id, 'aria-pressed': 'false' } })).join('')}</div>${area('fb-ai-text', '한 줄로 알려 주세요 (선택)', '어떤 말이 문제였는지 적어 주세요', 2)}<p class="fb-msg" id="fb-ai-note">이 대화의 문장이 함께 가요.</p><div class="fb-state" aria-live="polite"></div></div>`,
    actions: [{ label: '닫기', kind: 'plain' }, {
      label: '알리기', keepOpen: true,
      onClick: async () => {
        if (busy) return;
        const state = o.win.querySelector('.fb-state');
        if (!reason) { state.innerHTML = status('이유를 골라 주세요.', 'err'); return; }
        busy = true; const send = o.win.querySelector('[data-act="1"]'); send.disabled = true;
        try {
          await sendFeedback({ kind: 'ai_report', entry: 'ai', reason, itemId: q.id, practiceKind: 'talk', context: q.context, body: o.win.querySelector('#fb-ai-text').value });
          haptic('ok'); o.close(); toast('알려 주셔서 고마워요', { icon: 'check-circle' });
        } catch { state.innerHTML = status('보내지 못했어요. 적은 글은 그대로 있어요.', 'err'); send.disabled = false; } finally { busy = false; }
      },
    }],
  });
  o.over.classList.add('ns-ask', 'is-form');
  o.win.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ai-reason]'); if (!b) return;
    reason = b.dataset.aiReason; haptic('select');
    o.win.querySelectorAll('[data-ai-reason]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    o.win.querySelector('.fb-state').innerHTML = '';
  });
  o.win.querySelector('[data-ai-reason]')?.focus();
  return o;
}

/** 대화 화면 위 줄(.nk-top)에 '이 대화 알리기'를 붙인다. 대화 화면은 차례마다 다시 그려지므로 그릴 때마다 다시 부른다 */
export const mountAiReportCorner = (root, getReport) => mountReportCorner(root, getReport, { bar: '.nk-top', label: '이 대화 알리기', open: openAiReportSheet });
