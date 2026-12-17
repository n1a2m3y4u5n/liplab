// 시험: 판 끝 분석(RESULT4) — round-report.js. node web/round-report.test.mjs
import assert from 'node:assert/strict';
import { markWeak, allGood, rhythmReport, vowelReport, ballReport, talkReport, twentyReport, riddleReport, choiceReport, orderTip, routeTip, hiddenReport } from './round-report.js';
import { judgePattern } from './speak-rhythm.js';

const ok = (name) => console.log(`round-report ${name} 통과`);

/* 약한 줄: 최대 2개, 같은 비율은 가르지 않음, 모두 같으면 없음 */
{
  const r = markWeak([{ id: 'a', ok: 1, n: 3 }, { id: 'b', ok: 2, n: 3 }, { id: 'c', ok: 3, n: 3 }]);
  assert.deepEqual(r.map((x) => x.weak), [true, true, false]);
  const same = markWeak([{ id: 'a', ok: 1, n: 2 }, { id: 'b', ok: 2, n: 4 }, { id: 'c', ok: 4, n: 4 }]);
  assert.deepEqual(same.map((x) => x.weak), [true, true, false]); // 같은 50% 둘은 함께 빨강(나누지 않음)
  const three = markWeak([{ id: 'a', ok: 1, n: 2 }, { id: 'b', ok: 2, n: 4 }, { id: 'c', ok: 3, n: 6 }, { id: 'd', ok: 4, n: 4 }]);
  assert.deepEqual(three.map((x) => x.weak), [false, false, false, false]); // 50% 셋 중 둘만 빨강이면 거짓 구별이라 모두 뺀다
  const flat = markWeak([{ id: 'a', ok: 0, n: 4 }, { id: 'b', ok: 0, n: 2 }]);
  assert.ok(flat.every((x) => !x.weak));
  assert.equal(allGood([{ ok: 6, n: 7 }]), true); assert.equal(allGood([{ ok: 5, n: 7 }]), false);
  ok('약한 줄');
}

/* 박자: 첫 시도만(부르는 쪽이 첫 기록만 넘김), 길게를 짧게 끊은 경향, 평균 길이는 실제 값 */
{
  const firsts = [
    { p: 'SL', res: judgePattern('SL', [400, 500]) }, // 길게 500ms → short
    { p: 'L', res: judgePattern('L', [600]) }, // short
    { p: 'SS', res: judgePattern('SS', [400, 420]) }, // ok
  ];
  const r = rhythmReport(firsts);
  assert.equal(r.rows.find((x) => x.id === 'L').ok, 0);
  assert.equal(r.rows.find((x) => x.id === 'L').n, 2);
  assert.equal(r.rows.find((x) => x.id === 'S').ok, 3);
  assert.ok(r.rows.find((x) => x.id === 'L').weak);
  assert.match(r.tip, /길게 낼 소리 2번 중 2번을 짧게 끊었어요\(빨랐어요\)\. 길게는 평균 0\.6초/);
  assert.match(r.tip, /참고/);
  const good = rhythmReport([{ p: 'SL', res: judgePattern('SL', [400, 1200]) }, { p: 'S', res: judgePattern('S', [400]) }]);
  assert.match(good.tip, /잘 맞췄어요/);
  assert.equal(rhythmReport([]), null);
  ok('박자');
}

/* 모음: 머문 비율, 쏠린 모음, 소리가 없을 때는 지어내지 않음 */
{
  const r = vowelReport([{ v: 'ㅏ', key: 'ok', voiced: 40, inside: 38, drift: {} }, { v: 'ㅜ', key: 'near', voiced: 50, inside: 10, drift: { ㅓ: 30, ㅜ: 10 } }, { v: 'ㅣ', key: 'ok', voiced: 30, inside: 27, drift: {} }]);
  assert.equal(r.rows[1].val, '20%'); assert.ok(r.rows[1].weak);
  assert.match(r.tip, /ㅜ를 낼 때 점이 ㅓ 쪽에 자주 갔어요\. ㅜ는 입술을 동그랗게/);
  const none = vowelReport([{ v: 'ㅏ', key: 'far', voiced: 0, inside: 0 }]);
  assert.match(none.tip, /잴 수 없었어요/); assert.equal(none.rows[0].val, '–');
  ok('모음');
}

/* 목소리 공 */
{
  const low = ballReport({ frames: 100, inGap: 50, low: 40, high: 10, mic: true, voiced: 60, loudOk: 20, loud: 2 });
  assert.equal(low.rows.length, 2); assert.equal(low.rows[0].val, '50%');
  assert.match(low.tip, /아래에 있던 때가 40%/);
  const hand = ballReport({ frames: 100, inGap: 70, low: 10, high: 20, mic: false });
  assert.equal(hand.rows.length, 1); assert.match(hand.tip, /단추로 날았어요/);
  const good = ballReport({ frames: 100, inGap: 92, low: 4, high: 4, mic: true, voiced: 80, loudOk: 70 });
  assert.match(good.tip, /오래 띄웠어요/);
  assert.equal(ballReport({ frames: 0 }), null);
  ok('목소리 공');
}

/* 상황 대화: 도움 쓴 줄·막힌 줄·다음엔 이 줄부터 */
{
  const turns = [{ speaker: 'other', text: '어떻게 오셨어요?' }, { speaker: 'me', text: '예약했어요.' }, { speaker: 'other', text: '성함이 어떻게 되세요?' }, { speaker: 'me', text: '김민수예요.' }];
  const r = talkReport(turns, { 0: { again: 2 }, 2: { text: true } }, { 1: 'same', 3: 'typed' });
  assert.equal(r.rows[0].ok, 0); assert.equal(r.rows[0].n, 2);
  assert.equal(r.rows.length, 2); // 말한 줄 1(same)
  assert.deepEqual(r.lines.map((l) => l.chip), ['다시 듣기 2번', '글자 봄', '글로 답함']);
  assert.equal(r.from, 1); assert.match(r.tip, /1번째 말 ‘어떻게 오셨어요\?’부터/);
  const clean = talkReport(turns, {}, { 1: 'same', 3: 'same' });
  assert.equal(clean.lines.length, 0); assert.match(clean.tip, /도움 없이 끝까지/);
  ok('상황 대화');
}

/* 스무고개: 몇 번 만에, 놓친 단서 */
{
  const clues = [{ id: 'q1', text: '먹을 수 있는 음식인가요?', yes: true, reply: '네! 음식 쪽이에요.' }, { id: 'q2', text: '동물인가요?', yes: false, reply: '아니요' }];
  const r = twentyReport([{ answer: '수박', tries: 1, picks: [], asked: ['q1'], clues }, { answer: '사과', tries: 3, picks: ['배', '감'], asked: ['q2'], clues }]);
  assert.equal(r.rows[1].val, '3번 만에'); assert.ok(r.rows[1].weak);
  assert.match(r.tip, /‘사과’를 3번 만에 맞혔어요\(처음엔 ‘배’\)\. ‘먹을 수 있는 음식인가요\?’를 물어보면/);
  assert.match(twentyReport([{ answer: '수박', tries: 1, clues }]).tip, /모두 한 번에/);
  ok('스무고개');
}

/* 수수께끼 */
{
  const r = riddleReport([{ kind: '수수께끼', answer: '거울', picked: '창문', ok: false }, { kind: '속담 잇기', answer: '말이 곱다', picked: '말이 곱다', ok: true }, { kind: '수수께끼', answer: '달', picked: '달', ok: true }]);
  assert.equal(r.rows.length, 2); assert.match(r.tip, /‘거울’ 문제에서 ‘창문’을 골랐어요/);
  ok('수수께끼');
}

/* 고르기: 소리 대비가 있으면 계열 줄, 없으면 묶음 줄, 묶음 하나면 없음 */
{
  const T = (a, p, o) => ({ answer: a, picked: p, options: o || [a, p], correct: a === p });
  const lips = choiceReport([T('우유', '오이'), T('우유', '여우'), T('바다', '아기'), T('사자', '바다'), T('오이', '오이', ['오이', '우유']), T('아기', '아기', ['아기', '바다']), T('바다', '바다', ['바다', '사자']), T('사자', '사자', ['사자', '바다'])], { mode: 'lips' });
  assert.ok(lips.cls); assert.equal(lips.title, '어떤 소리가 어려웠나');
  assert.ok(lips.act && /compare\?a=/.test(lips.act.href));
  const retest = choiceReport([{ ...T('우유', '오이'), retest: true }]); assert.equal(retest, null);
  const G = (a, p, g) => ({ ...T(a, p, [a, p, '가나다라마바사아']), group: g });
  const order = choiceReport([G('아메리카노 한 잔이요', '아메리카노 한 잔이요', '소음 1단계'), G('따뜻한 라떼 한 잔 주세요', '따뜻한 라떼 한 잔 주세요', '소음 1단계'), G('치즈 케이크 하나 포장이요', '초코 쿠키 하나 포장이요', '소음 2단계'), G('시원한 물 한 잔 주실래요', '시원한 물 한 잔 주실래요', '소음 2단계')], { groupTitle: '어디서부터 어려웠나', groupTip: orderTip });
  assert.equal(order.rows[1].ok, 1); assert.match(order.tip, /소음 2단계부터 놓치기 시작했어요/);
  assert.equal(choiceReport([G('가방', '가방', '하나')]), null);
  const one = choiceReport([G('따뜻한 라떼 한 잔 주세요', '아이스 라떼 한 잔 주세요', '소음 1단계'), G('시원한 물 한 잔 주실래요', '시원한 물 한 잔 주실래요', '소음 1단계')], { groupTip: orderTip, single: true });
  assert.equal(one.rows.length, 1); assert.match(one.tip, /소음 1단계에서 1번 놓쳤어요\. ‘따뜻한 라떼 한 잔 주세요’를 ‘아이스 라떼 한 잔 주세요’로 들었어요/);
  const route = choiceReport([G('우체국', '은행', '오른쪽 안내'), G('약국', '약국', '왼쪽 안내'), G('은행', '은행', '왼쪽 안내')], { classes: false, groupTip: routeTip });
  assert.match(route.tip, /오른쪽 안내가 더 어려웠어요\. ‘우체국’ 대신 ‘은행’으로 갔어요/);
  ok('고르기');
}

/* 숨은그림 */
{
  const r = hiddenReport([{ label: '주전자', cue: '보글보글 물 끓는 소리', tries: 1 }, { label: '토스터', cue: '딸깍 빵 튀어 오르는 소리', tries: 2, picks: ['벽시계'] }]);
  assert.ok(r.rows[1].weak); assert.match(r.tip, /‘딸깍 빵 튀어 오르는 소리’를 ‘벽시계’로 먼저 골랐어요\. 정답은 토스터였어요/);
  ok('숨은그림');
}
console.log('round-report 모두 통과');
