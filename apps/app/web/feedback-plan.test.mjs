// 피드백 규칙(feedback-plan.js) 단위 시험.  node web/feedback-plan.test.mjs
import assert from 'node:assert/strict';
import { askAfterPractice, dayKey, questionId, cleanBody, MOODS, MAX_BODY, FIRST_EVERY_TIME } from './feedback-plan.js';

let failed = 0;
const check = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };

const NOW = new Date(2026, 11, 14, 20, 0).getTime();
const TODAY = dayKey(NOW);

check('날짜 글자는 기기 날짜', () => assert.equal(TODAY, '2026-12-14'));
check('그림은 3단계', () => assert.deepEqual(MOODS.map((m) => m.id), [1, 2, 3]));
check('첫 3번은 같은 날 몇 번이든 매번 묻는다', () => {
  for (let n = 1; n <= FIRST_EVERY_TIME; n += 1) assert.equal(askAfterPractice({ doneCount: n, lastAsked: TODAY, now: NOW }), true);
});
check('4번째부터는 오늘 이미 물었으면 안 묻는다', () => assert.equal(askAfterPractice({ doneCount: 4, lastAsked: TODAY, now: NOW }), false));
check('4번째부터 어제 물었거나 처음이면 묻는다', () => {
  assert.equal(askAfterPractice({ doneCount: 4, lastAsked: '2026-12-13', now: NOW }), true);
  assert.equal(askAfterPractice({ doneCount: 9, lastAsked: '', now: NOW }), true);
});
check('마친 연습이 0이면(연습 중·빈 화면) 안 묻는다', () => {
  assert.equal(askAfterPractice({ doneCount: 0, lastAsked: '', now: NOW }), false);
  assert.equal(askAfterPractice({ doneCount: NaN, lastAsked: '', now: NOW }), false);
});
check('문제 번호: 종류·짝·정답, 120자까지', () => {
  assert.equal(questionId('listen', '소', 'L3-4'), 'listen:L3-4:소');
  assert.equal(questionId('lips', '우유'), 'lips:우유');
  assert.equal(questionId('speak', 'ㅁ'.repeat(300)).length, 120);
});
check('글 다듬기: 앞뒤 공백 없애고 길이 제한', () => {
  assert.equal(cleanBody('  좋아요 \n'), '좋아요');
  assert.equal(cleanBody(null), '');
  assert.equal(cleanBody('가'.repeat(MAX_BODY + 50)).length, MAX_BODY);
});
if (failed) { console.log(`${failed}개 실패`); process.exit(1); }
