// T1 · 오늘 (피그마 '오늘' 페이지 확정 화면)
// 오늘 연습 하나를 크게, 옆에 더 하고 싶을 때 네 줄, 아래에 이번 주와 소리 지도 선명도.
// 상황: 보통 · 기록이 없을 때(?state=empty) · 인터넷이 끊겼을 때(?state=offline) · 오늘 연습을 마쳤을 때(?state=done)
import { nHead, nIcon, esc, openRead } from '../nd.js';
import { dayText } from '../review-store.js';
import { cachedNotices, fetchNotices, readIds, markRead, noticeDate, noticeBodyHtml, noticeImageUrl } from '../notices-store.js';
import { USER, TODAY } from '../data.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { applyLearning, sessionToday, migrateReview } from '../learn-store.js';
import { severeStep, eyesFirst, todayPair } from '../learner.js';
import { vibrationFor } from '../nd-listen.js';
import { hapticPattern, reducedMotion } from '../motion.js';
import { isExhibit } from '../exhibit.js';
import { toast } from '../components.js';
import { feedbackBox, mountFeedbackBox } from '../feedback-ui.js';
import authClient from '../auth-client.js';
import { listTickets } from '../support-client.js';
import { hasNewAnswer } from '../feedback-store.js';
import { todayBoard } from '../today-rank.js';
import { serverRank, fetchBoard, flushRounds, RANK_EVENT } from '../rank-server.js';
import { firstDay, beforeCount } from '../today-week.js';
import { planCard, bumpRot, newlyDone } from '../today-plan.js';
import { pathRow, loadMap } from './path-parts.js';
import { ROUTE_MAP } from '../routes.js';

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


/* ───────── 공지사항 상자 ───────── */
/** 공지: 상자엔 위에서 3개까지(중요한 공지 먼저). 한 줄 = 중요 꼬리표·새 공지 점 + 제목 + 번호·게시일.
 *  누르면 크게 읽는 창(nd.js openRead: 폰은 아래에서 올라오는 판, 태블릿·PC는 가운데 넓은 창)에 번호·게시일·제목·본문·사진.
 *  여러 개면 '공지 n개 모두 보기' → 같은 창 모양의 목록. 목록에서 연 공지를 닫으면 목록으로 돌아온다. 새 화면 없음. */
const sortNotices = (items) => [...items.filter((n) => n.important), ...items.filter((n) => !n.important)];
function noticeItem(n, read) {
  const fresh = !read.has(n.id);
  const tags = `${n.important ? '<span class="nt-imp">중요</span>' : ''}${fresh ? '<span class="nt-newtag"><span class="nt-new" aria-hidden="true"></span>새 공지</span>' : ''}`;
  const no = n.number ? `<span class="sr-only">공지 </span>#${n.number} · ` : '';
  return `<li class="nt-notice-item${n.important ? ' is-imp' : ''}"><button type="button" class="nt-notice-q" data-notice="${esc(n.id)}" aria-haspopup="dialog"><span class="nt-notice-q__t">${tags}<span>${esc(n.title)}</span></span><span class="nt-notice-q__d num">${no}${esc(dayText(Date.parse(n.publishedAt) || Date.now()))}</span>${nIcon('more', { cls: 'nt-notice-q__more' })}</button></li>`;
}
/** TODAY3: 이 상자는 PC 두 열 오른쪽에만 보인다(폰·한 열은 '공지 · 제목' 반 칸). 한 화면에 들게 맨 위 공지 한 줄만 두고,
 *  둘 이상이면 제목 줄 오른쪽 '공지 N개 ›'(같은 목록 창). 높이가 늘지 않는 자리라 처음 채울 때도(first) 바로 보인다 */
const NOTICE_N = 1;
function noticeBox(items) {
  if (!items.length) return '';
  const read = readIds(); const list = sortNotices(items);
  const all = list.length > NOTICE_N ? `<button type="button" class="nt2-swap" data-allnotices aria-haspopup="dialog">공지 ${list.length}개<span aria-hidden="true"> ›</span></button>` : '';
  return `<div class="nt2-top"><h2 class="n-t-card">공지사항</h2>${all}</div><ul class="nt-notice-list">${list.slice(0, NOTICE_N).map((n) => noticeItem(n, read)).join('')}</ul>`;
}
/** 받아 둔 공지가 없을 때의 뼈대: 안 읽은 공지 한 줄과 같은 짜임(같은 클래스·비슷한 길이의 글)을 보이지 않는 글자와 회색 막대로 그린다.
 *  누를 수 없고 읽히지 않는다(inert·aria-hidden). 움직이는 반짝임은 없다 */
function noticeSkel() {
  const row = noticeItem({ id: 'skel', number: 1, title: '공지를 불러오는 중', important: false, publishedAt: new Date(Date.now() - 10 * 86400e3).toISOString(), images: [] }, new Set())
    .replace('<li class="nt-notice-item"', '<li class="nt-notice-item is-skel" inert aria-hidden="true"')
    .replace(/ data-notice="[^"]*"/, '').replace(' aria-haspopup="dialog"', ' tabindex="-1"');
  return `<div class="nt2-top"><h2 class="n-t-card">공지사항</h2></div><ul class="nt-notice-list">${row}</ul><p class="sr-only">공지를 불러오고 있어요</p>`;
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
/* ───────── 랭킹전 순위판 ─────────
 * 오늘 카드의 '오늘의 학습' 단추 아래. 이번 주 내 리그와 위 3명, 3위 밖이면 내 줄(강조). 누르면 순위표 전체(#/rank/board).
 * 값은 today-rank.js todayBoard: 로그인했으면 받아 둔 서버 순위표, 없으면 기기 계산으로 바로 그린다(기다리지 않음).
 * 화면이 열리면 서버 값을 새로 받고, 달라졌을 때만 이 칸 하나를 바꾼다(그 사이 자리는 받아 둔 값이 차지한다).
 * 아직 안 했거나 인터넷이 없으면 한 줄 칸('한 판 하기', 랭킹전 입구로). 계산이 실패해도 그 한 줄. */
const score = (n) => `${n}개`;
/* 순위판은 사람 수와 상관없이 늘 여섯 줄(위 다섯 + 내 줄)로 같은 크기(사장님 지시 12-15: 화면이 허전하지 않게, 크기 고정).
 * 같이 겨룬 사람이 아무도 없으면(서비스 초기) 예시 순위로 채우고 머리에 '예시' 표를 붙인다(실제 사람 기록으로 읽히지 않게, 읽기 도구에도 '예시 순위').
 * 사람이 조금 있으면 있는 사람만 보이고 남는 자리는 '빈자리'(실제 순위와 예시를 섞지 않는다). */
const SLOTS = 6;
const SAMPLE = [['바다거북', 42], ['새벽달', 38], ['민트초코', 35], ['파도소리', 31], ['느린토끼', 27]];
const line = ({ rank, name, score: sc, me, blank }) => `<span class="nt-board__row${me ? ' is-me' : ''}${blank ? ' is-blank' : ''}"><span class="nt-board__rank num">${rank ? `${rank}위` : '–'}</span><span class="nt-board__name">${esc(name)}</span><span class="nt-board__score num">${sc == null ? '' : typeof sc === 'number' ? score(sc) : esc(sc)}</span></span>`;
function rankData(state) {
  const b = state === 'offline' ? { kind: 'offline', rows: [] } : todayBoard();
  const rows = b.rows || [];
  const others = rows.filter((r) => !r.me && r.rank && r.name); // 순위·이름이 있는 다른 사람만 센다
  const realMe = rows.find((r) => r.me);
  const ready = b.kind === 'ready' || b.kind === 'none' || b.kind === 'offline' || !realMe;
  const myRow = ready ? { rank: null, name: '나', score: '아직 안 했어요', me: true } : { ...realMe, rank: b.kind === 'alone' ? null : realMe.rank, score: b.kind === 'alone' ? `최고 ${score(realMe.score)}` : realMe.score };
  const sample = others.length === 0;
  let list;
  if (sample) list = [...SAMPLE.map(([name, sc], i) => ({ rank: i + 1, name, score: sc })), myRow];
  else {
    const top = rows.filter((r) => r.rank).sort((x, y) => x.rank - y.rank);
    const meIn = top.slice(0, SLOTS).some((r) => r.me);
    const head = meIn ? top.slice(0, SLOTS) : top.filter((r) => !r.me).slice(0, SLOTS - 1);
    const blanks = Array.from({ length: Math.max(0, SLOTS - head.length - (meIn ? 0 : 1)) }, () => ({ rank: null, name: '빈자리', score: null, blank: true }));
    list = meIn ? [...head, ...blanks] : [...head, ...blanks, myRow];
  }
  return { b, list, sample, ready, myRow, league: b.league || '새싹 리그' };
}
function rankRow(state) {
  const { b, list, sample, ready, league } = rankData(state);
  const href = ready ? '#/rank' : '#/rank/board';
  const act = ready ? '한 판 하기' : '전체 순위';
  const said = `${sample ? '예시 순위. 아직 함께 겨룬 사람이 없어요. ' : ''}이번 주 ${league}. ${list.filter((r) => !r.blank).map((r) => `${r.rank ? `${r.rank}위` : ''} ${r.name} ${r.score ?? ''}`).join(', ')}. ${act}`;
  return `<a class="nt-board${sample ? ' is-sample' : ''}" data-kind="${b.kind}" href="${href}" aria-label="${esc(said)}">`
    + `<span class="nt-board__head" aria-hidden="true"><span class="nt-board__league n-t-body-b"><span class="nt-board__lname">이번 주 ${esc(league)}</span>${sample ? '<span class="nt-board__eg">예시</span>' : ''}</span><span class="nt-board__all n-t-sub-b">${act}${nIcon('more', { cls: 'nt-board__more' })}</span></span>`
    + `<span class="nt-board__rows" aria-hidden="true">${list.map(line).join('')}</span></a>`;
}
/* TODAY3 리그 한 줄(폰·한 열): '새싹 리그 · 나 N위 · 1위 OO 42개 ›'. 누르면 위 순위판(rankRow)이 아래 시트로 펼쳐진다.
 * 같이 겨룬 사람이 없으면(예시 순위) '예시' 표를 붙인다(실제 사람 기록으로 읽히지 않게). 값·계산은 rankData 그대로 */
const LINE_GO = '<svg class="nt3-line__go" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 5l7 7-7 7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function leagueLine(state) {
  const { list, sample, myRow, league } = rankData(state);
  const me = list.find((r) => r.me) || myRow;
  const top = list.find((r) => r.rank === 1 && !r.blank);
  // 순위가 없으면 '–위' 대신: 아직 안 했으면 '나 · 아직 안 했어요', 혼자 겨뤘으면 '나 · 최고 N개'(myRow 의 기록 글 그대로)
  const mine = me.rank ? `나 ${me.rank}위` : `나 · ${typeof me.score === 'number' ? score(me.score) : me.score || '아직 안 했어요'}`;
  const first = top && !top.me ? ` · 1위 ${top.name} ${typeof top.score === 'number' ? score(top.score) : top.score ?? ''}` : '';
  const said = `이번 주 ${league}${sample ? ', 예시 순위' : ''}. ${mine}${first}. 순위 펼치기`;
  return `<button type="button" class="nt3-line nt3-league" data-sheet="league" aria-haspopup="dialog" aria-label="${esc(said)}"><span class="nt3-line__h" aria-hidden="true">${esc(league)}</span><span class="nt3-line__t num" aria-hidden="true">${sample ? '<span class="nt-board__eg">예시</span>' : ''}${esc(`${mine}${first}`)}</span>${LINE_GO}</button>`;
}
/** 공지 · 의견 보내기 반반 한 줄(폰·한 열). 공지는 맨 위 공지 제목(누르면 지금 공지 창, 여러 개면 목록 창), 의견은 아래 시트 */
function noticeHalf(items) {
  if (!items.length) return '';
  const read = readIds(); const n = sortNotices(items)[0]; const fresh = items.some((x) => !read.has(x.id));
  const said = `공지${fresh ? ', 새 공지 있음' : ''}. ${n.title}${items.length > 1 ? `. 공지 ${items.length}개` : ''}`;
  return `<button type="button" class="nt3-line nt3-half nt3-notice" data-quick-notice aria-haspopup="dialog" aria-label="${esc(said)}"><span class="nt3-line__t" aria-hidden="true">${fresh ? '<span class="nt-new"></span>' : ''}<b>공지</b> · ${esc(n.title)}</span>${LINE_GO}</button>`;
}
const fbHalf = () => (feedbackBox() ? `<button type="button" class="nt3-line nt3-half" data-sheet="feedback" aria-haspopup="dialog"><span class="nt3-line__t"><b>의견 보내기</b></span>${LINE_GO}</button>` : '');
const pairInner = (items) => { const nt = noticeHalf(items); const fb = fbHalf(); return { html: `${nt}${fb}`, one: !(nt && fb), empty: !(nt || fb) }; };
function pairHtml() {
  const p = pairInner(cachedNotices());
  return `<div class="nt3-pair${p.one ? ' is-one' : ''}"${p.empty ? ' hidden' : ''}>${p.html}</div>`;
}
/** 아래에서 올라오는 시트(리그·의견). nd.js openRead 위에 얹는다: 바깥·닫기·Esc·뒤로로 닫히고 포커스는 시트 안에 갇힌다 */
const sheetHtml = (id, title) => `<section class="n-win nt-read nt3-sheet" role="dialog" aria-modal="true" aria-labelledby="${id}" tabindex="-1"><div class="nt-read__bar"><h2 class="n-t-card" id="${id}">${esc(title)}</h2>${closeX}</div><div class="nt-read__body nt3-sheet__body"></div></section>`;

/* 내 문의 목록(답 왔는지만 보면 되는 id·상태·바뀐 때)을 기기에 적어 둔다: 오늘 탭을 그릴 때 기다리지 않고 쓴다 */
// 계정마다 따로(같은 기기에서 다른 사람이 로그인해도 남의 '답이 왔어요'가 보이지 않게)
const TICKETS = 'liplab.today.tickets';
const owner = () => String(authClient.getCachedSession().user?.id ?? '');
const savedTickets = () => { try { const v = JSON.parse(localStorage.getItem(TICKETS) || 'null'); return v && v.owner === owner() ? v.list : []; } catch { return []; } };
const saveTickets = (list) => { try { localStorage.setItem(TICKETS, JSON.stringify({ owner: owner(), list: list.map(({ id, status, updatedAt }) => ({ id, status, updatedAt })) })); } catch { /* 못 적으면 다음에 다시 받는다 */ } };
// '문의에 답이 왔어요': TODAY3에서 오늘 탭 문의하기 타일을 뺐다(사장님 지시). 문의는 내 계정(설정 > 문의하기)에서 그대로 들어가고,
// 파란 점은 내 계정 진입점에 붙는다(폰·태블릿: 오늘 제목 줄 오른쪽 내 계정 단추, PC: 옆 메뉴 '내 계정'). 설정의 문의하기 줄에도 점이 있다
const hasAnswer = () => !isExhibit() && authClient.getCachedSession().authenticated && hasNewAnswer(savedTickets());
const ACCT_DOT = '<span class="nt3-acct-dot"><span class="sr-only">, 문의에 답이 왔어요</span></span>';
function markAccount(on) {
  document.querySelectorAll('.n-head__me, .n-side__me').forEach((a) => {
    a.classList.toggle('has-answer', on);
    const dot = a.querySelector(':scope > .nt3-acct-dot');
    if (on && !dot) a.insertAdjacentHTML('beforeend', ACCT_DOT);
    if (!on) dot?.remove();
  });
}
let shownNotices = []; // 이 화면에 보이는 공지(서버에서 새로 받으면 바뀐다)

/* ───────── TODAY2 새 구조(피그마 '11 구조 안' today-phone·today-pc) ─────────
 * 맨 위 코치 추천(오늘 할 3개, today-plan.js) → 코치와 상담·문의하기 타일 → 내 길 줄(path-parts.js pathRow) → 이번 주(A안) → 리그.
 * PC: 왼쪽 열(코치 추천·내 길·이번 주), 오른쪽 열(상담·문의·리그). 폰: 한 줄, 리그는 맨 아래.
 * 예전 오늘 탭 기능은 그대로 둔다: 인터넷 끊김 줄(맨 위), 문의 답 알림(문의하기 타일의 점), 공지사항·의견 보내기(폰은 리그 위, PC는 오른쪽 열 리그 아래). */
// AI 코치 화면(COACH 탭)이 들어오기 전에는 타일을 숨긴다('준비 중' 화면 없음). 경로(#/coach)가 생기면 저절로 보인다.
// liplab.qa.coachTile=1 은 캡처 확인용(그림과 나란히 볼 때만)
const HAS_COACH = () => { if (ROUTE_MAP.has('/coach')) return true; try { return localStorage.getItem('liplab.qa.coachTile') === '1'; } catch { return false; } };
const CHECK = (cls) => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 12.6L9.6 18.2L20.4 6" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ART_COACH = '<svg viewBox="0 0 40 40" fill="none" aria-hidden="true"><rect x="3" y="6" width="22" height="15" rx="5" fill="var(--n-blue-soft)"/><rect x="13" y="16" width="24" height="16" rx="5" fill="var(--n-ink)"/></svg>';
const CHEV = '<svg class="nt2-tile__go" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 5l7 7-7 7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let plan = null; // 마지막으로 그린 코치 추천 값(바꾸기·모션에서 쓴다)
function planInner(c) {
  if (!c.items.length) return '<p class="nt2-why">추천할 칸이 없어요. 내 길 지도에서 골라 주세요.</p>';
  const why = c.allDone ? `오늘 추천 ${c.items.length}개를 다 했어요` : c.why;
  return `<p class="nt2-why">${esc(why)}</p><ol class="nt2-rows">${c.items.map((x, i) => {
    const said = `${i + 1}. ${x.name}${x.done ? ', 오늘 했어요' : x.right ? `, ${x.right}` : ''}`;
    return `<li><a class="nt2-row${x.done ? ' is-done' : ''}${x.next ? ' is-next' : ''}" href="${esc(x.href || '#/practice/map')}" data-plan="${esc(x.id)}" aria-label="${esc(said)}"><span class="nt2-row__n num" aria-hidden="true">${i + 1}</span><span class="nt2-row__t" aria-hidden="true">${esc(x.name)}</span><span class="nt2-row__r num" aria-hidden="true">${x.done ? CHECK('nt2-ok') : esc(x.right)}</span></a></li>`;
  }).join('')}</ol>`;
}
function planCardHtml() {
  try { plan = planCard(); } catch { plan = { items: [], why: '', allDone: false }; }
  const swap = plan.items.length > 1 ? '<button type="button" class="nt2-swap" data-swap aria-label="추천 순서 바꾸기">바꾸기<span aria-hidden="true"> ›</span></button>' : '';
  return `<section class="nt2-card nt2-plan" aria-labelledby="nt2-plan-h"><div class="nt2-top"><h2 class="nt2-h" id="nt2-plan-h">코치 추천</h2>${swap}</div><div class="nt2-plan__body">${planInner(plan)}</div></section>`;
}
function tilesHtml() {
  // TODAY3: 문의하기 타일은 뺐다(문의는 내 계정에서). 코치와 상담은 #/coach 경로가 생길 때만 한 줄로
  return HAS_COACH() ? `<div class="nt2-tiles is-one"><a class="nt2-tile" href="#/coach"><span class="nt2-tile__ic">${ART_COACH}</span><span class="nt2-tile__t">코치와 상담</span>${CHEV}</a></div>` : '';
}
function pathHtml() {
  try { return pathRow(loadMap(), { title: '내 길 · 듣기', count: true }); } catch { return ''; }
}
function weekHtml(state) {
  const empty = state === 'empty';
  const week = empty ? USER.week.map((d) => ({ ...d, state: d.state === 'done' ? 'none' : d.state })) : USER.week;
  // 시작하기 전 날(가입 전)은 회색 칸. 전시판은 예시 그대로
  const before = isExhibit() ? 0 : beforeCount(week.map((d) => d.state), firstDay(authClient.getCachedSession().user?.id));
  const now = week.findIndex((d) => d.today || d.state === 'today');
  const count = empty ? 0 : USER.weekDays;
  const goal = count >= USER.goalDays ? '목표를 채웠어요' : `목표 ${USER.goalDays}일`;
  const cells = week.map((d, i) => {
    const done = d.state === 'done'; const today = i === now; const pre = i < before && !done;
    const kind = done ? 'is-done' : pre ? 'is-before' : 'is-open';
    const say = `${d.label}요일${today ? '(오늘)' : ''} ${done ? '했어요' : pre ? '시작 전' : now >= 0 && i > now ? '아직이에요' : today ? '아직 안 했어요' : '안 했어요'}`;
    return `<li class="nt2-day${today ? ' is-today' : ''}" aria-label="${esc(say)}"><span class="nt2-day__l" aria-hidden="true">${today ? '오늘' : esc(d.label)}</span><span class="nt2-day__b ${kind}" aria-hidden="true">${done ? CHECK('nt2-dck') : ''}</span></li>`;
  }).join('');
  return `<section class="nt2-card nt2-week" aria-labelledby="nt2-week-h"><div class="nt2-top"><h2 class="nt2-h" id="nt2-week-h">이번 주에 ${count}일 했어요</h2><span class="nt2-goal">${goal}</span></div><ol class="nt2-days">${cells}</ol></section>`;
}

function body(state) {
  return `<div class="n-page nt-page nt2" data-state="${state}">
    <div class="nt-top">
      ${nHead({ title: '오늘', me: true }).replace('class="n-head__me"', `class="n-head__me${hasAnswer() ? ' has-answer' : ''}"`).replace('aria-label="프로필">', `aria-label="프로필">${hasAnswer() ? ACCT_DOT : ''}`)
        // 인터넷 끊김: 코치 카드 위 띠 대신 제목 줄 오른쪽 칩(POLISH2: 띠 때문에 390 에서 56px 넘쳐 한 화면이 깨지던 것). 누르면 다시 연결
        .replace('</h1>', `</h1>${state === 'offline' ? `<button type="button" class="nt-offchip" id="nt-retry" aria-label="인터넷이 끊겼어요. 다시 연결">${nIcon('alert')}<span>오프라인</span></button><span class="sr-only" role="status">인터넷이 끊겼어요</span>` : ''}`)}
    </div>
    <div class="nt2-cols">
      <div class="nt2-col nt2-col--a">
        ${planCardHtml()}
        ${tilesHtml()}
        ${pathHtml()}
        ${feedbackBox()}
      </div>
      <div class="nt2-col nt2-col--b">
        ${weekHtml(state)}
        <section class="n-card nt-today is-rank nt2-league" aria-label="이번 주 랭킹전">
          <div class="nt-today__act">${rankRow(state)}</div>
        </section>
        ${cachedNotices().length ? `<section class="nt-box nt-notices" aria-label="공지사항">${noticeBox(cachedNotices())}</section>` : `<section class="nt-box nt-notices" aria-label="공지사항" aria-busy="true" data-skel>${noticeSkel()}</section>`}
      </div>
      ${leagueLine(state)}
      ${pairHtml()}
    </div>
  </div>`;
}

/* 모션(피그마 13 '모션 메모'): 코치 추천 3줄 차례 등장 · 끝낸 줄 체크 팝 · 이번 주 오늘 칸 체크 팝.
 * 오늘 탭은 위아래로 움직이면 화면이 들썩여 보인다(12-15 흔들림 고침) → 제자리 opacity·scale만. 움직임 줄이기면 아무것도 안 함 */
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'; // motion.css --mo-ease-out
const POP = [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1.12)', offset: 0.7 }, { opacity: 1, transform: 'scale(1)' }];
function todayMotion(root, { rows = true } = {}) {
  const c = plan; if (!c) return;
  const pops = newlyDone(c.items.filter((x) => x.done).map((x) => x.id), !!root.querySelector('.nt2-day.is-today .nt2-dck'));
  if (reducedMotion()) return;
  const list = [...root.querySelectorAll('.nt2-row')];
  if (rows) list.forEach((el, i) => el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 60 + i * 70, easing: EASE, fill: 'backwards' }));
  const after = rows ? 60 + list.length * 70 + 120 : 0;
  for (const id of pops.ids) {
    const ok = list.find((a) => a.dataset.plan === id)?.querySelector('.nt2-ok');
    ok?.animate?.(POP, { duration: 320, delay: after, easing: EASE, fill: 'backwards' });
  }
  // 이번 주 오늘 칸: 추천 줄을 기다리지 않고 바로 팝(POLISH1). 예전엔 줄 등장 뒤(약 470ms)까지 체크가 투명하게 숨어 있어
  // 그 사이에 보면 '오늘 칸 체크가 빠진' 것처럼 보였다(기록·이번 주 계산은 맞음)
  if (pops.week) root.querySelector('.nt2-day.is-today .nt2-dck')?.animate?.(POP, { duration: 320, delay: 40, easing: EASE, fill: 'backwards' });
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
    if (e.target.closest('[data-swap]')) { // 바꾸기: 코치 대화가 붙기 전까지는 추천 순서를 돌린다(카드 안만 다시 그림)
      bumpRot();
      const host = root.querySelector('.nt2-plan__body');
      if (host) { try { plan = planCard(); } catch { return; } host.innerHTML = planInner(plan); todayMotion(root); }
      return;
    }
    const q = e.target.closest('[data-notice]');
    if (q) { openNotice(q.dataset.notice); return; }
    if (e.target.closest('[data-allnotices]')) { openList(); return; }
    // TODAY3 한 열(폰·태블릿·좁은 PC): 공지 반 칸 → 지금 공지 창(여러 개면 목록), 리그 한 줄·의견 반 칸 → 아래 시트
    if (e.target.closest('[data-quick-notice]')) {
      const items = shownNotices.length ? shownNotices : cachedNotices();
      if (items.length > 1) openList(); else if (items[0]) openNotice(items[0].id);
      return;
    }
    const sh = e.target.closest('[data-sheet]');
    if (sh) { if (sh.dataset.sheet === 'league') openLeague(); else openFeedback(); }
  };
  // 크게 읽는 창은 한 번에 하나(nd.js openRead). 목록에서 연 공지를 닫으면(화면을 떠나는 게 아니면) 목록으로 돌아온다
  let win = null;
  const lock = (on) => document.documentElement.classList.toggle('nt-sheet-on', on);
  const seen = (id) => { // 읽음: 기기에 저장하고, 보이는 줄의 '새 공지'만 지운다(줄을 다시 그리면 포커스가 사라진다)
    markRead(id);
    document.querySelectorAll('[data-notice]').forEach((b) => { if (b.dataset.notice === id) b.querySelectorAll('.nt-newtag').forEach((x) => x.remove()); });
    // 공지 반 칸의 새 공지 점: 안 읽은 공지가 더 없으면 지운다(단추는 그대로 두어 포커스가 돌아올 자리를 지킨다)
    const items = shownNotices.length ? shownNotices : cachedNotices(); const read = readIds();
    if (!items.some((x) => !read.has(x.id))) root.querySelectorAll('[data-quick-notice] .nt-new').forEach((x) => x.remove());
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
  // 아래 시트(TODAY3): 열 때 아래에서 올라온다(250ms, 움직임 줄이기면 제자리). 한 번에 하나(공지 창과 같은 자리 win)
  const openSheet = (id, title, fill, onClose) => {
    win?.close(true);
    lock(true);
    const o = openRead(sheetHtml(id, title), { cls: 'nt3-over', onClose: (now) => { onClose?.(now); if (win === o) { win = null; lock(false); } } });
    win = o;
    fill(o.win.querySelector('.nt3-sheet__body'), o);
    return o;
  };
  // 시트 제목이 곧 리그 이름(안쪽 순위판 머리의 같은 이름은 CSS 로 숨기고 '한 판 하기 ›'만 남긴다). 예시 순위면 제목 옆에 '예시'
  const openLeague = () => {
    const { league, sample } = rankData(stateOf(ctx));
    openSheet('nt3-league-h', `이번 주 ${league}`, (host, o) => {
      if (sample) o.win.querySelector('#nt3-league-h')?.insertAdjacentHTML('beforeend', '<span class="nt-board__eg">예시</span>');
      host.innerHTML = `<div class="nt-today is-rank nt3-league-in">${rankRow(stateOf(ctx))}</div>`;
    });
  };
  // 의견 보내기: 화면에 있는 의견 칸(PC 왼쪽 열에 보이는 그 칸)을 시트로 옮겨 쓰고, 닫으면 제자리로 돌려놓는다(적던 글·보낸 뒤 인사가 그대로)
  const openFeedback = () => {
    const box = root.querySelector('.nt-fb'); if (!box) return;
    const mark = document.createComment('nt-fb');
    let off = () => {};
    box.before(mark);
    openSheet('nt3-fb-h', '의견 보내기', (host, o) => {
      host.append(box);
      off = mountFeedbackBox(o.win);
      box.querySelector('textarea')?.focus({ preventScroll: true });
    }, () => { off(); if (mark.parentNode) mark.replaceWith(box); else mark.remove(); });
  };
  const redraw = () => { if (win) { win.close(true); win = null; lock(false); } root.innerHTML = body(stateOf(ctx)); todayMotion(root); markAccount(hasAnswer()); };
  const paintPair = (items) => {
    const el = root.querySelector('.nt3-pair'); if (!el) return;
    const p = pairInner(items);
    if (el.innerHTML !== p.html) el.innerHTML = p.html;
    el.classList.toggle('is-one', p.one); el.hidden = p.empty;
  };
  const paintNotices = (items = cachedNotices()) => {
    paintPair(items);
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
      if (!r.items.length) { box.hidden = true; box.innerHTML = ''; paintPair([]); return; } // 서버에 공지가 없거나 못 받았을 때만 접는다
      shownNotices = r.items;
      paintPair(r.items);
      box.innerHTML = noticeBox(r.items);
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
      if (!alive) return;
      const now = hasNewAnswer(list || []);
      markAccount(now); // 내 계정 점은 자리를 밀지 않으니 바로 붙이고 뗀다
      if (!had && now) toast('문의에 답이 왔어요. 내 계정 > 문의하기에서 볼 수 있어요', { icon: 'info' });
    }).catch(() => {});
  }
  // 랭킹전 순위판: 서버 값이 새로 오면 이 칸만 바꾼다(같으면 그대로 → 흔들림 없음)
  const paintRank = () => {
    if (!alive) return;
    const swap = (el, html) => { if (!el) return; const t = document.createElement('div'); t.innerHTML = html; const next = t.firstElementChild; if (next && next.outerHTML !== el.outerHTML) el.replaceWith(next); };
    swap(root.querySelector('.nt-today__act > .nt-board'), rankRow(stateOf(ctx)));
    swap(root.querySelector('.nt3-league'), leagueLine(stateOf(ctx)));
  };
  if (serverRank() && navigator.onLine !== false) {
    window.addEventListener(RANK_EVENT, paintRank);
    flushRounds().then(() => fetchBoard('lipread', 'this')).catch(() => { /* 못 받으면 기기 값 그대로 */ });
  }
  root.addEventListener('click', onClick);
  try { todayMotion(root); } catch { /* 모션 없이 계속 */ }
  // TODAY3: PC 두 열은 왼쪽(코치 추천·내 길·의견 보내기) / 오른쪽(이번 주·리그·공지)으로 고정, 두 열 아래 끝은 CSS 가 같은 선에 맞춘다
  // (의견 칸이 왼쪽 남은 높이를 채운다). 예전 높이 재서 옮기기(ResizeObserver)는 걷어냈다
  markAccount(hasAnswer()); // PC 옆 메뉴 '내 계정' 점(화면 밖 껍데기라 여기서 붙인다)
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
