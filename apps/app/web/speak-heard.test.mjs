// 말한 것 견주기 시험.  node apps/app/web/speak-heard.test.mjs
import assert from 'node:assert/strict';
import { compare, usable, sameWord, wordsOf, cleanExpected, fromServer, heardSupported, listen, verdictView } from './speak-heard.js';
import { unitsOf, sinoValue } from './speak-numbers.js';

const c = compare('네, 맞아요. 어디서 기다리면 되나요?', '네 맞아요 어디서 기다리면 되나요');
assert.equal(c.same, true);
assert.deepEqual(c.words.map((w) => w.text), ['네', '맞아요', '어디서', '기다리면', '되나요']);

const d = compare('식후 삼십 분에 드세요', '식후 이십 분에 드세요');
assert.equal(d.same, false);
assert.deepEqual(d.missed, ['삼십 분에']); // 숫자 말은 한 덩어리로 다른 말이 된다
assert.equal(d.words.find((w) => w.text === '식후').ok, true);

// 빠진 말은 다른 낱말로 센다
assert.deepEqual(compare('카드로 낼게요', '낼게요').missed, ['카드로']);
// 띄어쓰기만 다른 경우는 같게 본다
assert.equal(compare('두 시에 예약했어요', '두시에 예약했어요').same, true);
// 아무것도 안 들렸으면 모두 다르다
assert.equal(compare('안녕하세요', '').missed.length, 1);

assert.equal(sameWord('기다리면', '기다리며'), true);   // 네 글자 이상, 한 글자 차이
assert.equal(sameWord('삼십', '이십'), false);          // 짧은 낱말은 하나만 달라도 다르다

// 숫자 한글·아라비아 숫자는 같은 말(비교할 때만, 화면에는 적힌 글 그대로)
const same = (a, b) => compare(a, b).same;
assert.ok(same('식후 삼십 분에 드세요', '식후 30분에 드세요'));
assert.ok(same('식후 삼십 분에 드세요', '식후 삼십분에 드세요'));
assert.ok(same('모두 이만 삼천 원입니다', '모두 23,000원입니다'));
assert.ok(same('오천 오백 원이에요', '5500원이에요'));
assert.ok(same('두 시 예약 맞으세요', '2시 예약 맞으세요'));
assert.ok(same('이 약은 하루 세 번 드세요', '이 약은 하루 3번 드세요'));
assert.ok(same('하루 세 번, 식후 삼십 분에 드세요', '하루 3번 식후 30분에 드세요'));
assert.ok(same('뒷자리는 오칠일이에요', '뒷자리는 571이에요'));
assert.ok(same('삼 번 창구로 오세요', '3번 창구로 오세요'));
assert.ok(same('오 분 뒤예요', '5분 뒤예요'));
assert.ok(same('네 자리를 눌러 주세요', '4자리를 눌러 주세요'));
// 다른 숫자는 다르다
assert.equal(same('식후 삼십 분에 드세요', '식후 20분에 드세요'), false);
assert.equal(same('모두 이만 삼천 원입니다', '모두 24,000원입니다'), false);
assert.equal(same('두 시 예약', '3시 예약'), false);
assert.deepEqual(compare('모두 이만 삼천 원입니다', '모두 24,000원입니다').missed, ['이만 삼천 원입니다']);
// 숫자 글자가 들어 있는 보통 낱말은 숫자로 보지 않는다
assert.ok(same('이 약은 사이다 오이 이사', '이 약은 사이다 오이 이사'));
assert.equal(same('이 약은 오이예요', '2약은 5이예요'), false);
assert.deepEqual(unitsOf('이 약은 하루 세 번').map((u) => u.key), ['이', '약은', '하루', '3번']);
assert.deepEqual(unitsOf('사이 오이').map((u) => u.key), ['사이', '오이']);
assert.equal(sinoValue('이만삼천'), '23000');
assert.equal(sinoValue('오칠일'), '571');
assert.equal(sinoValue('백오십'), '150');
assert.deepEqual(wordsOf('네, 맞아요.'), ['네', '맞아요']);

assert.equal(usable(null), false);
assert.equal(usable({ text: '   ' }), false);
assert.equal(usable({ text: '안녕', confidence: 0.2 }), false);
assert.equal(usable({ text: '안녕', confidence: 0.8 }), true);
assert.equal(usable({ text: '안녕', confidence: 0 }), true); // 0 은 '알 수 없음'

// 서버 인식 답을 화면 모양으로: 철자로 쓴 whisper 글만 보이고, CTC 읽기·바쁨·실패는 '쓸 수 없음'
const heardOk = { ok: true, data: { recognition: { status: 'heard', engine: 'whisper', heard: { text: ' 예약하고 왔어요 ', form: 'spelled', confidence: 0.4 }, expected: { verdict: 'match', best: 1 } } } };
assert.deepEqual(fromServer(heardOk), { text: '예약하고 왔어요', confidence: null, error: '', engine: 'server', verdict: 'match', best: 1 });
assert.equal(fromServer({ ok: true, data: { recognition: { status: 'heard', engine: 'ctc', heard: { text: '예야카고', form: 'pronounced' } } } }).error, 'network'); // CTC 글은 보이지 않는다
assert.equal(fromServer({ ok: true, data: { recognition: { status: 'abstain', abstain: 'unavailable' } } }).error, 'network');
assert.equal(fromServer({ ok: true, data: { recognition: { status: 'abstain', abstain: 'busy' } } }).error, 'network');
assert.deepEqual(fromServer({ ok: true, data: { recognition: { status: 'abstain', abstain: 'unclear' } } }), { text: '', error: '', engine: 'server' }); // 잘 안 들렸어요 쪽
assert.equal(fromServer({ ok: false, status: 503 }).error, 'network');
assert.equal(fromServer(null).error, 'network');

assert.deepEqual(cleanExpected(['  물  좀 주세요 ', '물 좀 주세요', '', null, 'a'.repeat(90)]), ['물 좀 주세요', 'a'.repeat(80)]);
assert.equal(cleanExpected(['1', '2', '3', '4', '5', '6', '7']).length, 5);
assert.deepEqual(cleanExpected('네'), ['네']);

// 브라우저 기본 인식(소리가 밖으로 감)은 쓰지 않는다: 기기 안 인식을 못 하는 곳에서는 듣기를 시작하지 않는다
assert.equal(heardSupported(), false);
await new Promise((resolve) => listen({ mode: 'local', onEnd: (r) => { assert.equal(r.error, 'unsupported'); resolve(); } }));

// 서버 판정 → 화면 종류(틀렸다고 단정하지 않는다)
const srv = (o) => ({ engine: 'server', error: '', text: '예약하고 왔어요', verdict: 'match', best: 0, expected: ['예약하고 왔어요'], ...o });
assert.equal(verdictView({ text: '네' }, '네'), null); // 기기 안 인식은 예전 방식
assert.deepEqual(verdictView(srv({}), '예약하고 왔어요').kind, 'same');
assert.equal(verdictView(srv({ text: '예약하고 와써요' }), '예약하고 왔어요').heard, '예약하고 왔어요'); // 맞게 들림은 서버가 고른 후보 문장
assert.equal(verdictView(srv({ verdict: 'unsure' }), '예약하고 왔어요').kind, 'low');
assert.equal(verdictView(srv({ verdict: null }), '예약하고 왔어요').kind, 'low');
assert.equal(verdictView(srv({ text: '' }), '예약하고 왔어요').kind, 'low');
const dv = verdictView(srv({ verdict: 'differ', text: '병원에 가요' }), '예약하고 왔어요');
assert.equal(dv.kind, 'differ'); assert.equal(dv.heard, '병원에 가요'); assert.ok(dv.cmp.missed.length > 0);
assert.equal(verdictView(srv({ verdict: 'differ', text: '예약하고 왔어요' }), '예약하고 왔어요').kind, 'low'); // 서버는 다르다는데 견줌은 같음 → 단정하지 않는다
assert.equal(verdictView({ engine: 'server', error: 'network', text: '' }, 'x').kind, 'quiet');
console.log('speak-heard: 시험 통과');
