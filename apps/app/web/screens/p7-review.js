// P7 · 복습 (작업 REVIEW)
// 틀린 문제를 한 줄씩 모아 보여 준다: 무엇을 · 몇 번 틀렸는지 · 어디서 · 언제. 유형별로 나눠 보고, 골라서 숨기거나 지우고, 다시 풀면 '맞힌 것'으로 옮긴다.
// 보기: 남은 것 · 맞힌 것 · 숨긴 것. ?go=1 은 남은 듣기 문제를 이어서 푸는 화면(?k=문항 하나만), ?empty=1 은 비었을 때를 본다.
// 12-15: '어려웠던 말'(옛 #/records/hard-words)을 여기로 합쳤다. 같은 말은 한 줄·틀린 횟수로, 위 듣기 칸에서 듣기 창과 같은 물결로 다시 듣는다.
import { nHead, nButton, nEmpty, esc } from '../nd.js';
import { listenSpeed, nPlayer, bindPlayer } from '../nd-listen.js';
import { say, stop as stopTts } from '../tts-play.js';
import { haptic, reducedMotion } from '../motion.js';
import { createListenQuiz } from './p1-listen.js';
import { reviewStore, syncReview, whereText, canQuiz, redoHref, dayText, dayStart, TYPES, TYPE_NAME } from '../review-store.js';
import { migrateReview } from '../learn-store.js';

export const nd = true;
export const layout = 'sub'; // 메뉴가 있는 화면. 문제를 푸는 동안(?go=1)만 render 에서 'focus' 로 바꾼다

const HERE = '#/practice/review';
const store = () => reviewStore();
const VIEWS = [['open', '남은 것'], ['solved', '맞힌 것'], ['hidden', '숨긴 것']];
const SORTS = [['recent', '최근 틀린 순'], ['many', '많이 틀린 순']];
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
/** 한 줄 설명. 남은 것: '3번 틀림 · 듣기 > 소리 구별 · 12월 14일' (여러 날에 걸치면 12월 10일부터) */
export function metaText(it, view, now = Date.now()) {
  const where = whereText(it);
  if (view === 'solved') return `${it.wrong}번 틀렸다가 맞힘 · ${where} · ${dayText(it.statusAt, now)}`;
  if (view === 'hidden') return `${it.wrong}번 틀림 · ${where} · ${dayText(it.last, now)} · 숨김`;
  const since = dayStart(it.first) !== dayStart(it.last) ? `${dayText(it.first, now)} ~ ${dayText(it.last, now)}` : dayText(it.last, now);
  return `${it.wrong}번 틀림 · ${where} · ${since}`;
}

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
/** 받침이 있으면 '으로', 없거나 ㄹ 받침이면 '로' */
const ro = (w) => { const c = String(w).trim().slice(-1).codePointAt(0) - 0xac00; const end = c >= 0 && c <= 11171 ? c % 28 : 0; return `${w}${end && end !== 8 ? '으로' : '로'}`; };
/** 듣기 칸 아래 한 줄: '바지·파도로 들었어요 · 2번 틀림' */
export function hearLine(it) {
  const others = (it.options || []).filter((o) => o && o !== it.item);
  const how = others.length ? `${ro(others.join('·'))} ${it.type === 'lips' ? '봤어요' : '들었어요'} · ` : '';
  return `${how}${it.wrong}번 틀림`;
}
const hearHtml = (it) => `<div class="nrev-hear__say"><p class="nrev-hear__word" id="nrev-hear-word">${esc(it?.item ?? '')}</p><p class="nrev-hear__line" id="nrev-hear-line">${esc(it ? hearLine(it) : '')}</p></div>
  ${nPlayer({ id: 'nrev-player', syl: it?.item ?? '' })}`;
const row = (it, st) => {
  const sel = st.selecting;
  const name = esc(it.item);
  return `<li class="nrev-row${sel && st.picked.has(it.key) ? ' is-picked' : ''}${!sel && st.hear === it.key ? ' is-now' : ''}" data-key="${esc(it.key)}">
    ${sel ? `<label class="nrev-row__check"><input type="checkbox" data-pick="${esc(it.key)}"${st.picked.has(it.key) ? ' checked' : ''} /><span class="sr-only">${name} 고르기</span></label>` : ''}
    <div class="nrev-row__main"><p class="nrev-row__item">${name}</p><p class="nrev-row__meta">${esc(metaText(it, st.view))}</p></div>
    ${sel ? '' : `<div class="nrev-row__acts">
      <button type="button" class="nrev-btn" data-hear="${esc(it.key)}" aria-label="${name} 듣기"${st.hear === it.key ? ' aria-pressed="true"' : ''}>듣기</button>
      ${st.view === 'open' ? `<a class="nrev-btn is-main" href="${esc(redoHref(it))}" aria-label="${name} 다시 풀기">다시 풀기</a>` : `<button type="button" class="nrev-btn" data-restore="${esc(it.key)}" aria-label="${name} ${st.view === 'solved' ? '되살리기' : '다시 꺼내기'}">${st.view === 'solved' ? '되살리기' : '다시 꺼내기'}</button>`}
      <button type="button" class="nrev-btn" data-del="${esc(it.key)}" aria-label="${name} 삭제">삭제</button></div>`}
  </li>`;
};

const emptyBody = (st, total) => {
  if (!total) {
    return nEmpty({ title: '틀린 문제가 없어요', subHtml: '연습하다 틀린 문제는 여기에 모여요.', action: nButton({ label: '연습 바로 가기', kind: 'main', href: '#/practice' }) });
  }
  const what = st.view === 'solved' ? '맞힌 것이 아직 없어요' : st.view === 'hidden' ? '숨긴 것이 없어요' : (st.type === 'all' ? '남은 문제가 없어요' : `${TYPE_NAME[st.type]}에는 남은 문제가 없어요`);
  return nEmpty({ title: what, small: true, action: st.view === 'open' ? nButton({ label: '연습 바로 가기', kind: 'plain', href: '#/practice' }) : '' });
};

function controls(st) {
  const sc = store().statusCounts();
  const tc = store().counts(st.view);
  return `<div class="nrev-ctrl">
    <div class="nrev-group" role="group" aria-label="보기"><span class="nrev-group__t" aria-hidden="true">보기</span>${VIEWS.map(([v, l]) => `<button type="button" class="nrev-chip" data-view="${v}" aria-pressed="${st.view === v}">${l} <span class="num">${countText(sc[v])}</span></button>`).join('')}</div>
    <div class="nrev-group is-types" role="group" aria-label="학습 유형"><span class="nrev-group__t" aria-hidden="true">유형</span>${[['all', '전체'], ...TYPES].map(([v, l]) => `<button type="button" class="nrev-chip" data-type="${v}" aria-pressed="${st.type === v}">${l} <span class="num">${countText(tc[v])}</span></button>`).join('')}</div>
    <div class="nrev-group" role="group" aria-label="정렬"><span class="nrev-group__t" aria-hidden="true">정렬</span>${SORTS.map(([v, l]) => `<button type="button" class="nrev-chip" data-sort="${v}" aria-pressed="${st.sort === v}">${l}</button>`).join('')}</div>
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
    ? `<div class="nrev-bar is-pick"><p class="nrev-bar__n" role="status">${st.picked.size}개 골랐어요</p><button type="button" class="nrev-btn" data-allpick>${st.picked.size === rows.length ? '모두 풀기' : '모두 고르기'}</button><button type="button" class="nrev-btn" data-endpick>고르기 끝내기</button></div>`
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
    <div class="nrev-wrap" id="nrev-wrap"></div></div>`;
}

export function mount(root, ctx) {
  if (root.querySelector('.lq')) return quiz.mount(root, ctx);
  // 길잡이 표에 이 화면의 메뉴가 없어서 여기서 '연습'을 켠다
  document.querySelectorAll('[data-tab="practice"]').forEach((el) => { el.classList.add('is-active'); el.setAttribute('aria-current', 'page'); });
  const wrap = root.querySelector('#nrev-wrap');
  // 되돌리기 알림은 화면 위에 떠 있어야 하므로(옮겨 다니는 쪽 틀 바깥) 겹침 층에 붙인다
  const undoBox = document.createElement('div');
  undoBox.className = 'nrev-undo'; undoBox.setAttribute('role', 'status'); undoBox.setAttribute('aria-live', 'polite'); undoBox.hidden = true;
  (document.getElementById('overlay-root') ?? document.body).appendChild(undoBox);
  if (!wrap) return undefined;
  const st = { view: 'open', type: 'all', sort: 'recent', selecting: false, picked: new Set(), hear: null };
  const empty = ctx.query.get('empty') === '1';
  const S = store();

  /* 듣기 칸: 목록을 다시 그려도 그대로 두고(재생이 끊기지 않게) 자리만 맨 앞에 둔다 */
  const hearBox = document.createElement('section');
  hearBox.className = 'nrev-hear'; hearBox.setAttribute('aria-label', '고른 말 다시 듣기'); hearBox.hidden = true;
  const hearIt = () => (st.hear ? S.get(st.hear) : null);
  hearBox.innerHTML = hearHtml(null);
  const player = bindPlayer(hearBox.querySelector('#nrev-player'), { text: () => hearIt()?.item ?? '' });
  const setHear = (key) => {
    const changed = key !== st.hear;
    st.hear = key;
    const it = hearIt();
    hearBox.hidden = !it;
    if (!it || !changed) return;
    player.stop();
    hearBox.querySelector('#nrev-hear-word').textContent = it.item;
    hearBox.querySelector('#nrev-hear-line').textContent = hearLine(it);
    player.setSound(it.item);
  };

  const paint = (focusSel) => {
    const keepScroll = window.scrollY;
    const { html, rows } = empty ? { html: emptyBody(st, 0), rows: [] } : listBody(st);
    // 고른 말이 이 목록에 없으면 첫 줄을 듣기 칸에(맞힌 것·숨긴 것 보기에서도 들을 수 있다)
    if (!rows.some((r) => r.key === st.hear)) { setHear(rows[0]?.key ?? null); if (rows.length) return paint(focusSel); } else if (hearIt()) hearBox.querySelector('#nrev-hear-line').textContent = hearLine(hearIt());
    const total = S.statusCounts();
    wrap.innerHTML = empty || !(total.open + total.solved + total.hidden)
      ? `<div class="nrev-main">${html}</div>`
      : `${controls(st)}<div class="nrev-main">${html}</div>`;
    wrap.prepend(hearBox);
    wrap.classList.toggle('has-hear', !hearBox.hidden);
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
    if (btn.dataset.hear) { haptic('select'); setHear(btn.dataset.hear); paint(`[data-hear="${CSS.escape(btn.dataset.hear)}"]`); player.play(); return; }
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
  const rm = reducedMotion();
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
  undoBox.addEventListener('click', onClick);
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
    clearTimeout(undoTimer); off(); undoBox.remove(); player.destroy();
    wrap.removeEventListener('click', onClick); undoBox.removeEventListener('click', onClick); wrap.removeEventListener('change', onChange);
    root.removeEventListener('n-switch', onSwitch);
    wrap.removeEventListener('pointerdown', onDown); wrap.removeEventListener('pointermove', onMove);
    wrap.removeEventListener('pointerup', onUp); wrap.removeEventListener('pointercancel', onCancel);
  };
}
