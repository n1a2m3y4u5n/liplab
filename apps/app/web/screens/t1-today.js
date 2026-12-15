// T1 · 오늘 (피그마 '오늘' 페이지 확정 화면)
// 오늘 연습 하나를 크게, 옆에 더 하고 싶을 때 네 줄, 아래에 이번 주와 소리 지도 선명도.
// 상황: 보통 · 기록이 없을 때(?state=empty) · 인터넷이 끊겼을 때(?state=offline) · 오늘 연습을 마쳤을 때(?state=done)
import { nHead, nButton, nWeek, nSoundWave, nIcon, esc, openRead } from '../nd.js';
import { reviewStore, redoHref, dayText } from '../review-store.js';
import { cachedNotices, fetchNotices, readIds, markRead, noticeDate, noticeBodyHtml, noticeImageUrl } from '../notices-store.js';
import { USER, TODAY } from '../data.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { applyLearning, sessionToday, migrateReview } from '../learn-store.js';
import { startHref, severeStep, eyesFirst, todayPair } from '../learner.js';
import { vibrationFor } from '../nd-listen.js';
import { hapticPattern } from '../motion.js';
import { isExhibit } from '../exhibit.js';
import { toast } from '../components.js';
import { feedbackBox, mountFeedbackBox } from '../feedback-ui.js';
import authClient from '../auth-client.js';
import { listTickets } from '../support-client.js';
import { hasNewAnswer } from '../feedback-store.js';
import { todayBoard } from '../today-rank.js';
import { serverRank, fetchBoard, flushRounds, RANK_EVENT } from '../rank-server.js';
import { firstDay, beforeCount } from '../today-week.js';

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
/** 공지: 상자엔 맨 위 공지 1개만(중요한 공지가 있으면 그것). 한 줄 = 중요 꼬리표·새 공지 점 + 제목 + 번호·게시일.
 *  누르면 크게 읽는 창(nd.js openRead: 폰은 아래에서 올라오는 판, 태블릿·PC는 가운데 넓은 창)에 번호·게시일·제목·본문·사진.
 *  여러 개면 '공지 n개 모두 보기' → 같은 창 모양의 목록. 목록에서 연 공지를 닫으면 목록으로 돌아온다. 새 화면 없음. */
const sortNotices = (items) => [...items.filter((n) => n.important), ...items.filter((n) => !n.important)];
function noticeItem(n, read) {
  const fresh = !read.has(n.id);
  const tags = `${n.important ? '<span class="nt-imp">중요</span>' : ''}${fresh ? '<span class="nt-newtag"><span class="nt-new" aria-hidden="true"></span>새 공지</span>' : ''}`;
  const no = n.number ? `<span class="sr-only">공지 </span>#${n.number} · ` : '';
  return `<li class="nt-notice-item${n.important ? ' is-imp' : ''}"><button type="button" class="nt-notice-q" data-notice="${esc(n.id)}" aria-haspopup="dialog"><span class="nt-notice-q__t">${tags}<span>${esc(n.title)}</span></span><span class="nt-notice-q__d num">${no}${esc(dayText(Date.parse(n.publishedAt) || Date.now()))}</span>${nIcon('more', { cls: 'nt-notice-q__more' })}</button></li>`;
}
/** first: 뼈대 자리를 채울 때. 한 줄(맨 위 공지)만 넣고 '모두 보기' 단추는 다음에 열 때부터(늘어나면 아래가 밀린다) */
function noticeBox(items, { first = false } = {}) {
  if (!items.length) return '';
  const read = readIds(); const list = sortNotices(items);
  return `<h2 class="n-t-card">공지사항</h2><ul class="nt-notice-list">${noticeItem(list[0], read)}</ul>${list.length > 1 && !first ? `<button type="button" class="n-btn is-block" data-allnotices aria-haspopup="dialog">공지 ${list.length}개 모두 보기</button>` : ''}`;
}
/** 받아 둔 공지가 없을 때의 뼈대: 안 읽은 공지 한 줄과 같은 짜임(같은 클래스·비슷한 길이의 글)을 보이지 않는 글자와 회색 막대로 그린다.
 *  누를 수 없고 읽히지 않는다(inert·aria-hidden). 움직이는 반짝임은 없다 */
function noticeSkel() {
  const row = noticeItem({ id: 'skel', number: 1, title: '공지를 불러오는 중', important: false, publishedAt: new Date(Date.now() - 10 * 86400e3).toISOString(), images: [] }, new Set())
    .replace('<li class="nt-notice-item"', '<li class="nt-notice-item is-skel" inert aria-hidden="true"')
    .replace(/ data-notice="[^"]*"/, '').replace(' aria-haspopup="dialog"', ' tabindex="-1"');
  return `<h2 class="n-t-card">공지사항</h2><ul class="nt-notice-list">${row}</ul><p class="sr-only">공지를 불러오고 있어요</p>`;
}
const closeX =`<button type="button" class="n-win__close nt-read__x" data-close aria-label="닫기">${nIcon('close')}</button>`;
/** 공지 하나를 크게: 맨 위 중요·번호·게시일, 큰 제목, 문단 본문(주소는 안전한 링크), 사진(폭에 맞춤, 대체 글) */
function noticeWin(n) {
  const id = `nt-read-${Date.now()}`;
  const day = noticeDate(n.publishedAt);
  const meta = `${n.important ? '<span class="nt-imp">중요</span>' : ''}${n.number ? `<span class="nt-read__no num">공지 #${n.number}</span>` : ''}${day ? `<time class="nt-read__day num" datetime="${esc(n.publishedAt)}">${esc(day)}</time>` : ''}`;
  const pics = (n.images || []).map((im) => {
    const src = noticeImageUrl(im.src); if (!src) return '';
    const wh = im.w && im.h ? ` width="${im.w}" height="${im.h}"` : '';
    return `<figure class="nt-read__fig"><img src="${esc(src)}" alt="${esc(im.alt)}"${wh} loading="lazy" decoding="async"></figure>`;
  }).join('');
  return `<section class="n-win nt-read" role="dialog" aria-modal="true" aria-labelledby="${id}" tabindex="-1"><div class="nt-read__bar"><p class="nt-read__meta">${meta}</p>${closeX}</div><div class="nt-read__body"><h2 class="nt-read__title" id="${id}">${esc(n.title)}</h2><div class="nt-read__text">${noticeBodyHtml(n.body)}</div>${pics ? `<div class="nt-read__pics">${pics}</div>` : ''}</div></section>`;
}
function noticeListWin(items) {
  const read = readIds();
  return `<section class="n-win nt-read is-list" role="dialog" aria-modal="true" aria-labelledby="nt-all-t" tabindex="-1"><div class="nt-read__bar"><h2 class="n-t-card" id="nt-all-t">공지사항 ${items.length}개</h2>${closeX}</div><div class="nt-read__body"><ul class="nt-notice-list">${sortNotices(items).map((n) => noticeItem(n, read)).join('')}</ul></div></section>`;
}
/** 사진을 못 불러오면 그 자리에 한 줄(대체 글은 그대로 읽히게) */
function watchImages(win) {
  win.querySelectorAll('.nt-read__fig img').forEach((img) => {
    const fail = () => {
      const fig = img.closest('.nt-read__fig'); if (!fig) return;
      fig.classList.add('is-fail');
      fig.innerHTML = `<p class="nt-read__fail">${nIcon('alert')}<span>사진을 불러오지 못했어요. ${esc(img.alt)}</span></p>`;
    };
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) fail(); else img.addEventListener('error', fail, { once: true });
  });
}
/** 약한 부분: 틀린 횟수가 많은 것부터 3개(문항 · 몇 번 틀림), 누르면 그 문항 다시 풀기. 없으면 오늘의 기본 연습 한 줄 */
function weakBox(title) {
  const rows = reviewStore().list({ status: 'open', sort: 'many' }).slice(0, 3);
  if (!rows.length) return `<h2 class="n-t-card">바로 복습</h2><ul class="nt-weak-list"><li><a class="nt-weak-row" href="${esc(startHref())}"><span class="nt-weak-row__item">오늘의 학습 · ${esc(title)}</span>${nIcon('more', { cls: 'nt-weak-row__more' })}</a></li></ul>`;
  return `<h2 class="n-t-card">약한 부분 바로 복습</h2><ul class="nt-weak-list">${rows.map((r) => `<li><a class="nt-weak-row" href="${esc(redoHref(r))}" aria-label="${esc(`${r.item} ${r.wrong}번 틀림, 다시 풀기`)}"><span class="nt-weak-row__item">${esc(r.item)}</span><span class="nt-weak-row__n num">${r.wrong}번 틀림</span>${nIcon('more', { cls: 'nt-weak-row__more' })}</a></li>`).join('')}</ul><a class="n-btn is-block" href="#/practice/review">복습 전체 보기</a>`;
}
/* ───────── 랭킹전 순위판 ─────────
 * 오늘 카드의 '오늘의 학습' 단추 아래. 이번 주 내 리그와 위 3명, 3위 밖이면 내 줄(강조). 누르면 순위표 전체(#/rank/board).
 * 값은 today-rank.js todayBoard: 로그인했으면 받아 둔 서버 순위표, 없으면 기기 계산으로 바로 그린다(기다리지 않음).
 * 화면이 열리면 서버 값을 새로 받고, 달라졌을 때만 이 칸 하나를 바꾼다(그 사이 자리는 받아 둔 값이 차지한다).
 * 아직 안 했거나 인터넷이 없으면 한 줄 칸('한 판 하기', 랭킹전 입구로). 계산이 실패해도 그 한 줄. */
const score = (n) => `${n}개`;
function boardRow(r, alone) {
  const rank = alone ? '' : `<span class="nt-board__rank num">${r.rank ? `${r.rank}위` : '–'}</span>`;
  return `<span class="nt-board__row${r.me ? ' is-me' : ''}">${rank}<span class="nt-board__name">${esc(r.name)}</span><span class="nt-board__score num">${alone ? '최고 ' : ''}${score(r.score)}</span></span>`;
}
function rankRow(state) {
  const b = state === 'offline' ? { kind: 'offline', rows: [] } : todayBoard();
  if (b.kind === 'board' || b.kind === 'alone') {
    const alone = b.kind === 'alone';
    const said = alone ? `나 최고 ${score(b.rows[0].score)}. 겨룰 사람이 생기면 순위가 보여요`
      : b.rows.map((r) => `${r.rank ? `${r.rank}위` : '순위 없음'} ${r.name} ${score(r.score)}`).join(', ');
    return `<a class="nt-board" data-kind="${b.kind}" href="#/rank/board" aria-label="${esc(`이번 주 ${b.league} 순위. ${said}. 전체 순위 보기`)}">`
      + `<span class="nt-board__head" aria-hidden="true"><span class="nt-board__league n-t-body-b">이번 주 ${esc(b.league)}</span><span class="nt-board__all n-t-sub-b">전체 순위${nIcon('more', { cls: 'nt-board__more' })}</span></span>`
      + `<span class="nt-board__rows" aria-hidden="true">${b.rows.map((r) => boardRow(r, alone)).join('')}${alone ? '<span class="nt-board__note">겨룰 사람이 생기면 순위가 보여요</span>' : ''}</span></a>`;
  }
  if (b.kind === 'ready') {
    // 이번 주에 아직 안 했어도 순위판 모양 그대로: 내 리그 위 3명 + 내 줄('아직 안 했어요 · 한 판 하기'), 누르면 랭킹전
    const said = b.rows.length ? b.rows.map((r) => `${r.rank}위 ${r.name} ${score(r.score)}`).join(', ') : '아직 이번 주 기록이 없어요';
    return `<a class="nt-board" data-kind="ready" href="#/rank" aria-label="${esc(`이번 주 ${b.league} 순위. ${said}. 나는 아직 안 했어요. 한 판 하기`)}">`
      + `<span class="nt-board__head" aria-hidden="true"><span class="nt-board__league n-t-body-b">이번 주 ${esc(b.league)}</span><span class="nt-board__all n-t-sub-b">한 판 하기${nIcon('more', { cls: 'nt-board__more' })}</span></span>`
      + `<span class="nt-board__rows" aria-hidden="true">${b.rows.map((r) => boardRow(r, false)).join('')}${b.rows.length ? '' : '<span class="nt-board__note">이번 주 첫 기록을 세워 보세요</span>'}`
      + `<span class="nt-board__row is-me"><span class="nt-board__rank num">–</span><span class="nt-board__name">나</span><span class="nt-board__score">아직 안 했어요</span></span></span></a>`;
  }
  // 두 조각: 한 줄에 들어가면 가운뎃점으로 잇고, 모자라면 점 없이 두 줄로(점은 CSS가 둘째 조각 앞에 그린다)
  const two = (a, c) => `<span class="nt-rank__k">${a}</span><span class="nt-rank__k">${c}</span>`;
  const text = b.kind === 'none' ? two('이번 주 랭킹전', '한 판 하기') : '랭킹전 한 판 하기';
  return `<a class="nt-rank" data-kind="${b.kind}" href="#/rank"><span class="nt-rank__t n-t-body-b">${text}</span>${nIcon('more', { cls: 'nt-rank__more' })}</a>`;
}
/* 내 문의 목록(답 왔는지만 보면 되는 id·상태·바뀐 때)을 기기에 적어 둔다: 오늘 탭을 그릴 때 기다리지 않고 쓴다 */
// 계정마다 따로(같은 기기에서 다른 사람이 로그인해도 남의 '답이 왔어요'가 보이지 않게)
const TICKETS = 'liplab.today.tickets';
const owner = () => String(authClient.getCachedSession().user?.id ?? '');
const savedTickets = () => { try { const v = JSON.parse(localStorage.getItem(TICKETS) || 'null'); return v && v.owner === owner() ? v.list : []; } catch { return []; } };
const saveTickets = (list) => { try { localStorage.setItem(TICKETS, JSON.stringify({ owner: owner(), list: list.map(({ id, status, updatedAt }) => ({ id, status, updatedAt })) })); } catch { /* 못 적으면 다음에 다시 받는다 */ } };
const answerLine = () => (!isExhibit() && authClient.getCachedSession().authenticated && hasNewAnswer(savedTickets())
  ? `<a class="nt-answer" href="#/help/contact?tab=mine">${nIcon('inquiry')}<span class="nt-answer__t">문의에 답이 왔어요</span><span class="fb-dot" aria-hidden="true"></span>${nIcon('more', { cls: 'nt-answer__more' })}</a>` : '');
let shownNotices = []; // 이 화면에 보이는 공지(서버에서 새로 받으면 바뀐다)

function body(state) {
  const done = state === 'done' ? (sessionToday('listen') ?? { count: 0, wrong: 0 }) : null;
  const empty = state === 'empty';
  const week = empty ? USER.week.map((d) => ({ ...d, state: d.state === 'done' ? 'none' : d.state })) : USER.week;
  // 시작하기 전 날(가입 전)은 '못 한 날(✕)'이 아니라 빈 칸. 전시판은 예시 그대로
  const before = isExhibit() ? 0 : beforeCount(week.map((d) => d.state), firstDay(authClient.getCachedSession().user?.id));
  const days = week.map((d, i) => (i < before && d.state !== 'done' ? { ...d, before: true } : d));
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
      ${answerLine()}
    </div>
    <section class="n-card nt-today" aria-label="오늘 연습">
      <div class="nt-today__head">
        <div class="nt-today__text"><h2 class="n-t-card">${done ? '오늘 연습을 마쳤어요' : head ? esc(head[0]) : esc(titleOf(today?.pair))}</h2><p class="n-t-body n-c-sub">${done ? `${done.count}문제 중 ${done.count - done.wrong}문제를 맞혔어요.` : head ? esc(head[1]) : lineOf(today?.pair)}</p></div>
        ${done ? `<span class="nt-today__done" aria-hidden="true">${nIcon('check')}</span>` : ''}
      </div>
      ${focus?.kind === 'eyes' || !sounds ? '' : `<div class="nt-today__sounds">${sounds}</div>`}
      <div class="nt-today__act">${start}${rankRow(state)}</div>
    </section>
    <div class="nt-side">
      ${cachedNotices().length ? `<section class="nt-box nt-notices" aria-label="공지사항">${noticeBox(cachedNotices())}</section>` : `<section class="nt-box nt-notices" aria-label="공지사항" aria-busy="true" data-skel>${noticeSkel()}</section>`}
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
    if (q) { openNotice(q.dataset.notice); return; }
    if (e.target.closest('[data-allnotices]')) openList();
  };
  // 크게 읽는 창은 한 번에 하나(nd.js openRead). 목록에서 연 공지를 닫으면(화면을 떠나는 게 아니면) 목록으로 돌아온다
  let win = null;
  const lock = (on) => document.documentElement.classList.toggle('nt-sheet-on', on);
  const seen = (id) => { // 읽음: 기기에 저장하고, 보이는 줄의 '새 공지'만 지운다(줄을 다시 그리면 포커스가 사라진다)
    markRead(id);
    document.querySelectorAll('[data-notice]').forEach((b) => { if (b.dataset.notice === id) b.querySelectorAll('.nt-newtag').forEach((x) => x.remove()); });
  };
  const openNotice = (id, { back = false } = {}) => {
    const n = shownNotices.find((x) => x.id === id) ?? cachedNotices().find((x) => x.id === id); if (!n) return;
    win?.close(true);
    seen(id); lock(true);
    const o = openRead(noticeWin(n), { onClose: (now) => {
      if (win === o) { win = null; lock(false); }
      if (back && !now && alive) queueMicrotask(() => openList(id)); // 닫힌 창이 포커스를 되돌린 뒤에 연다
    } });
    win = o;
    watchImages(o.win);
  };
  const openList = (focusId) => {
    const items = shownNotices.length ? shownNotices : cachedNotices(); if (!items.length) return;
    win?.close(true);
    lock(true);
    const o = openRead(noticeListWin(items), { cls: 'is-list', onClose: () => { if (win === o) { win = null; lock(false); } } });
    win = o;
    o.win.addEventListener('click', (e) => {
      const b = e.target.closest('[data-notice]'); if (!b) return;
      const id = b.dataset.notice; o.close(true); openNotice(id, { back: true });
    });
    if (focusId) [...o.win.querySelectorAll('[data-notice]')].find((b) => b.dataset.notice === focusId)?.focus({ preventScroll: false });
  };
  const redraw = () => { root.innerHTML = body(stateOf(ctx)); };
  const paintNotices = (items = cachedNotices()) => {
    const box = root.querySelector('.nt-notices'); if (!box) return;
    box.hidden = !items.length;
    box.innerHTML = noticeBox(items);
  };
  // 공지는 화면이 열릴 때 서버에서 새로 받아 기기에 둔다(서버가 5분 캐시). 상자는 처음부터 기기에 받아 둔 목록으로 그려
  // 높이가 정해져 있고, 서버 값으로 보이는 글자가 같으면 다시 그리지 않는다(아래 상자가 밀리지 않게).
  // 기기에 받아 둔 공지가 없으면(처음 온 사람) 한 줄짜리 상자 뼈대로 자리를 잡아 두고, 받으면 글만 채운다(noticeSkel).
  let alive = true;
  fetchNotices().then((r) => {
    if (!alive) return;
    const box = root.querySelector('.nt-notices');
    if (!box) return;
    if (box.hasAttribute('data-skel')) { // 처음 온 기기: 뼈대 자리에 글만 채운다. 높이는 뼈대 높이 아래로 줄지 않게
      const h = box.offsetHeight;
      box.removeAttribute('data-skel'); box.removeAttribute('aria-busy');
      if (!r.items.length) { box.hidden = true; box.innerHTML = ''; return; } // 서버에 공지가 없거나 못 받았을 때만 접는다
      shownNotices = r.items;
      box.innerHTML = noticeBox(r.items, { first: true });
      box.style.minHeight = `${h}px`;
      return;
    }
    if (!r.fresh || box.hidden) return;
    const same = noticeBox(r.items) === noticeBox(shownNotices);
    shownNotices = r.items;
    if (!same) paintNotices(r.items);
  });
  const offFeedback = mountFeedbackBox(root); // 베타 동안 오늘 탭 의견 칸
  // 내 문의에 새 답: 위쪽 한 줄은 지난번에 받아 둔 목록으로 처음부터 그린다(늦게 끼워 넣으면 화면 전체가 밀린다).
  // 여기서는 목록만 새로 받아 적어 두고, 이번에 처음 알게 된 새 답은 밀림 없는 알림(토스트)으로만 알린다 → 다음에 열면 한 줄로 보인다
  if (!isExhibit() && authClient.getCachedSession().authenticated && navigator.onLine !== false) {
    listTickets().then((list) => {
      const had = hasNewAnswer(savedTickets());
      saveTickets(list || []);
      if (alive && !had && hasNewAnswer(list || []) && !root.querySelector('.nt-answer')) toast('문의에 답이 왔어요. 나 > 문의에서 볼 수 있어요', { icon: 'info' });
    }).catch(() => {});
  }
  // 랭킹전 순위판: 서버 값이 새로 오면 이 칸만 바꾼다(같으면 그대로 → 흔들림 없음)
  const paintRank = () => {
    const el = root.querySelector('.nt-today__act > .nt-board, .nt-today__act > .nt-rank'); if (!el || !alive) return;
    const t = document.createElement('div'); t.innerHTML = rankRow(stateOf(ctx));
    const next = t.firstElementChild; if (next && next.outerHTML !== el.outerHTML) el.replaceWith(next);
  };
  if (serverRank() && navigator.onLine !== false) {
    window.addEventListener(RANK_EVENT, paintRank);
    flushRounds().then(() => fetchBoard('lipread', 'this')).catch(() => { /* 못 받으면 기기 값 그대로 */ });
  }
  root.addEventListener('click', onClick);
  window.addEventListener('online', redraw);
  window.addEventListener('offline', redraw);
  return () => {
    offFeedback();
    window.removeEventListener(RANK_EVENT, paintRank);
    root.removeEventListener('click', onClick);
    window.removeEventListener('online', redraw);
    window.removeEventListener('offline', redraw);
    if (win) { win.close(true); win = null; lock(false); }
    alive = false;
    stopTts();
  };
}
