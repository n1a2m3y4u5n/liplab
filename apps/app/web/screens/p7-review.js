// P7 · 복습 (작업 REVIEW)
// 틀린 문제를 한 줄씩 모아 보여 준다: 무엇을 · 몇 번 틀렸는지 · 어디서 · 언제. 유형별로 나눠 보고, 골라서 숨기거나 지우고, 다시 풀면 '맞힌 것'으로 옮긴다.
// 보기: 남은 것 · 맞힌 것 · 숨긴 것. ?go=1 은 남은 듣기 문제를 이어서 푸는 화면(?k=문항 하나만), ?empty=1 은 비었을 때를 본다.
import { nHead, nButton, esc } from '../nd.js';
import { listenSpeed } from '../nd-listen.js';
import { say, stop as stopTts } from '../tts-play.js';
import { haptic, prefersReducedMotion } from '../motion.js';
import { createListenQuiz } from './p1-listen.js';
import { reviewStore, syncReview, TYPES, TYPE_NAME } from '../review-store.js';
import { migrateReview } from '../learn-store.js';

export const nd = true;
export const layout = 'sub'; // 메뉴가 있는 화면. 문제를 푸는 동안(?go=1)만 render 에서 'focus' 로 바꾼다

const HERE = '#/practice/review';
const store = () => reviewStore();
const VIEWS = [['open', '남은 것'], ['solved', '맞힌 것'], ['hidden', '숨긴 것']];
const SORTS = [['recent', '최근 틀린 순'], ['many', '많이 틀린 순']];
const REDO_HREF = { lips: '#/practice/lipread', speak: '#/practice/speak', talk: '#/practice/situation', play: '#/play' };
const GO_MAX = 10;

/** 여러 소리를 차례로 들려준다(소리 비교 화면들이 같이 쓴다). steps: [() => Promise], onStep(i): 지금 나오는 것(-1 이면 끝). 돌려주는 함수를 부르면 멈춘다 */
export function playSteps(steps, { onStep, onEnd, gap = 260 } = {}) {
  let dead = false;
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  (async () => {
    for (let i = 0; i < steps.length; i += 1) {
      if (dead) return;
      onStep?.(i);
      await steps[i]();
      if (dead) return;
      await wait(gap);
    }
    if (!dead) { dead = true; onStep?.(-1); onEnd?.(); }
  })();
  return () => { if (dead) return; dead = true; stopTts(); onStep?.(-1); onEnd?.(); };
}
/** 한 소리 들려주기. 소리를 못 내는 때(소리 끔·막힘)에도 그 길이만큼 기다려 글자 표시는 움직인다 */
export const sayStep = (text) => async () => {
  const r = await say(text, { rate: Number(listenSpeed()) || 1 });
  if (r && !r.played) await new Promise((ok) => { setTimeout(ok, Math.max(500, (r.duration || 0.7) * 1000)); });
};

/* ───────── 글 만들기 ───────── */
const DAY = 86_400_000;
const dayStart = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
/** 오늘 · 어제 · 12월 14일 (해가 다르면 2025년 12월 14일) */
export function dayText(t, now = Date.now()) {
  const diff = Math.round((dayStart(now) - dayStart(t)) / DAY);
  if (diff <= 0) return '오늘';
  if (diff === 1) return '어제';
  const d = new Date(t);
  const md = `${d.getMonth() + 1}월 ${d.getDate()}일`;
  return d.getFullYear() === new Date(now).getFullYear() ? md : `${d.getFullYear()}년 ${md}`;
}
/** 한 줄 설명. 남은 것: '3번 틀림 · 듣기 > 소리 구별 · 12월 14일' (여러 날에 걸치면 12월 10일부터) */
export function metaText(it, view, now = Date.now()) {
  const where = it.where || TYPE_NAME[it.type];
  if (view === 'solved') return `${it.wrong}번 틀렸다가 맞힘 · ${where} · ${dayText(it.statusAt, now)}`;
  if (view === 'hidden') return `${it.wrong}번 틀림 · ${where} · ${dayText(it.last, now)} · 숨김`;
  const since = dayStart(it.first) !== dayStart(it.last) ? `${dayText(it.first, now)}부터 ${dayText(it.last, now)}` : dayText(it.last, now);
  return `${it.wrong}번 틀림 · ${where} · ${since}`;
}

/** 다시 풀 수 있는 듣기 문항(보기가 둘 이상)이면 복습 문제로, 아니면 그 유형의 연습 화면으로 */
const canQuiz = (it) => it.type === 'listen' && it.options.length >= 2 && it.options.includes(it.item);
const redoHref = (it) => (canQuiz(it) ? `${HERE}?go=1&k=${encodeURIComponent(it.key)}` : (REDO_HREF[it.type] || '#/practice/listen'));

/** 같은 문항은 늘 같은 자리에 정답이 오지 않게, 문항 이름으로 정해 둔 순서로 섞는다 */
function shuffled(it) {
  let h = 0;
  for (const ch of it.key) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const o = [...it.options];
  return o.map((v, i) => [v, (h >>> (i * 3)) % 7 + i * 0.01]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
}
function quizFor(ctx) {
  const one = ctx.query.get('k');
  let rows = store().list({ status: 'open', sort: 'many' }).filter(canQuiz);
  if (one) rows = rows.filter((r) => r.key === one);
  rows = rows.slice(0, GO_MAX);
  return rows.length ? createListenQuiz({ kind: 'review', items: rows.map((r) => ({ answer: r.item, options: shuffled(r) })), exit: HERE, done: '#/practice/complete?from=review' }) : null;
}
let quiz = null;

/* ───────── 화면 ───────── */
const countText = (n) => (n > 99 ? '99+' : String(n));
const row = (it, st) => {
  const sel = st.selecting;
  const name = esc(it.item);
  return `<li class="nrev-row${sel && st.picked.has(it.key) ? ' is-picked' : ''}" data-key="${esc(it.key)}">
    ${sel ? `<label class="nrev-row__check"><input type="checkbox" data-pick="${esc(it.key)}"${st.picked.has(it.key) ? ' checked' : ''} /><span class="sr-only">${name} 고르기</span></label>` : ''}
    <div class="nrev-row__main"><p class="nrev-row__item">${name}</p><p class="nrev-row__meta">${esc(metaText(it, st.view))}</p></div>
    ${sel ? '' : `<div class="nrev-row__acts">
      ${st.view === 'open' ? `<a class="nrev-btn is-main" href="${esc(redoHref(it))}" aria-label="${name} 다시 풀기">다시 풀기</a>` : `<button type="button" class="nrev-btn" data-restore="${esc(it.key)}" aria-label="${name} ${st.view === 'solved' ? '되살리기' : '다시 꺼내기'}">${st.view === 'solved' ? '되살리기' : '다시 꺼내기'}</button>`}
      <button type="button" class="nrev-btn" data-del="${esc(it.key)}" aria-label="${name} 삭제">삭제</button></div>`}
  </li>`;
};

const emptyBody = (st, total) => {
  if (!total) {
    return `<section class="nrev-none"><p class="nrev-none__t">틀린 문제가 없어요</p><p class="nrev-none__s">연습하다 틀린 문제는 여기에 모여요.</p>${nButton({ label: '연습 바로 가기', kind: 'main', href: '#/practice', cls: 'nrev-none__go' })}</section>`;
  }
  const what = st.view === 'solved' ? '맞힌 것이 아직 없어요' : st.view === 'hidden' ? '숨긴 것이 없어요' : (st.type === 'all' ? '남은 문제가 없어요' : `${TYPE_NAME[st.type]}에는 남은 문제가 없어요`);
  return `<section class="nrev-none is-small"><p class="nrev-none__t">${what}</p>${st.view === 'open' ? nButton({ label: '연습 바로 가기', kind: 'plain', href: '#/practice', cls: 'nrev-none__go' }) : ''}</section>`;
};

function controls(st) {
  const sc = store().statusCounts();
  const tc = store().counts(st.view);
  return `<div class="nrev-ctrl">
    <div class="nrev-group" role="group" aria-label="보기">${VIEWS.map(([v, l]) => `<button type="button" class="nrev-chip" data-view="${v}" aria-pressed="${st.view === v}">${l} <span class="num">${countText(sc[v])}</span></button>`).join('')}</div>
    <div class="nrev-group is-types" role="group" aria-label="학습 유형">${[['all', '전체'], ...TYPES].map(([v, l]) => `<button type="button" class="nrev-chip" data-type="${v}" aria-pressed="${st.type === v}">${l} <span class="num">${countText(tc[v])}</span></button>`).join('')}</div>
    <div class="nrev-group" role="group" aria-label="정렬">${SORTS.map(([v, l]) => `<button type="button" class="nrev-chip" data-sort="${v}" aria-pressed="${st.sort === v}">${l}</button>`).join('')}</div>
    <div class="nrev-tidy"><div class="n-switchrow"><span class="n-switchrow__name">맞히면 맞힌 것으로 옮기기</span><button type="button" class="n-switch" role="switch" data-n-switch id="nrev-auto" aria-checked="${store().autoTidy()}" aria-label="맞히면 맞힌 것으로 옮기기"></button></div>
    <p class="nrev-tidy__s">다시 풀어 맞히면 이 목록에서 빠지고, 맞힌 것에서 30일 동안 볼 수 있어요.</p></div>
  </div>`;
}

function listBody(st) {
  const rows = store().list({ status: st.view, type: st.type, sort: st.sort });
  const all = store().statusCounts();
  const total = all.open + all.solved + all.hidden;
  if (!rows.length) return { html: emptyBody(st, total), rows };
  const quizzable = st.view === 'open' ? rows.filter(canQuiz).length : 0;
  const bar = st.selecting
    ? `<div class="nrev-bar"><p class="nrev-bar__n" role="status">${st.picked.size}개 골랐어요</p><button type="button" class="nrev-btn" data-allpick>${st.picked.size === rows.length ? '모두 풀기' : '모두 고르기'}</button><button type="button" class="nrev-btn" data-endpick>고르기 끝내기</button></div>`
    : `<div class="nrev-bar">${quizzable ? nButton({ label: `듣기 ${Math.min(quizzable, GO_MAX)}문제 복습 시작`, kind: 'main', href: `${HERE}?go=1`, cls: 'nrev-start' }) : ''}<button type="button" class="nrev-btn" data-startpick>여러 개 고르기</button></div>`;
  const acts = st.selecting && st.picked.size
    ? `<div class="nrev-actions" role="group" aria-label="고른 것 정리">${st.view === 'open' ? '<button type="button" class="nrev-btn" data-bulk="hidden">숨기기</button>' : `<button type="button" class="nrev-btn" data-bulk="open">${st.view === 'solved' ? '되살리기' : '다시 꺼내기'}</button>`}<button type="button" class="nrev-btn" data-bulk="deleted">삭제</button></div>`
    : '';
  return { html: `${bar}<ul class="nrev-list" aria-label="${VIEWS.find((v) => v[0] === st.view)[1]}">${rows.map((r) => row(r, st)).join('')}</ul>${acts}`, rows };
}

export function render(ctx) {
  migrateReview();
  if (ctx.query.get('go') === '1') {
    quiz = quizFor(ctx);
    if (quiz) {
      document.getElementById('app').dataset.layout = 'focus';
      return quiz.render(ctx);
    }
  } else quiz = null;
  const st0 = { view: 'open', type: 'all', sort: 'recent', selecting: false, picked: new Set() };
  const list = listBody(st0);
  void list;
  return `<div class="n-page nrev">${nHead({ title: '복습', back: '#/practice' })}
    <div class="nrev-wrap" id="nrev-wrap"></div>
    <div class="nrev-undo" id="nrev-undo" role="status" aria-live="polite" hidden></div></div>`;
}

export function mount(root, ctx) {
  if (root.querySelector('.lq')) return quiz.mount(root, ctx);
  // 길잡이 표에 이 화면의 메뉴가 없어서 여기서 '연습'을 켠다
  document.querySelectorAll('[data-tab="practice"]').forEach((el) => { el.classList.add('is-active'); el.setAttribute('aria-current', 'page'); });
  const wrap = root.querySelector('#nrev-wrap');
  const undoBox = root.querySelector('#nrev-undo');
  if (!wrap) return undefined;
  const st = { view: 'open', type: 'all', sort: 'recent', selecting: false, picked: new Set() };
  const empty = ctx.query.get('empty') === '1';
  const S = store();

  const paint = (focusSel) => {
    const keepScroll = window.scrollY;
    const { html } = empty ? { html: emptyBody(st, 0) } : listBody(st);
    const total = S.statusCounts();
    wrap.innerHTML = empty || !(total.open + total.solved + total.hidden)
      ? `<div class="nrev-main">${html}</div>`
      : `${controls(st)}<div class="nrev-main">${html}</div>`;
    window.scrollTo(0, keepScroll);
    if (focusSel) wrap.querySelector(focusSel)?.focus();
  };

  /* 되돌리기 알림(5초) */
  let undoTimer = 0; let undoSnap = null;
  const showUndo = (text, snap) => {
    clearTimeout(undoTimer);
    undoSnap = snap;
    undoBox.hidden = false;
    undoBox.innerHTML = `<span>${esc(text)}</span><button type="button" class="nrev-undo__btn" data-undo>되돌리기</button>`;
    undoTimer = setTimeout(hideUndo, 5000);
  };
  function hideUndo() { clearTimeout(undoTimer); undoSnap = null; undoBox.hidden = true; undoBox.innerHTML = ''; }

  const change = (keys, status, word) => {
    if (!keys.length) return;
    const snap = S.setStatus(keys, status);
    if (!snap.before.length) return;
    haptic('select');
    st.picked.clear(); st.selecting = false;
    paint();
    showUndo(`${snap.before.length === 1 ? '' : `${snap.before.length}개를 `}${word}`, snap);
  };

  const onClick = (e) => {
    const t = e.target;
    const btn = t.closest('button, a');
    if (!btn) return;
    if (btn.dataset.view) { st.view = btn.dataset.view; st.picked.clear(); st.selecting = false; paint(`[data-view="${st.view}"]`); return; }
    if (btn.dataset.type) { st.type = btn.dataset.type; st.picked.clear(); paint(`[data-type="${st.type}"]`); return; }
    if (btn.dataset.sort) { st.sort = btn.dataset.sort; paint(`[data-sort="${st.sort}"]`); return; }
    if (btn.hasAttribute('data-startpick')) { st.selecting = true; paint('[data-endpick]'); return; }
    if (btn.hasAttribute('data-endpick')) { st.selecting = false; st.picked.clear(); paint('[data-startpick]'); return; }
    if (btn.hasAttribute('data-allpick')) {
      const rows = S.list({ status: st.view, type: st.type, sort: st.sort });
      if (st.picked.size === rows.length) st.picked.clear(); else rows.forEach((r) => st.picked.add(r.key));
      paint('[data-allpick]'); return;
    }
    if (btn.dataset.del) { const it = S.get(btn.dataset.del); change([btn.dataset.del], 'deleted', `${it?.item ?? ''} 삭제했어요`.trim()); return; }
    if (btn.dataset.restore) { const it = S.get(btn.dataset.restore); change([btn.dataset.restore], 'open', `${it?.item ?? ''} 목록으로 돌렸어요`.trim()); return; }
    if (btn.dataset.bulk) {
      const keys = [...st.picked];
      const word = { hidden: '숨겼어요', deleted: '삭제했어요', open: '목록으로 돌렸어요' }[btn.dataset.bulk];
      change(keys, btn.dataset.bulk, word); return;
    }
    if (btn.hasAttribute('data-undo')) {
      if (undoSnap && S.undo(undoSnap)) { haptic('select'); paint(); }
      hideUndo();
    }
  };
  const onChange = (e) => {
    const c = e.target.closest('input[data-pick]');
    if (!c) return;
    if (c.checked) st.picked.add(c.dataset.pick); else st.picked.delete(c.dataset.pick);
    const keep = c.dataset.pick;
    paint(`input[data-pick="${CSS.escape(keep)}"]`);
  };
  const onSwitch = (e) => { if (e.detail?.id === 'nrev-auto') S.setAutoTidy(e.detail.on); };

  /* 줄 밀어서 지우기 / 길게 눌러 고르기 (손가락·펜. 마우스는 삭제 단추를 쓴다) */
  let drag = null;
  const rm = prefersReducedMotion?.() ?? false;
  const onDown = (e) => {
    if (e.pointerType === 'mouse' || st.selecting) return;
    const li = e.target.closest('.nrev-row');
    if (!li || e.target.closest('a, button')) return;
    drag = { li, x: e.clientX, y: e.clientY, dx: 0, moved: false, long: 0 };
    drag.long = setTimeout(() => {
      if (!drag || drag.moved) return;
      const key = drag.li.dataset.key; drag = null;
      st.selecting = true; st.picked.add(key); haptic('select'); paint('[data-endpick]');
    }, 520);
  };
  const onMove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { clearTimeout(drag.long); drag = null; return; }
    if (Math.abs(dx) > 8) { drag.moved = true; clearTimeout(drag.long); }
    if (drag.moved) { drag.dx = Math.min(0, dx); if (!rm) drag.li.style.transform = `translateX(${drag.dx}px)`; }
  };
  const onUp = () => {
    if (!drag) return;
    clearTimeout(drag.long);
    const { li, dx } = drag; drag = null;
    li.style.transform = '';
    if (dx < -96) { const it = S.get(li.dataset.key); change([li.dataset.key], 'deleted', `${it?.item ?? ''} 삭제했어요`.trim()); }
  };
  const onCancel = () => { if (drag) { clearTimeout(drag.long); drag.li.style.transform = ''; drag = null; } };

  wrap.addEventListener('click', onClick);
  root.addEventListener('click', onClick);
  wrap.addEventListener('change', onChange);
  root.addEventListener('n-switch', onSwitch);
  wrap.addEventListener('pointerdown', onDown);
  wrap.addEventListener('pointermove', onMove);
  wrap.addEventListener('pointerup', onUp);
  wrap.addEventListener('pointercancel', onCancel);
  const off = S.subscribe(() => { if (!st.selecting) paint(); });
  paint();
  // 로그인했으면 다른 기기의 삭제·숨김·맞힘을 받아 와 합친다
  syncReview().then((r) => { if (r === 'ok' && !st.selecting) paint(); });
  return () => {
    clearTimeout(undoTimer); off();
    wrap.removeEventListener('click', onClick); root.removeEventListener('click', onClick); wrap.removeEventListener('change', onChange);
    root.removeEventListener('n-switch', onSwitch);
    wrap.removeEventListener('pointerdown', onDown); wrap.removeEventListener('pointermove', onMove);
    wrap.removeEventListener('pointerup', onUp); wrap.removeEventListener('pointercancel', onCancel);
  };
}
