// 말한 것 견주기 시험.  node apps/app/web/speak-heard.test.mjs
import assert from 'node:assert/strict';
import { compare, usable, sameWord, wordsOf } from './speak-heard.js';

const c = compare('네, 맞아요. 어디서 기다리면 되나요?', '네 맞아요 어디서 기다리면 되나요');
assert.equal(c.same, true);
assert.deepEqual(c.words.map((w) => w.text), ['네', '맞아요', '어디서', '기다리면', '되나요']);

const d = compare('식후 삼십 분에 드세요', '식후 이십 분에 드세요');
assert.equal(d.same, false);
assert.deepEqual(d.missed, ['삼십']);
assert.equal(d.words.find((w) => w.text === '분에').ok, true);

// 빠진 말은 다른 낱말로 센다
assert.deepEqual(compare('카드로 낼게요', '낼게요').missed, ['카드로']);
// 띄어쓰기만 다른 경우는 같게 본다
assert.equal(compare('두 시에 예약했어요', '두시에 예약했어요').same, true);
// 아무것도 안 들렸으면 모두 다르다
assert.equal(compare('안녕하세요', '').missed.length, 1);

assert.equal(sameWord('기다리면', '기다리며'), true);   // 네 글자 이상, 한 글자 차이
assert.equal(sameWord('삼십', '이십'), false);          // 짧은 낱말은 하나만 달라도 다르다
assert.deepEqual(wordsOf('네, 맞아요.'), ['네', '맞아요']);

assert.equal(usable(null), false);
assert.equal(usable({ text: '   ' }), false);
assert.equal(usable({ text: '안녕', confidence: 0.2 }), false);
assert.equal(usable({ text: '안녕', confidence: 0.8 }), true);
assert.equal(usable({ text: '안녕', confidence: 0 }), true); // 0 은 '알 수 없음'
console.log('speak-heard: 시험 통과');
