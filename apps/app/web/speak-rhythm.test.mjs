// 말하기 '길이와 박자' 계산 시험: node web/speak-rhythm.test.mjs
import assert from 'node:assert/strict';
import { judgeNote, judgePattern, makeSegmenter, isDone, roundPatterns, patternName, patternSay, POOL, OK, UNIT } from './speak-rhythm.js';

let n = 0; const t = (name, fn) => { fn(); n += 1; console.log(`ok ${n} ${name}`); };

t('목표 길이는 맞음 칸 안', () => {
  for (const k of ['S', 'L']) assert.equal(judgeNote(k, UNIT[k]), 'ok');
  assert.ok(OK.S[1] < OK.L[0], '짧게·길게 칸이 겹치지 않는다');
});
t('짧게를 길게 내면 길었어요, 길게를 짧게 내면 짧았어요', () => {
  assert.equal(judgeNote('S', 1000), 'long');
  assert.equal(judgeNote('L', 500), 'short');
  assert.equal(judgeNote('S', 100), 'short');
  assert.equal(judgeNote('L', 2600), 'long');
});
t('패턴 판정', () => {
  assert.equal(judgePattern('SSL', [380, 420, 1250]).word, '맞음');
  assert.equal(judgePattern('SSL', [380, 900, 1250]).word, '조금 길었어요');
  assert.equal(judgePattern('SSL', [380, 420, 600]).word, '짧았어요');
  const c = judgePattern('SSL', [380, 420]);
  assert.equal(c.ok, false); assert.equal(c.key, 'count'); assert.equal(c.notes[2].r, 'miss');
});
t('한 판은 쉬운 것부터 5개, 판마다 조금씩 다르다', () => {
  const a = roundPatterns(0); const b = roundPatterns(1);
  assert.equal(a.length, 5);
  assert.deepEqual(a.map((p) => p.length), [1, 2, 3, 3, 4].map((x, i) => a[i].length)); // 길이가 늘어난다
  for (let i = 1; i < a.length; i += 1) assert.ok(a[i].length >= a[i - 1].length);
  assert.notDeepEqual(a, b);
  for (const p of POOL.flat()) assert.match(p, /^[SL]+$/);
  assert.equal(patternName('SL'), '짧게·길게');
  assert.equal(patternSay('SL'), '아 아—');
});

/** 소리 줄([켜짐 ms, 쉼 ms]…)을 20ms 토막 크기로 바꿔 나누기에 넣는다 */
function simulate(plan, { loud = 0.08, quiet = 0.003, jitter = 0, dip = 0 } = {}) {
  const seg = makeSegmenter(); let t0 = 0; const frames = [];
  for (let i = 0; i < 25; i += 1) frames.push(quiet); // 처음 0.5초 조용함
  for (const [onMs, offMs] of plan) {
    for (let k = 0; k < onMs / 20; k += 1) frames.push(dip && k === Math.floor(onMs / 40) ? quiet : loud * (1 + jitter * Math.sin(k)));
    for (let k = 0; k < offMs / 20; k += 1) frames.push(quiet);
  }
  for (let i = 0; i < 50; i += 1) frames.push(quiet);
  for (const r of frames) { seg.feed(r, t0); t0 += 20; }
  return { seg, t: t0 };
}
t('켜짐·꺼짐 길이를 20ms 안팎으로 잰다', () => {
  const { seg, t: end } = simulate([[400, 400], [400, 400], [1200, 0]]);
  const ls = seg.lengths();
  assert.equal(ls.length, 3);
  ls.forEach((l, i) => assert.ok(Math.abs(l - [400, 400, 1200][i]) <= 40, `길이 ${l}`));
  assert.equal(judgePattern('SSL', ls).word, '맞음');
  assert.ok(isDone(seg, 'SSL', end));
});
t('한 소리 안의 짧은 끊김(20ms)은 이어 붙인다', () => {
  const { seg } = simulate([[1200, 500]], { dip: 1 });
  assert.equal(seg.lengths().length, 1);
});
t('아주 짧은 잡음(60ms)은 소리로 세지 않는다', () => {
  const { seg } = simulate([[60, 500], [400, 300]]);
  assert.equal(seg.lengths().length, 1);
});
t('시끄러운 방: 잡음 바닥을 따라 문턱이 올라간다', () => {
  const { seg } = simulate([[400, 400], [1200, 400]], { loud: 0.2, quiet: 0.03 });
  assert.equal(seg.lengths().length, 2);
  assert.ok(seg.threshold > 0.05, `문턱 ${seg.threshold}`);
});
t('소리 수가 덜 찼으면 끝나지 않는다', () => {
  const { seg, t: end } = simulate([[400, 400]]);
  assert.equal(isDone(seg, 'SL', end), false);
});
console.log(`\n${n}개 통과`);
