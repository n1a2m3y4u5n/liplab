// 연습 ①②③④ 각각의 단계 화면(PRACT3) — 연습 탭 타일을 누르면 여기로 온다(#/practice/stages?c=1..4, 틀은 stage-page.js).
// 피그마 5:40·13:167(stage-phone·pc): 왼쪽(폰은 위) 연한 파란 판에 1~6 계단(지금 단계 막대 위 얼굴, 그 연습을 통과한 단계는 파랑+체크),
// 오른쪽(폰은 아래) 흰 판에 고른 단계 이름 · 과/짝/판 고르기 칩 · 통과까지 한 줄 · 시작 단추.
// - ① 소리 구별: 그 단계 소리 짝(과) 고르기 + 틀린 것만(① 칸으로 센다). 기본 = 가장 헷갈린 짝, 없으면 아직 익숙하지 않은 첫 짝.
// - ③ 소리만: '자동 섞기'(기본) + 같이 세는 놀이. 6단계는 상황 대화·손님 응대.
// - ② 입 모양: 2·3단계 비교 짝, 4단계 낱말 고르기·독화 퀴즈, 5단계 문장 읽기. 1·6단계는 해당 없음(계단은 흐리게, 고르면 한 줄+가까운 단계 단추).
// - ④ 말해 보기: 1 목소리 크기·높낮이·박자 / 2 모음 / 3 자음 짝 낱말(speak-words.js) / 4 낱말 / 5 문장 / 6 내 상황 대화.
// 계단에서 고른 단계는 이 화면(주소 &n=)에만 쓴다. 통과·지금 단계 계산(curriculum.js mapOf)은 그대로다.
import { nButton, nIcon, esc } from '../nd.js';
import { COLS6, ROWS6, GAMES, listenLessons, wrongItems, passLine, roParticle, listenPairOf, confusedOf, readRounds, worstListenPair, recordsOf } from '../curriculum.js';
import { pairDone } from '../learner.js';
import { BOARDS, pickBoard } from '../speak-words.js';
import { loadMap } from './path-parts.js';
import { playStart, nRules, ME_HEAD } from './nd-play-parts.js';

const CMP_NAME = { 'o-u': '오·우', 'u-yu': '우·유', 'a-eo': '아·어', 'ba-ma': '바·마', 'ba-pa': '바·파', 'sa-ja': '사·자' };
const gameHref = (k) => GAMES[k]?.href || '#/play';
const GAME_SHORT = { hidden: '소리 숨은그림', twenty: '스무고개', riddle: '수수께끼', route: '길 찾기', order: '손님 응대', quiz: '독화 퀴즈' };

/** 열 c 의 고르기 제목 */
const PICK_H = { 1: '과 고르기', 2: '짝 고르기', 3: '방법 고르기', 4: '판 고르기' };

/** 듣기 칸(①·③, 6단계 ③ 제외)인가 */
const isListenCell = (cell) => cell?.src?.[0]?.from === 'listen';

/**
 * 듣기 아닌 칸의 고를 거리 목록. [{ id, label, href, done }] 와 기본으로 고를 id.
 * 자료에 있는 것만 쓴다(지어내지 않음).
 */
export function cellChoices(cell, { rounds = readRounds() } = {}) {
  const { n, c } = cell; let list = []; let def = '';
  if (c === 2) {
    const ids = cell.src[0]?.from === 'compare' ? cell.src[0].ids : [];
    if (ids.length) {
      const done = new Set(rounds.filter((r) => r.k === 'lips' && r.s === 1).map((r) => r.x));
      list = ids.map((id) => ({ id, label: CMP_NAME[id] || id, href: `#/practice/lipread/compare?pair=${id}`, done: done.has(id) }));
      def = (list.find((x) => !x.done) || list[0]).id;
    } else if (n === 4) list = [{ id: 'word', label: '낱말 고르기', href: '#/practice/lipread' }, { id: 'quiz', label: GAME_SHORT.quiz, href: gameHref('quiz') }];
    else if (n === 5) list = [{ id: 'sent', label: '문장 읽기', href: '#/practice/lipread/sentence' }];
  } else if (c === 3) {
    if (isListenCell(cell)) list = [{ id: 'mix', label: '자동 섞기', href: `#/practice/listen?mix=${n}` }];
    else list = [{ id: 'talk', label: '상황 대화', href: '#/practice/stages?t=talk' }];
    for (const k of cell.extra) if (GAMES[k]) list.push({ id: k, label: GAME_SHORT[k] || GAMES[k].name, href: gameHref(k) });
  } else if (c === 4) {
    if (n === 1) {
      const by = (() => { try { return recordsOf('speak', { rounds }); } catch { return {}; } })();
      const d = (s) => (by[s]?.rounds?.length || 0) >= 2;
      // 목소리 공(크기·높낮이)과 길이와 박자 판 모두 여기서 들어간다(SPEAKSHOT 1번: 박자 판으로 가는 길이 없던 문제)
      list = [{ id: 'loud', label: '목소리 공 · 크기', href: '#/play/ball?lv=1', done: d(1) }, { id: 'pitch', label: '목소리 공 · 높낮이', href: '#/play/ball?lv=2', done: d(2) }, { id: 'beat', label: '길이와 박자', href: '#/practice/speak/rhythm', done: d(3) }];
      def = (list.find((x) => !x.done) || list[0]).id;
    } else if (n === 2) list = [{ id: 'vowel', label: '모음 만들기', href: '#/practice/speak/vowel' }];
    else if (n === 3 || n === 4) {
      const s = n === 3 ? 6 : 7; const did = new Set(rounds.filter((r) => r.k === 'speak' && r.s === s).map((r) => r.x));
      list = (BOARDS[n] || []).map((b) => ({ id: b.id, label: n === 3 ? b.set.join('·') : b.name, href: `#/practice/speak?w=${n}&${n === 3 ? 'pair' : 'b'}=${b.id}`, done: did.has(b.id) }));
      let worst = ''; if (n === 3) { try { worst = worstListenPair(3) || ''; } catch { worst = ''; } }
      def = pickBoard(n, { worst, rounds })?.id || list[0]?.id || '';
    } else if (n === 5) list = [{ id: 'sent', label: '문장 읽기', href: '#/practice/speak' }];
    else if (n === 6) list = [{ id: 'mine', label: '내 상황 대화', href: '#/practice/my-situation' }];
  }
  return { list, def: def || list[0]?.id || '' };
}

/** 해당 없음 칸에서 가장 가까운 열린 단계 */
function nearestOpen(map, c, n) {
  const ok = (m) => map.rows[m - 1]?.cells[c - 1]?.status === 'open';
  for (let d = 1; d < 6; d += 1) { if (ok(n - d)) return n - d; if (ok(n + d)) return n + d; }
  return 0;
}

/** 계단 1~6: 지금 단계 위 얼굴, 이 연습을 통과한 단계는 파랑+체크, 해당 없음은 흐리게 */
function stairs(map, c, on) {
  const me = map.curRow;
  return `<div class="npl-stairs is-league nst-stairs is-many" role="group" aria-label="단계 고르기">${map.rows.map((r, i) => {
    const cell = r.cells[c - 1]; const isMe = r.n === me; const passed = cell.state === 'passed'; const na = cell.status === 'na';
    const tag = [passed ? '통과' : '', isMe ? '지금 여기' : '', na ? '이 연습 없음' : ''].filter(Boolean).join(', ');
    return `<button type="button" class="npl-stair${isMe ? ' is-me' : ''}${passed ? ' is-passed' : ''}${passed && !isMe ? ' is-rec' : ''}${na ? ' is-na' : ''}${r.n === on ? ' is-on' : ''}" style="--s:${((i * 4) / 5).toFixed(3)}" data-stage="${r.n}" aria-pressed="${r.n === on}" aria-label="${esc(`${r.n}단계 ${r.name}${tag ? `, ${tag}` : ''}`)}">${isMe ? `<span class="npl-stair__me">${ME_HEAD}</span>` : ''}<span class="npl-stair__body"><strong class="nst-stair__n n-num">${r.n}</strong>${passed ? `<span class="nst-stair__ok" aria-hidden="true">${nIcon('check')}</span>` : ''}<span class="npl-stair__foot"><span class="npl-stair__name">${esc(r.name)}</span></span></span></button>`;
  }).join('')}</div>`;
}

/** 낱자모(ㅅ·ㅈ)는 글꼴에서 완성 글자의 60% 높이라 작아 보인다 — 자모 덩어리만 감싸 CSS(.n-jamo)로 키운다. s 는 이미 esc 된 글 */
export const jamo = (s) => s.replace(/[ㄱ-ㆎ]+/g, (m) => `<span class="n-jamo">${m}</span>`);
/** 단추 html 안 글자에도 같은 처리 */
export const jamoBtn = (html) => html.replace(/<span>([^<]*)<\/span>/, (m, t) => `<span>${jamo(t)}</span>`);

/** '틀린 것만 다시': 과 칩 아래 따로 한 줄(피그마 40:2). 틀린 문제가 없으면 아예 그리지 않는다 */
export const wrongRow = (n, on) => (n ? `<button type="button" class="nst-wrong" data-lesson="wrong" aria-pressed="${on}" aria-label="틀린 것만 다시, ${n}문제"><span>틀린 것만 다시</span><span class="nst-wrong__n n-num" aria-hidden="true">${n}개</span></button>` : '');

const chip = (v, label, on, { done = false, dis = false } = {}) => `<button type="button" class="n-pick__opt nst-lesson" data-lesson="${esc(v)}" aria-pressed="${on}"${dis ? ' disabled' : ''}>${done ? `<span class="nst-lesson__ok" aria-hidden="true">${nIcon('check')}</span>` : ''}<span>${jamo(esc(label))}</span></button>`;

/**
 * 화면 html. st: { col, open, pick, back }. 돌려주는 값과 함께 st.on(보이는 단계)을 채운다.
 */
export function cellStageHtml(st) {
  const map = loadMap();
  const c = st.col; const col = COLS6[c - 1];
  const on = st.open >= 1 && st.open <= 6 ? st.open : map.curRow;
  st.on = on;
  const cell = map.rows[on - 1].cells[c - 1];
  const pos = map.cur ? `${map.curRow}단계 하는 중` : '모든 단계를 통과했어요';
  const title = `${on}단계 ${ROWS6[on - 1].name}`;
  let mid = ''; let rules = []; let go = ''; let goPin = '';
  if (cell.status === 'na') {
    const m = nearestOpen(map, c, on);
    // 빈 화면 대신: 한 줄 + 이 연습이 있는 단계 칩(누르면 그 단계로)
    const has = map.rows.filter((r) => r.cells[c - 1].status === 'open');
    mid = `<div><p class="nst-na n-t-body-b">이 단계는 ${esc(col.short === '입 모양' ? '입 모양' : col.name)} 연습이 없어요</p><div class="npl-games nst-pairs nst-lessons nst-na-go" role="group" aria-label="이 연습이 있는 단계">${has.map((r) => `<button type="button" class="n-pick__opt nst-lesson" data-jump="${r.n}" aria-pressed="false"><span>${r.n}단계 ${esc(r.name)}</span></button>`).join('')}</div></div>`;
    rules = [m ? `${col.short === '입 모양' ? '입 모양' : col.name} 연습은 ${m}단계 ${ROWS6[m - 1].name}에서 이어져요` : ''];
    go = m ? nButton({ label: `${m}단계 ${ROWS6[m - 1].name}${roParticle(ROWS6[m - 1].name)} 가기`, kind: 'main', attrs: { 'data-jump': m } }) : '';
  } else if (cell.status !== 'open') {
    mid = `<p class="nst-na n-t-body-b">곧 열려요</p>`;
    go = nButton({ label: '곧 열려요', kind: 'main', disabled: true });
  } else if (c === 1 && isListenCell(cell)) {
    // ① 소리 구별: 과(짝) 고르기 + 틀린 것만
    const lessons = listenLessons(on);
    const wrongN = wrongItems(on).length;
    let pick = st.pick;
    if (!pick || (pick !== 'wrong' && !lessons.some((l) => l.p.id === pick)) || (pick === 'wrong' && !wrongN)) {
      let pid = ''; try { pid = confusedOf(on)[0]?.pid || ''; } catch { pid = ''; }
      pick = lessons.some((l) => l.p.id === pid) ? pid : (listenPairOf(on)?.id || lessons[0]?.p.id || '');
    }
    st.pick = pick;
    mid = `<div><h2 class="npl-label">${PICK_H[1]}</h2><div class="npl-games nst-pairs nst-lessons" role="group" aria-label="${PICK_H[1]}">${lessons.map((l) => chip(l.p.id, l.label, pick === l.p.id, { done: pairDone(l.p.id) })).join('')}</div>${wrongRow(wrongN, pick === 'wrong')}</div>`;
    if (pick === 'wrong') go = nButton({ label: `틀린 것만 ${wrongN}문제 시작`, kind: 'main', href: `#/practice/listen?wrong=${on}`, attrs: { 'data-go': on } });
    else {
      const l = lessons.find((x) => x.p.id === pick);
      go = l ? nButton({ label: `${l.label} 시작`, kind: 'main', href: `#/practice/listen?unit=${l.p.unit}&pair=${l.p.id}`, attrs: { 'data-go': on, 'data-pin': l.p.id } }) : '';
      goPin = l ? l.p.id : '';
    }
    rules = [passLine(cell)];
  } else {
    const { list, def } = cellChoices(cell);
    const pick = list.some((x) => x.id === st.pick) ? st.pick : def;
    st.pick = pick;
    const cur = list.find((x) => x.id === pick) || list[0];
    mid = list.length ? `<div><h2 class="npl-label">${PICK_H[c]}</h2><div class="npl-games nst-pairs nst-lessons" role="group" aria-label="${PICK_H[c]}">${list.map((x) => chip(x.id, x.label, x.id === pick, { done: !!x.done })).join('')}</div></div>` : '';
    go = cur ? nButton({ label: `${cur.label} 시작`, kind: 'main', href: cur.href, attrs: { 'data-go': on } }) : '';
    rules = [passLine(cell)];
  }
  rules = rules.filter(Boolean).slice(0, 2);
  const second = '<a class="n-btn" href="#/records">기록 보기</a>';
  return {
    pin: goPin,
    html: playStart({
      title: `${col.short === '구별' ? '소리 구별' : col.short === '말하기' ? '말해 보기' : col.short === '소리만' ? '소리만 듣기' : '입 모양 보기'}`,
      exit: st.back, h: 374, ht: 660, cls: 'npl-rankin nst-rk nst-cell',
      topSide: `<span class="nst-pos npl-onlyphone">${esc(pos)}</span>`,
      under: `<p class="nst-pos-row npl-notphone"><span class="nst-pos">${esc(pos)}</span></p>`,
      art: stairs(map, c, on),
      parts: [
        `<h2 class="npl-first nst-title n-t-title">${esc(title)}</h2>`,
        mid,
        `<div class="npl-go">${nRules(rules)}<div class="npl-acts is-lean">${jamoBtn(go)}${second}</div></div>`,
      ],
    }),
  };
}
