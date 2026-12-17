// node web/result-stats.test.mjs — 판 끝 분석(result-stats.js, RESULT2)
import assert from 'node:assert/strict';
import { eulo, eulOf, diffSpot, slotOf, confusions, slotStats, sessionKey, lastOk, coachOf } from './result-stats.js';

// 조사
assert.equal(eulo('ㅈ'), '으로'); assert.equal(eulo('ㄹ'), '로'); assert.equal(eulo('ㅗ'), '로');
assert.equal(eulo('오이'), '로'); assert.equal(eulo('밥'), '으로'); assert.equal(eulo('물'), '로');
assert.equal(eulOf('우유'), '를'); assert.equal(eulOf('밥'), '을');

// 달라지는 자리
assert.deepEqual(diffSpot('사', '자'), { slot: 0, a: 'ㅅ', b: 'ㅈ', syl: 0 });
assert.deepEqual(diffSpot('안', '암'), { slot: 2, a: 'ㄴ', b: 'ㅁ', syl: 0 });
assert.equal(diffSpot('우유', '우'), null); // 글자 수 다르면 못 가림
assert.equal(slotOf({ answer: '사', options: ['사', '자'] }), 0);
assert.equal(slotOf({ answer: '산', options: ['산', '선', '손'] }), 1);
assert.equal(slotOf({ answer: '초인종', options: ['초인종', '조용함'] }), null);

// 헷갈린 짝: 방향 있음, 많은 순
const T = (answer, picked, options = ['사', '자'], pid) => ({ answer, picked, options, correct: answer === picked, ...(pid ? { pid } : {}) });
const tr = [T('사', '자'), T('사', '자'), T('자', '사'), T('사', '자'), T('사', '사'), T('초인종', '조용함', ['초인종', '조용함'])];
const conf = confusions(tr);
assert.deepEqual(conf[0], { a: 'ㅅ', b: 'ㅈ', n: 3, slot: 0, wa: '사', wb: '자' });
assert.equal(conf[1].a, 'ㅈ'); assert.equal(conf[2].a, '초인종'); assert.equal(conf[2].slot, null);
assert.deepEqual(confusions([T('사', '사')]), []);

// 소리 자리별: 두 자리 이상, 자리마다 2문항 이상일 때만
assert.deepEqual(slotStats([T('사', '자'), T('사', '사')]), []); // 첫소리만 → 숨김
const mixed = [T('사', '자'), T('사', '사'), T('안', '안', ['안', '암']), T('안', '암', ['안', '암']), T('안', '안', ['안', '암'])];
assert.deepEqual(slotStats(mixed).map((r) => [r.name, r.pct]), [['첫소리', 50], ['끝소리', 67]]);

// 판 열쇠·지난번
assert.equal(sessionKey([T('사', '자', undefined, 'L3-4')]), 'L3-4');
assert.equal(sessionKey([T('사', '자', undefined, 'L3-4'), T('안', '안', undefined, 'L3-11')], () => 3), 'mix:3');
assert.equal(sessionKey([T('사', '자')]), '');
const ss = [{ kind: 'listen', key: 'L3-4', count: 8, wrong: 1, id: 'a' }, { kind: 'listen', key: 'L3-4', count: 8, wrong: 3, id: 'b' }, { kind: 'listen', key: 'L3-5', count: 8, wrong: 0, id: 'c' }];
assert.deepEqual(lastOk(ss, { kind: 'listen', key: 'L3-4' }), { ok: 5, n: 8 });
assert.deepEqual(lastOk(ss, { kind: 'listen', key: 'L3-4', exceptId: 'b' }), { ok: 7, n: 8 }); // 방금 적은 이번 판은 빼고
assert.equal(lastOk(ss, { kind: 'lips' }), null);

// 코치: 같은 짝 2번 넘게 → 입 모양 힌트, 낮으면 한 번 더, 높으면 다음
const oks = (ok, n) => Array.from({ length: n }, (_, i) => i < ok);
const c1 = coachOf({ oks: oks(5, 8), conf, again: '#/a' });
assert.match(c1.line, /^첫소리 ㅅ을 ㅈ으로 3번 들었어요/); assert.equal(c1.act.label, '입 모양 힌트'); assert.match(c1.act.href, /compare\?a=%EC%82%AC&b=%EC%9E%90/);
const c2 = coachOf({ oks: oks(4, 8), conf: [], slots: slotStats(mixed), again: '#/a' });
assert.match(c2.line, /첫소리가 50%로 가장 낮아요/); assert.equal(c2.act.href, '#/a');
const c3 = coachOf({ oks: oks(8, 8), prev: { ok: 6, n: 8 }, again: '#/a', next: { label: '다음 짝 하기', href: '#/n' } });
assert.equal(c3.line, '지난번보다 2개 더 맞혔어요. 모두 맞혔어요. 다음 연습으로 가요.'); assert.equal(c3.act.href, '#/n');
assert.equal(coachOf({ oks: [] }), null);
console.log('result-stats ok');

// 합친 뒤(MERGE 12-17): 듣기 ③ 재시험 줄(retest:true)은 판 끝 집계에서 빠진다 — 8문제 판에 재시험 3번이면 8/11 이 아니라 첫 시도 8줄만
import { firstTries, iga } from './result-stats.js';
{
  const round = [T('사', '자'), T('사', '사'), T('자', '사'), T('자', '자'), T('사', '사'), T('자', '자'), T('사', '자'), T('자', '자')];
  const withRetest = [...round.slice(0, 1), { ...T('사', '사'), retest: true }, ...round.slice(1, 3), { ...T('자', '자'), retest: true }, ...round.slice(3, 7), { ...T('사', '사'), retest: true }, round[7]];
  const f = firstTries(withRetest);
  assert.equal(f.length, 8);
  assert.equal(f.filter((t) => t.correct).length, 5);
  assert.equal(confusions(f)[0].n, 2); // 사→자 두 번(재시험에서 맞힌 줄이 섞이지 않음)
  assert.deepEqual(firstTries(null), []);
}
// 이·가: 모음이, 첫소리가, 끝소리가
assert.equal(iga('모음'), '이'); assert.equal(iga('첫소리'), '가'); assert.equal(iga('끝소리'), '가');
{
  const c = coachOf({ oks: [true, false, false, true], slots: [{ slot: 1, name: '모음', pct: 40, n: 5, ok: 2 }, { slot: 0, name: '첫소리', pct: 80, n: 5, ok: 4 }], again: '#/x' });
  assert.match(c.line, /^모음이 40%로/);
}
console.log('result-stats 재시험 빼기·이가 통과');
