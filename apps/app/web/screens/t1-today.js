// T1 · 오늘 (피그마 '오늘' 페이지 확정 화면)
// 오늘 연습 하나를 크게, 옆에 더 하고 싶을 때 네 줄, 아래에 이번 주와 소리 지도 선명도.
// 상황: 보통 · 기록이 없을 때(?state=empty) · 인터넷이 끊겼을 때(?state=offline) · 오늘 연습을 마쳤을 때(?state=done)
import { nHead, nButton, nWeek, nSoundWave, nIcon, esc } from '../nd.js';
import { reviewStore, redoHref, dayText } from '../review-store.js';
import { cachedNotices, fetchNotices, readIds, markRead, FRESH_SHOWN } from '../notices-store.js';
import { USER, TODAY } from '../data.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { applyLearning, sessionToday, migrateReview } from '../learn-store.js';
import { startHref, severeStep, eyesFirst, todayPair } from '../learner.js';
import { vibrationFor } from '../nd-listen.js';
import { hapticPattern } from '../motion.js';
import { isExhibit } from '../exhibit.js';
import { feedbackBox, mountFeedbackBox } from '../feedback-ui.js';

export const nd = true;

const lineOf = (pair) => (isExhibit() || !pair || pair.set.length <= 2 ? '비슷하게 들리는 두 소리를 골라요.' : '비슷하게 들리는 소리를 골라요.');
/** 오늘 연습의 이름: 짝의 소리들(ㅅ·ㅈ 듣기). 짝이 없으면 '듣기 연습' */
const titleOf = (pair) => (isExhibit() ? 'ㅅ과 ㅈ 듣기' : pair ? `${pair.set.slice(0, 3).join('·')} 듣기` : '듣기 연습');

/**
 * 오늘 연습의 초점(청력 정보·기록, learner.js). 'eyes': 입 모양 보기·대화 카드를 먼저(듣기가 어려울 때),
 * 'severe': 고도 시작 경로의 큰 차이 짝, null: 늘 하던 대로. 마친 날·인터넷 없는 날은 늘 하던 화면.
 */
function focusOf(state) {
  if (state === 'offline' || state === 'done') return null;
  if (eyesFirst()) return { kind: 'eyes' };
  const step = severeStep();
  return step ? { kind: 'severe', step } : null;
}


// 이름은 보이는 글자에서 나온다(보이는 글자와 이름이 어긋나지 않게). 소리 모양·자모 이름표는 그림이라 읽지 않는다
const soundRow = (syl, tone, shown = syl) => `<button type="button" class="nt-sound${[...shown].length > 3 ? ' is-word' : ''}" data-syl="${esc(syl)}"><span class="nt-sound__syl n-t-practice">${esc(shown)}</span><span class="sr-only"> 듣기</span>${nSoundWave({ syl, tone, names: shown === syl, label: `${shown} 소리 모양` }).replace(/ role="img" aria-label="[^"]*"/, ' aria-hidden="true"')}</button>`;


/* ───────── 공지사항 상자 · 약한 부분 바로 복습 상자 ───────── */
/** 공지: 최신 몇 개의 제목(안 읽은 것은 '새 공지' 글자와 점), 눌러서 그 자리에서 펼침. 지난 공지는 상자 안에서 더 보기 */
function noticeItem(n, read, open) {
  const id = `nt-n-${n.id.replace(/[^A-Za-z0-9_-]/g, '')}`;
  const fresh = !read.has(n.id);
  return `<li class="nt-notice-item"><button type="button" class="nt-notice-q" data-notice="${esc(n.id)}" aria-expanded="${open}" aria-controls="${id}">${fresh ? '<span class="nt-new" aria-hidden="true"></span><span class="sr-only">새 공지 </span>' : ''}<span class="nt-notice-q__t">${n.important ? '<span class="nt-imp">중요</span>' : ''}${esc(n.title)}</span><span class="nt-notice-q__d num">${esc(dayText(Date.parse(n.publishedAt) || Date.now()))}</span>${nIcon('more', { cls: 'nt-notice-q__more' })}</button><p class="nt-notice-a" id="${id}"${open ? '' : ' hidden'}>${esc(n.body)}</p></li>`;
}
function noticeBox(items, opened = new Set(), showOld = false) {
  if (!items.length) return '';
  const read = readIds();
  const head = items.slice(0, FRESH_SHOWN); const old = items.slice(FRESH_SHOWN);
  return `<h2 class="n-t-card">공지사항</h2><ul class="nt-notice-list">${head.map((n) => noticeItem(n, read, opened.has(n.id))).join('')}${showOld ? old.map((n) => noticeItem(n, read, opened.has(n.id))).join('') : ''}</ul>${old.length ? `<button type="button" class="nt-more-btn" data-oldnotices aria-expanded="${showOld}">${showOld ? '지난 공지 접기' : `지난 공지 ${old.length}개 보기`}</button>` : ''}`;
}
/** 약한 부분: 틀린 횟수가 많은 것부터 3개(문항 · 몇 번 틀림), 누르면 그 문항 다시 풀기. 없으면 오늘의 기본 연습 한 줄 */
function weakBox(title) {
  const rows = reviewStore().list({ status: 'open', sort: 'many' }).slice(0, 3);
  if (!rows.length) return `<h2 class="n-t-card">바로 복습</h2><ul class="nt-weak-list"><li><a class="nt-weak-row" href="${esc(startHref())}"><span class="nt-weak-row__item">오늘의 학습 · ${esc(title)}</span>${nIcon('more', { cls: 'nt-weak-row__more' })}</a></li></ul>`;
  return `<h2 class="n-t-card">약한 부분 바로 복습</h2><ul class="nt-weak-list">${rows.map((r) => `<li><a class="nt-weak-row" href="${esc(redoHref(r))}" aria-label="${esc(`${r.item} ${r.wrong}번 틀림, 다시 풀기`)}"><span class="nt-weak-row__item">${esc(r.item)}</span><span class="nt-weak-row__n num">${r.wrong}번 틀림</span>${nIcon('more', { cls: 'nt-weak-row__more' })}</a></li>`).join('')}</ul><a class="nt-more-btn" href="#/practice/review">복습 전체 보기</a>`;
}
let noticeNow = null;
let shownNotices = []; // 이 화면에서 펼친 공지·지난 공지 보기 상태

function body(state) {
  const done = state === 'done' ? (sessionToday('listen') ?? { count: 0, wrong: 0 }) : null;
  const empty = state === 'empty';
  const days = empty ? USER.week.map((d) => ({ ...d, state: d.state === 'done' ? 'none' : d.state })) : USER.week;
  const count = empty ? 0 : USER.weekDays;
  const focus = focusOf(state);
  const start = state === 'offline'
    ? nButton({ label: '인터넷이 연결되면 시작해요', kind: 'main', block: true, disabled: true })
    : focus?.kind === 'eyes'
      ? `${nButton({ label: '입 모양 보기 3분 시작', kind: 'main', block: true, href: '#/practice/lipread' })}${nButton({ label: '대화 카드 꺼내기', kind: 'white', block: true, href: '#/cards' })}`
      : nButton({ label: done ? '한 번 더 연습' : '오늘의 학습', kind: done ? 'white' : 'main', block: true, href: startHref() });
  // 고도 경로: 짝의 보기마다 첫 소리(진짜 소리 모양), 눌러 들으면 진동도 함께
  // 오늘 짝: 고도 경로의 짝 또는 내 기록으로 추천한 짝(시작점·청력 정보·최근 답이 반영된다)
  const today = focus?.kind === 'eyes' ? null : todayPair();
  const sev = focus?.kind === 'severe' ? focus.step : null;
  const sounds = isExhibit() && !sev ? `${soundRow(TODAY.pair[0], 'blue')}${soundRow(TODAY.pair[1], 'point')}` : today
    ? today.pair.set.slice(0, 3).map((o, i) => { const it = today.pair.items.find((x) => x.answer === o); return it ? soundRow(it.play, i ? 'point' : 'blue', o) : ''; }).join('')
    : '';
  const head = focus?.kind === 'eyes' ? ['입 모양 보기부터', '오늘은 눈으로 먼저 연습해요. 소리 알아차리기는 연습 탭에 있어요.'] : sev?.card ?? null;

  return `<div class="n-page nt-page" data-state="${state}">
    <div class="nt-top">
      ${nHead({ title: '오늘', me: true })}
      ${state === 'offline' ? `<div class="nt-notice" role="status">${nIcon('alert')}<span>인터넷이 끊겼어요</span><button type="button" id="nt-retry">다시 연결</button></div>` : ''}
    </div>
    <section class="n-card nt-today" aria-label="오늘 연습">
      <div class="nt-today__head">
        <div class="nt-today__text"><h2 class="n-t-card">${done ? '오늘 연습을 마쳤어요' : head ? esc(head[0]) : esc(titleOf(today?.pair))}</h2><p class="n-t-body n-c-sub">${done ? `${done.count}문제 중 ${done.count - done.wrong}문제를 맞혔어요.` : head ? esc(head[1]) : lineOf(today?.pair)}</p></div>
        ${done ? `<span class="nt-today__done" aria-hidden="true">${nIcon('check')}</span>` : ''}
      </div>
      ${focus?.kind === 'eyes' || !sounds ? '' : `<div class="nt-today__sounds">${sounds}</div>`}
      ${start}
    </section>
    <div class="nt-side">
      <section class="nt-box nt-notices" aria-label="공지사항"${cachedNotices().length ? '' : ' hidden'}>${noticeBox(cachedNotices(), noticeNow?.opened, noticeNow?.old)}</section>
      ${feedbackBox()}
      <section class="nt-box nt-weak" aria-label="약한 부분 바로 복습">${weakBox(titleOf(today?.pair))}</section>
    </div>
    <section class="nt-week"><div class="nt-line"><h2 class="n-t-body-b">이번 주에 ${count}일 했어요</h2><span class="n-t-sub n-c-sub">${count >= USER.goalDays ? '목표를 채웠어요' : `목표 ${USER.goalDays}일`}</span></div>${nWeek(days)}</section>
  </div>`;
}

function stateOf(ctx) {
  const q = ctx?.query?.get('state');
  if (['empty', 'offline', 'done'].includes(q)) return q;
  if (navigator.onLine === false) return 'offline';
  return sessionToday('listen') ? 'done' : 'normal';
}

export function render(ctx) {
  migrateReview();
  applyLearning();
  return body(stateOf(ctx));
}

export function mount(root, ctx) {
  shownNotices = cachedNotices();
  preload(isExhibit() && !severeStep() ? [...TODAY.pair] : (todayPair()?.pair.items.map((x) => x.play) ?? []));
  const onClick = (e) => {
    const row = e.target.closest('.nt-sound');
    if (row) {
      const vib = severeStep() ? vibrationFor(row.dataset.syl) : null;
      say(row.dataset.syl, { onStart: () => { if (vib?.length) hapticPattern(vib); } });
      return;
    }
    if (e.target.closest('#nt-retry')) { redraw(); return; }
    const q = e.target.closest('[data-notice]');
    if (q) { // 공지: 그 자리에서 펼치고 접는다(새 화면 없음). 펼치면 읽음
      const on = q.getAttribute('aria-expanded') !== 'true';
      q.setAttribute('aria-expanded', String(on));
      const panel = document.getElementById(q.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
      (noticeNow ||= { opened: new Set(), old: false });
      if (on) { noticeNow.opened.add(q.dataset.notice); markRead(q.dataset.notice); q.querySelectorAll('.nt-new, :scope > .sr-only').forEach((x) => x.remove()); } else noticeNow.opened.delete(q.dataset.notice);
      return;
    }
    if (e.target.closest('[data-oldnotices]')) { (noticeNow ||= { opened: new Set(), old: false }).old = !noticeNow.old; paintNotices(); root.querySelector('[data-oldnotices]')?.focus(); }
  };
  const redraw = () => { root.innerHTML = body(stateOf(ctx)); };
  const paintNotices = (items = cachedNotices()) => {
    const box = root.querySelector('.nt-notices'); if (!box) return;
    box.hidden = !items.length;
    box.innerHTML = noticeBox(items, noticeNow?.opened, noticeNow?.old);
  };
  // 공지는 화면이 열릴 때 서버에서 새로 받는다(서버가 5분 캐시, 안 되면 기기에 있던 것)
  let alive = true;
  fetchNotices().then((r) => { if (alive && r.fresh && JSON.stringify(r.items) !== JSON.stringify(shownNotices)) { shownNotices = r.items; paintNotices(r.items); } });
  const offFeedback = mountFeedbackBox(root); // 베타 동안 오늘 탭 의견 칸
  root.addEventListener('click', onClick);
  window.addEventListener('online', redraw);
  window.addEventListener('offline', redraw);
  return () => {
    offFeedback();
    root.removeEventListener('click', onClick);
    window.removeEventListener('online', redraw);
    window.removeEventListener('offline', redraw);
    alive = false;
    stopTts();
  };
}
