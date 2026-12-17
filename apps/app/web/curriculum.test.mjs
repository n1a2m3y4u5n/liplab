// 커리큘럼 규칙(curriculum.js) 확인.  node web/curriculum.test.mjs
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
const C = await import('./curriculum.js');
const { relTag, ladderOf, pickPlace, pickNote, logRound, recentOf, stageHref, startLabel, jamoCount, gameMark, quizStageOfBand, RULE } = C;

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 14, 12);
let failed = 0;
const check = (name, fn) => { try { store.clear(); fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };
/** 듣기 답 n개: 짝 pid, ok 비율, 며칠에 나눠서 */
const listen = (pid, n, okRate, days = 2, t0 = NOW - 5 * DAY) => Array.from({ length: n }, (_, i) => ({ kind: 'listen', pid, ok: i < Math.round(n * okRate), n: 2, t: t0 + (i % days) * DAY + i * 1000 }));
const L = (events, profile = {}, extra = {}) => ladderOf('listen', { events, rounds: [], profile, now: NOW, listenRec: null, ...extra });

check('기록이 없으면 위치를 찍지 않고 시작 위치만(기본: 4단계 낱말과 숫자)', () => {
  const l = L([]);
  assert.equal(l.learning, true); assert.equal(l.here, null); assert.equal(l.start, 4); assert.equal(l.rec, 4);
  assert.match(l.why, /소리 체크 전이라 기본 4단계부터/);
});
check('소리 확인 시작점이 4(실생활)여도 시작은 4단계까지', () => {
  const l = L([], { startPoint: 4 });
  assert.equal(l.start, 4); assert.match(l.why, /소리 확인에서 고른 답을 보고 4단계/);
});
check('소리 확인 시작점 2 → 2단계(모음)', () => assert.equal(L([], { startPoint: 2 }).start, 2));
check('청력 정보가 고도면 1단계부터', () => {
  const l = L([], { lv1: '소리가 거의 들리지 않음' });
  assert.equal(l.start, 1); assert.match(l.why, /청력 정보에 맞춰/);
});
check('기록 4답은 아직 알아보는 중', () => assert.equal(L(listen('L2-0', 4, 1), { startPoint: 2 }).learning, true));

check('지금 여기 = 시작 단계부터 아직 익숙하지 않은 가장 낮은 단계(위 단계를 한 번 해 봐도 안 올라감)', () => {
  const ev = [...listen('L2-0', 6, 0.7), ...listen('L6-0', 3, 0)]; // 2단계 연습 중 + 6단계 한 번 눌러 봄
  const l = L(ev, { startPoint: 2 });
  assert.equal(l.here, 2); assert.equal(l.rec, 2);
  assert.equal(l.stages[5].state, 'tried');
  assert.match(l.why, /2단계 최근 9번 중|2단계 최근 6번 중/);
});
check('익숙함 = 12답 이상 · 2일 이상 · 85% 이상 → 다음 단계 추천, 이유는 횟수로', () => {
  const ev = listen('L2-0', 14, 13 / 14, 2);
  const l = L(ev, { startPoint: 2 });
  assert.equal(l.stages[1].state, 'passed'); assert.equal(l.here, 3); assert.equal(l.rec, 3);
  assert.equal(l.why, '2단계 최근 14번 중 13번 맞혔어요. 다음으로 권해요.');
});
check('하루에 몰아서 맞히면 아직 익숙함 아님(서로 다른 2일)', () => {
  const l = L(listen('L2-0', 14, 1, 1), { startPoint: 2 });
  assert.equal(l.here, 2); assert.notEqual(l.stages[1].state, 'passed');
});
check('30일이 지난 기록은 익숙함에 안 센다', () => {
  const l = L(listen('L2-0', 14, 1, 2, NOW - 40 * DAY), { startPoint: 2 });
  assert.equal(l.here, 2);
});
check('2지선다 최근 8답 이상이 찍기+10%p(60%) 미만이면 한 단계 아래를 권함', () => {
  const ev = [...listen('L2-0', 14, 1, 2), ...listen('L3-0', 10, 0.5, 2, NOW - 2 * DAY)];
  const l = L(ev, { startPoint: 2 });
  assert.equal(l.here, 3); assert.equal(l.rec, 2);
  assert.equal(l.why, '3단계는 조금 더 쌓고 가요. 2단계부터 권해요.');
});
check('2지선다 60%는 내려가지 않음(찍기 수준 판정 금지)', () => {
  const ev = [...listen('L2-0', 14, 1, 2), ...listen('L3-0', 10, 0.6, 2, NOW - 2 * DAY)];
  assert.equal(L(ev, { startPoint: 2 }).rec, 3);
});
check('위 단계를 익혔으면 기록 없는 아래 단계는 건너뛴 것으로', () => {
  const ev = listen('L3-0', 14, 1, 2); // 기본 시작 4단계 아래이지만 직접 3단계를 익힘
  const l = L(ev, { startPoint: 0 });
  assert.equal(l.start, 1); assert.equal(l.here, 4);
});
check('듣기 단계는 사다리 하나로: 모델이 다른 단계 짝을 골라도 추천·지금 여기는 그대로, 짝만 그 단계 것으로', () => {
  const ev = listen('L2-0', 6, 0.7);
  const l = L(ev, { startPoint: 2 }, { listenRec: { id: 'L3-1', why: 'model' } });
  assert.equal(l.rec, 2); assert.equal(l.here, 2); assert.doesNotMatch(l.why, /오늘의 학습과 같은 짝/);
  assert.equal(l.pair.unit, 'L2');
});
check('모델이 같은 단계 짝을 고르면 그 짝을 쓴다', () => {
  const ev = listen('L2-0', 6, 0.7);
  const l = L(ev, { startPoint: 2 }, { listenRec: { id: 'L3-1', why: 'model' } });
  const l3 = L([...listen('L2-0', 14, 13 / 14, 2), ...listen('L3-0', 6, 0.7, 2, NOW - 2 * DAY)], { startPoint: 2 }, { listenRec: { id: 'L3-1', why: 'model' } });
  assert.equal(l3.rec, 3); assert.equal(l3.pair.id, 'L3-1');
  assert.equal(stageHref('listen', 3, { pair: l3.pair, events: ev }), '#/practice/listen?unit=L3&pair=L3-1');
  assert.match(startLabel('listen', 3, { pair: l3.pair }), /^자음 .+ 시작$/);
  assert.ok(l);
});
check('실제 모델(listenRec 없이)도 사다리 단계 안의 짝만: 4단계 8답 6개 맞힘 → 추천 4단계, 지금 여기 4단계', () => {
  const t0 = NOW - 60_000;
  const ev = Array.from({ length: 8 }, (_, i) => ({ kind: 'listen', pid: 'L4-0', ok: i < 6, n: 3, t: t0 + i * 1000, item: 'x' }));
  const l = ladderOf('listen', { events: ev, rounds: [], profile: {}, now: NOW });
  assert.equal(l.rec, 4); assert.equal(l.here, 4); assert.equal(l.pair && ['L4', 'L7'].includes(l.pair.unit), true);
});
check('고른 짝(pin)이면 그 짝의 단계', () => {
  const l = L([], {}, { listenRec: { id: 'L5-0', why: 'pin' } });
  assert.equal(l.rec, 5); assert.match(l.why, /고르신/);
});

check('입 모양 3단계 문장 읽기: 열려 있고 주소가 있으며, 문장 답(sent)은 3단계 기록으로만 센다', () => {
  const l = ladderOf('lips', { events: [], rounds: [], profile: {}, now: NOW });
  assert.equal(l.rec, 1); assert.equal(l.stages[2].ready, true); assert.notEqual(l.stages[2].state, 'soon');
  assert.equal(stageHref('lips', 3), '#/practice/lipread/sentence'); assert.equal(startLabel('lips', 3), '문장 읽기 시작');
  const ev = (sent, i, ok = true) => ({ kind: 'lips', item: 'x', ok, t: NOW - (i % 2) * DAY - i * 1000, ...(sent ? { sent: 1 } : {}) });
  const events = [...Array.from({ length: 12 }, (_, i) => ev(true, i)), ev(false, 20, false)];
  const l2 = ladderOf('lips', { events, rounds: [], profile: {}, now: NOW });
  assert.equal(l2.stages[2].stat.n, 12); assert.equal(l2.stages[2].state, 'passed');
  assert.equal(l2.stages[1].stat.n, 1); assert.equal(l2.stages[1].stat.ok, 0);
});
check('상황 대화 3단계 시끄러운 곳: 짧은 대화 + 소음 주소, 판 기록 2번이면 익숙해요', () => {
  assert.equal(stageHref('talk', 3, { place: 'cafe', variant: 2 }), '#/practice/situation?place=cafe&len=short&v=2&noise=1');
  assert.equal(stageHref('talk', 1, { place: 'cafe' }), '#/practice/situation?place=cafe&len=short&v=0');
  assert.equal(startLabel('talk', 3, { placeName: '카페' }), '카페에서 시끄러운 곳 대화 시작');
  logRound({ k: 'talk', s: 3, x: 'cafe' }, NOW - DAY); logRound({ k: 'talk', s: 3, x: 'bank' }, NOW - 1000);
  const l = ladderOf('talk', { events: [], profile: {}, now: NOW });
  assert.equal(l.stages[2].ready, true); assert.equal(l.stages[2].state, 'passed');
});
check('입 모양 비교: 서로 다른 4짝을 보면 다음(낱말 고르기)을 제안', () => {
  ['o-u', 'u-yu', 'ba-ma', 'ba-pa'].forEach((x, i) => logRound({ k: 'lips', s: 1, x }, NOW - DAY + i));
  const l = ladderOf('lips', { events: [], profile: {}, now: NOW });
  assert.equal(l.here, 2); assert.equal(l.rec, 2); assert.match(l.why, /1단계에서 4짝을 봤어요\. 다음 단계도 해 볼래요\?/);
});
check('고른 단계 한 줄: 위는 경고, 아래는 복습으로 좋아요, 추천이면 없음', () => {
  const l = ladderOf('route', { events: [], rounds: [], profile: {}, now: NOW });
  assert.equal(pickNote(l, 1), ''); assert.equal(pickNote(l, 3), '추천보다 2단계 위예요. 어려우면 언제든 내려가도 돼요.');
  const l2 = { ...l, rec: 3 }; assert.equal(pickNote(l2, 1), '복습으로 좋아요.');
  assert.equal(relTag(l, 3), '두 단계 위'); assert.equal(relTag(l2, 1), '두 단계 아래'); assert.equal(relTag(l, l.rec), '');
});
check('놀이: 판 기록으로 위치(12문제·2일·85%)', () => {
  logRound({ k: 'route', s: 1, n: 6, ok: 6 }, NOW - 2 * DAY); logRound({ k: 'route', s: 1, n: 6, ok: 5 }, NOW - DAY);
  const l = ladderOf('route', { events: [], profile: {}, now: NOW });
  assert.equal(l.here, 2); assert.equal(l.why, '1단계 최근 12번 중 11번 맞혔어요. 다음으로 권해요.');
  assert.deepEqual(gameMark('route', { events: [], profile: {}, now: NOW }), { total: 4, at: 2 });
  assert.equal(stageHref('route', 2), '#/play/route?band=2');
});
check('상황 대화: 끝까지 2번 하면 긴 대화를 제안, 주소에 장소·길이·대화 번호', () => {
  logRound({ k: 'talk', s: 1, x: 'bank' }, NOW - DAY); logRound({ k: 'talk', s: 1, x: 'cafe' }, NOW - 1000);
  const l = ladderOf('talk', { events: [], profile: {}, now: NOW });
  assert.equal(l.rec, 2); assert.match(l.why, /1단계를 2번 끝까지 했어요/);
  assert.equal(stageHref('talk', 2, { place: 'hospital', variant: 1 }), '#/practice/situation?place=hospital&len=long&v=1');
  assert.deepEqual(recentOf('talk'), ['cafe', 'bank']);
});
check('말하기: 목소리 공 1단계 판이 말하기 1단계 기록으로도 센다', () => {
  logRound({ k: 'ball', s: 1 }, NOW - 2000); logRound({ k: 'ball', s: 1 }, NOW - 1000);
  const l = ladderOf('speak', { events: [], profile: {}, now: NOW });
  assert.equal(l.stages[0].state, 'passed'); assert.equal(l.rec, 2);
});

check('말하기: 길이와 박자·모음 만들기는 열려 있고, 판 기록으로 해 봤어요·익숙해요', () => {
  const l0 = ladderOf('speak', { events: [], profile: {}, now: NOW });
  assert.equal(l0.stages[2].ready, true); assert.equal(l0.stages[3].ready, true);
  assert.equal(stageHref('speak', 3), '#/practice/speak/rhythm'); assert.equal(stageHref('speak', 4), '#/practice/speak/vowel');
  logRound({ k: 'speak', s: 3, n: 5, ok: 3 }, NOW - 1000);
  assert.equal(ladderOf('speak', { events: [], profile: {}, now: NOW }).stages[2].state, 'tried');
  logRound({ k: 'speak', s: 3, n: 5, ok: 4 }, NOW - 500);
  assert.equal(ladderOf('speak', { events: [], profile: {}, now: NOW }).stages[2].state, 'passed');
});
check('말하기: 박자·모음 문항 기록(sk)은 5단계 문장 수로 세지 않는다', () => {
  const ev = [{ kind: 'speak', t: NOW - 3000, sk: 'rhythm' }, { kind: 'speak', t: NOW - 2000, sk: 'vowel' }, { kind: 'speak', t: NOW - 1000 }];
  const l = ladderOf('speak', { events: ev, rounds: [], profile: {}, now: NOW });
  assert.equal(l.stages[4].stat.tries, 1);
});

check('장소 자동: 안 해 본 곳 먼저, 최근 한 곳은 뒤로, 다른 장소로는 지금 곳을 뺀다', () => {
  const items = [{ id: 'a', text: '' }, { id: 'b', text: '' }, { id: 'c', text: '' }];
  const p = pickPlace(items, { recent: ['a', 'b'], day: 1 });
  assert.equal(p.id, 'c'); assert.equal(p.why, 'new');
  assert.notEqual(pickPlace(items, { recent: ['a', 'b'], not: ['c'], day: 1 }).id, 'c');
  assert.equal(pickPlace(items, { recent: ['c', 'b', 'a'], day: 1 }).id, 'a'); // 모두 해 봤으면 가장 오래전 곳
});
check('장소 자동: 헷갈린 소리가 많이 나오는 곳에 점수', () => {
  const items = [{ id: 'x', text: '가나다' }, { id: 'y', text: '사자 수저 주세요' }];
  const p = pickPlace(items, { recent: ['x', 'y'].reverse(), weak: ['ㅅ', 'ㅈ'], day: 3 });
  assert.equal(p.id, 'y');
  assert.equal(jamoCount('사자', ['ㅅ', 'ㅈ']), 2);
});
check('입모양 퀴즈 b → 단계(빠르기)', () => { assert.deepEqual([1, 2, 3, 4].map(quizStageOfBand), [1, 2, 2, 3]); });
check('판 기록은 최대 개수까지만', () => {
  for (let i = 0; i < RULE.maxRounds + 5; i++) logRound({ k: 'quiz', s: 1, n: 1, ok: 1 }, NOW - i);
  assert.equal(JSON.parse(store.get('liplab.curr.v1')).rounds.length, RULE.maxRounds);
});

check('자동 섞기: 안 해 본 짝·자주 틀린 짝이 무겁고, 문항마다 짝 id가 달려 주제별로 기록된다', () => {
  const ps = C.mixPlan(4, []);
  assert.ok(ps.length >= 2);
  const [a, b] = ps.map((x) => x.p.id);
  const ev = [...listen(a, 8, 1, 2, NOW - DAY), ...listen(b, 8, 0.25, 2, NOW - DAY)];
  const plan = C.mixPlan(4, ev);
  const w = Object.fromEntries(plan.map((x) => [x.p.id, x.w]));
  assert.ok(w[b] > w[a], '자주 틀린 짝이 더 무겁다');
  assert.ok(plan.filter((x) => ![a, b].includes(x.p.id)).every((x) => x.w > w[a]), '안 해 본 짝이 익숙한 짝보다 무겁다');
  let r = 0; const rand = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; };
  const items = C.mixItems(4, { total: 8, events: ev, rand });
  assert.equal(items.length, 8);
  assert.ok(new Set(items.map((x) => x.pid)).size >= 2, '짝이 둘 이상 섞인다');
  for (const it of items) { assert.ok(it.pid && it.answer && it.options.includes(it.answer)); assert.equal(C.stageOfUnit(ps.find((x) => x.p.id === it.pid).p.unit), 4); }
  const one = C.mixItems(4, { total: 8, events: ev, rand: () => 0 });
  assert.ok(new Set(one.map((x) => x.pid)).size >= 2, '난수가 한쪽으로 쏠려도 둘 이상');
  // 섞기 문항 기록(pid 달림)은 사다리 단계 기록으로 그대로 들어간다
  const lad = L(items.map((it, i) => ({ kind: 'listen', pid: it.pid, ok: true, n: 2, t: NOW - 1000 + i })));
  assert.equal(lad.stages[3].stat.ever, 8);
});

/* ───── 6단계 × 3칸 지도(CURR6 → CURR7: 소리 구별 + 소리만 = 듣기) ───── */
const M = (events = [], extra = {}) => C.mapOf({ events, rounds: [], profile: {}, now: NOW, passes: {}, ...extra });
const ev = (pid, n, okRate, { mix = false, days = 2, t0 = NOW - 5 * DAY } = {}) => listen(pid, n, okRate, days, t0).map((e) => (mix ? { ...e, mix: 1 } : e));

check('지도는 6단계 × 3칸(듣기·입 모양 보기·말해 보기), 칸 id 는 고유하고 s<단계>.<칸> 꼴', () => {
  assert.equal(C.STAGES6.length, 6);
  const ids = C.STAGES6.flatMap((r) => r.cells.map((x) => x.id));
  assert.equal(ids.length, 18); assert.equal(new Set(ids).size, 18);
  for (const id of ids) assert.match(id, /^s[1-6]\.(listen|lips|speak)$/);
  assert.deepEqual(C.COLS6.map((c) => c.name), ['듣기', '입 모양 보기', '말해 보기']);
});
check('옛 칸 id(sN.distinguish·sN.listen-pair·sN.listen-only)는 새 듣기 칸으로 읽는다', () => {
  for (const old of ['s3.distinguish', 's3.listen-pair', 's3.listen-only']) { assert.equal(C.normCellId(old), 's3.listen'); assert.equal(C.cellOf(old).id, 's3.listen'); }
  assert.equal(C.normCellId('s3.lips'), 's3.lips'); assert.equal(C.normCellId('s2.speak'), 's2.speak');
});
check('단계 화면 주소 값: 새 ?c=1 듣기·2 입 모양·4 말해 보기, 옛 ?c=3(소리만)은 듣기 섞어서', () => {
  assert.deepEqual(C.colOfParam('1'), { c: 1, pick: '' });
  assert.deepEqual(C.colOfParam('2'), { c: 2, pick: '' });
  assert.deepEqual(C.colOfParam('3'), { c: 1, pick: 'mix' });
  assert.deepEqual(C.colOfParam('4'), { c: 3, pick: '' });
  assert.equal(C.colOfParam('5'), null); assert.equal(C.colOfParam(null), null);
  assert.deepEqual([1, 2, 3].map(C.colParam), [1, 2, 4], '타일 주소는 옛 ?c=3 과 겹치지 않게');
});
check('곧 열려요 칸은 이제 없고(3·4단계 ④ 열림, SPEAK34), 1·6단계 ② 해당 없음', () => {
  assert.equal(C.cellOf('s3.speak').status, 'open'); assert.equal(C.cellOf('s4.speak').status, 'open');
  assert.equal(C.STAGES6.flatMap((r) => r.cells).filter((x) => x.status === 'soon').length, 0);
  assert.equal(C.cellOf('s1.lips').status, 'na'); assert.equal(C.cellOf('s6.lips').status, 'na');
  const m = M(); assert.equal(m.cells.find((x) => x.id === 's3.speak').state, 'open'); assert.equal(m.cells.find((x) => x.id === 's1.lips').state, 'na');
});
check('3·4단계 ④ 낱말 말하기: 판 수(3판)로 통과, 낱말 답(sk)은 5단계 ④ 문장 읽기로 세지 않는다', () => {
  const r = (s, x, i) => ({ t: NOW - DAY + i * 1000, k: 'speak', s, n: 6, ok: 5, x });
  const words = [6, 7].flatMap((s) => [1, 2, 3].map((_, i) => ({ t: NOW - DAY + i, kind: 'speak', item: '사자', ok: true, sk: s === 6 ? 'cons' : 'word', x: 'L3-4' })));
  const m = C.mapOf({ events: words, rounds: [r(6, 'L3-4', 0), r(6, 'L3-5', 1), r(7, 'w4-1', 2)], profile: {}, now: NOW, passes: {} });
  const c3 = m.cells.find((x) => x.id === 's3.speak'); const c4 = m.cells.find((x) => x.id === 's4.speak'); const c5 = m.cells.find((x) => x.id === 's5.speak');
  assert.equal(c3.stat.tries, 2); assert.notEqual(c3.state, 'passed'); assert.equal(c4.stat.tries, 1); assert.equal(c5.stat.ever, 0);
  const m2 = C.mapOf({ events: [], rounds: [r(6, 'L3-4', 0), r(6, 'L3-5', 1), r(6, 'L3-4', 2)], profile: {}, now: NOW, passes: {} });
  assert.equal(m2.cells.find((x) => x.id === 's3.speak').state, 'passed');
  assert.equal(C.cellProgress(c3).enough, 3); assert.match(C.passLine(c3), /3단계 말해 보기 통과까지 1판 더 남았어요/);
});
check('3단계 ④ 주소: 기본 ?w=3, 3단계 자음 짝을 주면 그 짝 판, 다른 단계 짝은 무시', () => {
  const c = C.cellOf('s3.speak');
  assert.equal(C.cellHref(c), '#/practice/speak?w=3');
  assert.equal(C.cellHref(c, { pid: 'L3-4' }), '#/practice/speak?w=3&pair=L3-4');
  assert.equal(C.cellHref(c, { pid: 'L2-0' }), '#/practice/speak?w=3');
  assert.equal(C.cellHref(C.cellOf('s4.speak')), '#/practice/speak?w=4');
  assert.deepEqual(C.cellWords(c), ['사자', '주사', '치마']);
});
check('지금 칸이 3단계 말해 보기를 건너뛰지 않는다: 3단계 듣기·입 모양 통과면 지금 = 3단계 말해 보기, 오늘 추천에도 나온다', () => {
  const passes = { 's3.listen': { t: NOW }, 's3.lips': { t: NOW } };
  const m = M([], { passes, profile: { startPoint: 1 } });
  assert.equal(m.cur, 's3.speak');
  const plan = C.todayPlan({ events: [], rounds: [], profile: { startPoint: 1 }, now: NOW, passes });
  assert.equal(plan[0].id, 's3.speak'); assert.equal(plan[0].href, '#/practice/speak?w=3');
  // 틀린 짝이 있으면 그 짝 낱말 판으로
  const bad = Array.from({ length: 4 }, (_, i) => ({ kind: 'listen', pid: 'L3-5', ok: false, n: 2, t: NOW - DAY + i, item: '자', chosen: '차' }));
  const plan2 = C.todayPlan({ events: bad, rounds: [], profile: { startPoint: 1 }, now: NOW, passes });
  assert.ok(plan2.some((x) => x.id === 's3.speak' && x.href === '#/practice/speak?w=3&pair=L3-5'));
});
check('catalog(): 해당 없음은 빼고 16칸, 열린 칸은 시작 주소가 있다(듣기 칸 기본 = 섞어서 판)', () => {
  const cat = C.catalog();
  assert.equal(cat.length, 16);
  for (const x of cat) { assert.ok(x.id && x.title && x.name); if (x.status === 'open') assert.match(x.href, /^#\//); else assert.equal(x.href, ''); }
  assert.equal(cat.find((x) => x.id === 's3.listen').href, '#/practice/listen?mix=3');
  assert.equal(cat.find((x) => x.id === 's3.listen').title, '3단계 자음 · 듣기');
  assert.equal(C.cellHref(C.cellOf('s3.listen'), { pid: 'L3-4' }), '#/practice/listen?unit=L3&pair=L3-4', '그 단계 짝을 주면 그 짝 판');
  assert.equal(C.cellHref(C.cellOf('s3.listen'), { pid: 'L2-0' }), '#/practice/listen?mix=3', '다른 단계 짝은 무시');
});
check('듣기 기록: 짝 판·섞어서 판 첫 시도 답을 한 칸(듣기)으로 모두 센다', () => {
  const m = M([...ev('L3-4', 6, 1), ...ev('L3-4', 4, 1, { mix: true })]);
  const st = m.cells.find((x) => x.id === 's3.listen').stat;
  assert.equal(st.ever, 10); assert.equal(st.mix, 4);
});
// 섞어서 판 한 판(8문제)을 기간 안 마지막 날에 더한 기록
const mixRound = (pid = 'L2-1', ok = 1, t = NOW - DAY) => ev(pid, 8, ok, { mix: true, days: 1, t0: t });
check('듣기 통과: RULE 그대로(12답·85%·2일) + 기간 안에 섞어서 판이 1판 이상', () => {
  // 한 짝만 연습: 숫자는 다 채워도 섞어서 판이 없으면 통과 아님(한 짝만 연습해 통과하는 것 막기)
  const pairOnly = M(ev('L2-0', 14, 13 / 14));
  const c = pairOnly.cells.find((x) => x.id === 's2.listen');
  assert.notEqual(c.state, 'passed'); assert.equal(c.stat.mixMissing, true);
  assert.equal(C.passLine(c), '2단계 듣기 통과까지 섞어서 한 판 남았어요');
  // 섞어서 판을 더하면 통과
  assert.equal(M([...ev('L2-0', 14, 1, { t0: NOW - 10 * DAY }), ...mixRound()]).cells.find((x) => x.id === 's2.listen').state, 'passed');
  // 섞어서만 해도 RULE 을 채우면 통과
  assert.equal(M(ev('L2-0', 14, 1, { mix: true })).cells.find((x) => x.id === 's2.listen').state, 'passed');
  // 하루에 몰아서·12답 미만은 그대로 통과 아님
  assert.notEqual(M(ev('L2-0', 14, 1, { days: 1, mix: true })).cells.find((x) => x.id === 's2.listen').state, 'passed');
  assert.notEqual(M(ev('L2-0', 11, 1, { mix: true })).cells.find((x) => x.id === 's2.listen').state, 'passed');
  // 섞어서 판이 센 답(최근 20답) 밖으로 밀려나면 다시 필요
  const old = [...mixRound('L2-1', 1, NOW - 20 * DAY), ...ev('L2-0', 20, 1, { t0: NOW - 6 * DAY })];
  assert.equal(M(old).cells.find((x) => x.id === 's2.listen').stat.mixMissing, true);
  assert.deepEqual(C.RULE, { window: 20, recentDays: 30, passN: 12, passAcc: 0.85, passDays: 2, hardN: 8, hardMargin: 0.1, learnN: 5, ticks: 8, maxRounds: 400 });
});
check('듣기 통과: 남은 조건은 통과까지 문장에 사실대로', () => {
  const few = M(ev('L3-4', 9, 1, { days: 1 })).cells.find((x) => x.id === 's3.listen');
  assert.equal(C.passLine(few), '3단계 듣기 통과까지 3문제·1일·섞어서 한 판 더 남았어요');
  const mixed = M(ev('L3-4', 9, 1, { days: 1, mix: true })).cells.find((x) => x.id === 's3.listen');
  assert.equal(C.passLine(mixed), '3단계 듣기 통과까지 3문제·1일 더 남았어요');
  const low = M(ev('L3-4', 14, 0.7)).cells.find((x) => x.id === 's3.listen');
  assert.equal(C.passLine(low), '맞힌 비율이 85% 이상이고 섞어서 한 판을 하면 3단계 듣기 통과예요');
  assert.deepEqual([C.cellProgress(few).needMix, C.cellProgress(few).mixLeft, C.cellProgress(mixed).mixLeft], [true, 1, 0]);
});
check('1단계·6단계 듣기는 짝/섞기 구분 없이 그 단계 듣기 판으로만 센다(섞어서 조건 없음)', () => {
  assert.equal(C.cellOf('s1.listen').needMix, false); assert.equal(C.cellOf('s6.listen').needMix, false);
  for (const n of [2, 3, 4, 5]) assert.equal(C.cellOf(`s${n}.listen`).needMix, true);
  assert.equal(M(ev('L0-1', 14, 1)).cells.find((x) => x.id === 's1.listen').state, 'passed');
  assert.equal(M(ev('L6-1', 14, 1)).cells.find((x) => x.id === 's6.listen').state, 'passed');
  assert.equal(C.passLine(M(ev('L6-1', 9, 1, { days: 1 })).cells.find((x) => x.id === 's6.listen')), '6단계 듣기 통과까지 3문제·1일 더 남았어요');
});
check('지금 칸: 기록이 없으면 시작 단계(기본 4단계)의 듣기, 소리 확인 시작점 2면 2단계 듣기', () => {
  assert.equal(M().cur, 's4.listen'); assert.equal(M().learning, true);
  assert.equal(M([], { profile: { startPoint: 2 } }).cur, 's2.listen');
});
check('지금 칸은 단계 안에서 듣기→입 모양→말해 보기 차례로, 통과한 칸은 건너뛴다', () => {
  const passes = { 's3.listen': { t: NOW } };
  const m = M(ev('L3-4', 3, 0.6, { mix: true }), { passes, profile: { startPoint: 1 } });
  // 1·2단계는 기록이 없고 위(3단계)를 통과했으므로 건너뛴다
  assert.equal(m.cur, 's3.lips'); assert.equal(m.curRow, 3);
  assert.equal(m.cells.find((x) => x.id === 's3.lips').state, 'now');
  assert.equal(M(ev('L3-4', 3, 0.6), { profile: { startPoint: 1 }, passes: { 's2.listen': { t: NOW }, 's2.lips': { t: NOW }, 's2.speak': { t: NOW } } }).cur, 's3.listen');
});
check('통과 저장: 새로 통과한 칸을 날짜와 저장하고, 30일 지나 기록 창에서 빠져도 통과로 남는다', () => {
  const events = [...ev('L2-0', 6, 1), ...ev('L2-1', 8, 1, { mix: true })];
  const m = C.mapOf({ events, rounds: [], profile: {}, now: NOW });
  assert.deepEqual(C.notePasses(m, NOW), ['s2.listen']);
  assert.ok(C.savedPasses()['s2.listen']);
  const later = C.mapOf({ events, rounds: [], profile: {}, now: NOW + 60 * DAY });
  assert.equal(later.cells.find((x) => x.id === 's2.listen').state, 'passed');
  assert.deepEqual(C.notePasses(later, NOW + 60 * DAY), [], '두 번 저장하지 않는다');
});
check('저장소 이전 m7: 옛 소리만 통과 → 듣기 통과, 옛 소리 구별만 통과 → 통과 아님(기록으로 다시 셈), 6단계는 어느 쪽이든', () => {
  const T1 = NOW - 9 * DAY; const T2 = NOW - 8 * DAY;
  store.set('liplab.curr.v1', JSON.stringify({ m6: 1, rounds: [{ t: NOW - DAY, k: 'quiz', s: 1, n: 1, ok: 1 }], cells: {
    's2.distinguish': { t: T1, by: 'rule' }, 's2.listen-only': { t: T2, by: 'rule' }, // 둘 다 → 통과(소리만 날짜)
    's3.distinguish': { t: T1, by: 'rule' }, // 소리 구별만 → 통과 아님
    's4.listen-only': { t: T2, by: 'old' }, // 소리만만 → 통과
    's6.distinguish': { t: T1, by: 'rule' }, // 6단계 → 통과
    's3.lips': { t: T1, by: 'rule' }, 's1.speak': { t: T1, by: 'old' },
  } }));
  const saved = C.savedPasses(); // 읽을 때 옮긴다
  assert.deepEqual(Object.keys(saved).sort(), ['s1.speak', 's2.listen', 's3.lips', 's4.listen', 's6.listen']);
  assert.equal(saved['s2.listen'].t, T2); assert.equal(saved['s4.listen'].by, 'old'); assert.equal(saved['s6.listen'].t, T1);
  const raw = JSON.parse(store.get('liplab.curr.v1'));
  assert.equal(raw.m7, 1); assert.equal(raw.rounds.length, 1, '판 기록은 그대로');
  assert.ok(!Object.keys(raw.cells).some((id) => /distinguish|listen-only/.test(id)), '옛 id 는 지운다');
  // 소리 구별만 통과였던 3단계: 기록(events)이 있으면 진행은 다시 센다(짝 판 14답 → 섞어서 한 판만 남음)
  const m = C.mapOf({ events: ev('L3-4', 14, 1), rounds: [], profile: { startPoint: 1 }, now: NOW });
  const c3 = m.cells.find((x) => x.id === 's3.listen');
  assert.notEqual(c3.state, 'passed'); assert.equal(c3.stat.n, 14); assert.equal(C.passLine(c3), '3단계 듣기 통과까지 섞어서 한 판 남았어요');
  // 한 번만 돈다
  assert.deepEqual(C.migrateCells(), []);
});
check('옛 기록 옮기기: 옛 듣기 2단계·독화 1단계·상황 대화를 익혔으면 새 칸 통과로, 기록은 그대로', () => {
  const events = ev('L2-0', 14, 1);
  const rounds = [{ t: NOW - DAY, k: 'lips', s: 1, n: 1, ok: 1, x: 'o-u' }, { t: NOW - DAY, k: 'lips', s: 1, n: 1, ok: 1, x: 'u-yu' }, { t: NOW - DAY, k: 'lips', s: 1, n: 1, ok: 1, x: 'ba-ma' }, { t: NOW - DAY, k: 'lips', s: 1, n: 1, ok: 1, x: 'sa-ja' },
    { t: NOW - DAY, k: 'talk', s: 1, n: 1, ok: 1, x: 'cafe' }, { t: NOW - 2 * DAY, k: 'talk', s: 1, n: 1, ok: 1, x: 'bank' }];
  store.set('liplab.r5.learn.v1', JSON.stringify({ events }));
  store.set('liplab.curr.v1', JSON.stringify({ rounds }));
  const before = store.get('liplab.r5.learn.v1');
  const moved = C.migrateLegacy({ events, rounds, profile: { startPoint: 2 }, now: NOW });
  for (const id of ['s2.listen', 's2.lips', 's3.lips', 's6.listen']) assert.ok(moved.includes(id), id);
  assert.ok(!moved.includes('s3.listen'));
  assert.equal(store.get('liplab.r5.learn.v1'), before, '학습 기록은 건드리지 않는다');
  assert.equal(C.readRounds().length, rounds.length, '판 기록도 그대로');
  assert.deepEqual(C.migrateLegacy({ events, rounds, now: NOW }), [], '한 번만 돈다');
  assert.equal(C.mapOf({ events: [], rounds: [], profile: {}, now: NOW }).cells.find((x) => x.id === 's2.listen').state, 'passed');
});
check('내 상황 대화(x: mine)는 6단계 말해 보기 칸에만, 옛 상황 대화 사다리·6단계 듣기에는 안 센다', () => {
  const rounds = [{ t: NOW - DAY, k: 'talk', s: 1, n: 1, ok: 1, x: 'mine' }, { t: NOW - 2 * DAY, k: 'talk', s: 1, n: 1, ok: 1, x: 'mine' }];
  const m = C.mapOf({ events: [], rounds, profile: {}, now: NOW, passes: {} });
  assert.equal(m.cells.find((x) => x.id === 's6.speak').state, 'passed');
  assert.equal(m.cells.find((x) => x.id === 's6.listen').stat.ever, 0);
  assert.equal(C.ladderOf('talk', { events: [], rounds, profile: {}, now: NOW }).stages[0].stat.tries, 0);
});
check('todayPlan: 3개, 틀린 짝이 있으면 그 짝(듣기 칸, 짝 판)이 맨 앞, 그다음 지금 칸부터 입 모양→말해 보기', () => {
  const passes = { 's3.lips': { t: NOW } };
  const events = [...ev('L3-4', 8, 0.5), ...ev('L3-1', 2, 0.5)];
  const plan = C.todayPlan({ events, rounds: [], profile: { startPoint: 1 }, now: NOW, passes });
  assert.equal(plan.length, 3);
  assert.equal(plan[0].why, 'wrong'); assert.equal(plan[0].id, 's3.listen'); assert.equal(plan[0].pid, 'L3-4');
  assert.equal(plan[0].href, '#/practice/listen?unit=L3&pair=L3-4');
  assert.equal(plan[1].id, 's3.speak'); // 듣기는 이미 1번 줄. 3단계 말해 보기는 틀린 짝 L3-4 낱말 판으로
  assert.equal(plan[1].href, '#/practice/speak?w=3&pair=L3-4');
  assert.equal(plan[2].stage, 4);
  const ids = C.catalog().map((x) => x.id); for (const p of plan) assert.ok(ids.includes(p.id), '카탈로그 id 만 쓴다');
});
check('todayPlan: 틀린 짝이 없으면 지금 칸(듣기, 섞어서 판) + 같은 단계 다음 칸', () => {
  const plan = C.todayPlan({ events: [], rounds: [], profile: { startPoint: 2 }, now: NOW, passes: {} });
  assert.deepEqual(plan.map((x) => [x.id, x.why]), [['s2.listen', 'now'], ['s2.lips', 'next'], ['s2.speak', 'next']]);
  assert.equal(plan[0].href, '#/practice/listen?mix=2');
});
check('자주 헷갈린 짝과 조사(ㅈ으로 · ㄹ로 · 사과로 · 선으로)', () => {
  const events = [{ kind: 'listen', pid: 'L3-4', ok: false, pair: ['ㅅ', 'ㅈ'], n: 2, t: NOW - DAY }, { kind: 'listen', pid: 'L3-4', ok: false, pair: ['ㅅ', 'ㅈ'], n: 2, t: NOW - DAY }, { kind: 'listen', pid: 'L3-4', ok: false, pair: ['ㅈ', 'ㅅ'], n: 2, t: NOW - DAY }];
  const c = C.confusedOf(3, { events, now: NOW });
  assert.deepEqual(c.map((x) => [x.heard, x.as, x.n]), [['ㅅ', 'ㅈ', 2], ['ㅈ', 'ㅅ', 1]]);
  assert.equal(C.roParticle('ㅈ'), '으로'); assert.equal(C.roParticle('ㄹ'), '로'); assert.equal(C.roParticle('사과'), '로'); assert.equal(C.roParticle('선'), '으로'); assert.equal(C.roParticle('ㅏ'), '로');
});
check('통과까지 숫자: 문제 칸은 푼 문제·맞힌 비율·연습한 날', () => {
  const m = M(ev('L3-4', 9, 0.78, { mix: true, days: 1 }));
  const p = C.cellProgress(m.cells.find((x) => x.id === 's3.listen'));
  assert.deepEqual([p.n, p.needN, p.days, p.needDays, p.needAcc], [9, 12, 1, 2, 85]);
  assert.equal(p.acc, 78);
});

check('듣기 과: 번호(no)는 자료 순서대로 3-1, 3-2 …(코드용), 화면 이름(label)은 번호 없이 실제 짝(PRACT4)', () => {
  const ls = C.listenLessons(3);
  assert.ok(ls.length >= 2); assert.equal(ls[0].no, '3-1'); assert.ok(!/\d-\d/.test(ls[0].label)); assert.equal(ls[0].label, ls[0].p.set.slice(0, 3).join('·'));
  for (const l of ls) assert.equal(C.stageOfUnit(l.p.unit), 3);
});
check('틀린 것만: 최근 틀렸고 그 뒤 다시 맞히지 않은 실제 문항만', () => {
  const p = C.listenLessons(3)[0].p; const a = p.items[0].answer; const b = p.items[1]?.answer || a;
  const events = [{ kind: 'listen', pid: p.id, item: a, ok: false, n: 2, t: NOW - 3 * DAY }, { kind: 'listen', pid: p.id, item: b, ok: false, n: 2, t: NOW - 2 * DAY }, { kind: 'listen', pid: p.id, item: b, ok: true, n: 2, t: NOW - DAY }, { kind: 'listen', pid: p.id, item: a, ok: false, n: 2, t: NOW - 40 * DAY }];
  const w = C.wrongItems(3, { events, now: NOW });
  assert.equal(w.length, a === b ? 0 : 1); if (a !== b) { assert.equal(w[0].answer, a); assert.equal(w[0].pid, p.id); }
  assert.deepEqual(C.wrongItems(2, { events, now: NOW }), []);
});
check('틀린 것만: 소리만 다시에서 맞힌 문항은 빠지고, 통과 집계는 첫 시도만', () => {
  const p = C.listenLessons(3)[0].p; const a = p.items[0].answer; const b = p.items[1]?.answer;
  assert.ok(b && a !== b);
  const first = (item, t) => ({ kind: 'listen', pid: p.id, item, ok: false, n: 2, t });
  const events = [first(a, NOW - 2 * DAY), first(b, NOW - 2 * DAY + 1000),
    { kind: 'listen', pid: p.id, item: a, ok: true, retest: true, hint: 1, of: NOW - 2 * DAY, t: NOW - 2 * DAY + 5000 },
    { kind: 'listen', pid: p.id, item: b, ok: false, retest: true, hint: 1, of: NOW - 2 * DAY + 1000, t: NOW - 2 * DAY + 6000 }];
  const w = C.wrongItems(3, { events, now: NOW });
  assert.deepEqual(w.map((x) => x.answer), [b]);
  // ③ 맞힘 기록이 extra 로 retest 가 덮여도(of 만 남음) 빠진다
  const ev2 = events.map((e) => (e.retest ? { ...e, retest: undefined } : e));
  assert.deepEqual(C.wrongItems(3, { events: ev2, now: NOW }).map((x) => x.answer), [b]);
  // 헷갈린 짝·통과 집계는 첫 시도만: ③ 맞힘이 있어도 맞힌 비율이 오르지 않는다
  const only = events.filter((e) => !e.retest);
  const st1 = M(events).cells.find((x) => x.n === 3 && x.c === 1).stat;
  const st0 = M(only).cells.find((x) => x.n === 3 && x.c === 1).stat;
  assert.deepEqual(st1, st0);
});
check('통과까지 한 줄은 지도 칸 기준·실제 규칙 숫자', () => {
  const m = M(ev('L3-4', 9, 1, { mix: true, days: 1 }));
  assert.equal(C.passLine(m.cells.find((x) => x.id === 's3.listen')), '3단계 듣기 통과까지 3문제·1일 더 남았어요');
  const m2 = M([], { passes: { 's3.listen': { t: NOW } } });
  assert.equal(C.passLine(m2.cells.find((x) => x.id === 's3.listen')), '3단계 듣기는 통과했어요');
});

if (failed) { console.log(`${failed}개 실패`); process.exit(1); }
console.log('curriculum: 모두 통과');
