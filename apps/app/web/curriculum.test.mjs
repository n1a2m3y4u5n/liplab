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

if (failed) { console.log(`${failed}개 실패`); process.exit(1); }
console.log('curriculum: 모두 통과');
