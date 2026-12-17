// node web/speak-voice.test.mjs — 말하기 직후 목소리 카드(speak-voice.js, RESULT2)
import assert from 'node:assert/strict';
import { loudBar, pitchBar, paceBar, ysSpanSemis, pathSpanSemis, sylCount } from './speak-voice.js';

assert.equal(loudBar(null), null);
assert.equal(loudBar(0.5).word, '알맞아요');
assert.equal(loudBar(0.2).key, 'quiet');
assert.equal(loudBar(0.9).word, '조금 커요');
assert.equal(loudBar(0.5, { loud: true }).word, '너무 커서 깨졌어요'); // 서버가 잰 찌그러짐이 먼저

assert.equal(ysSpanSemis([1, 2, 3]), null);
assert.equal(ysSpanSemis([100, 112, 124, 136, 148, 160, 172, 184, 196, 208, 220]), 8); // 10~90 백분위 112~208 → 96px = 8반음
assert.equal(pathSpanSemis('M 76 220 C 154 152, 232 122, 320 136'), (220 - 122) / 12);

assert.equal(pitchBar(null, 8), null);
assert.equal(pitchBar(3, 8).word, '조금 평평');
assert.equal(pitchBar(8, 8).key, 'ok'); assert.equal(pitchBar(8, 8).fill, 0.5);
assert.equal(pitchBar(16, 8).key, 'wide');

assert.equal(paceBar(2, 0), null);
assert.equal(paceBar(3, 2).word, '조금 느려요');
assert.equal(paceBar(1.2, 2).word, '조금 빨라요');
assert.equal(paceBar(2, 2, 9).sps, 4.5);
assert.equal(sylCount('천천히 말씀해 주세요.'), 9);
console.log('speak-voice ok');
