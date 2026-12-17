// 피드백 규칙(feedback-plan.js) 단위 시험.  node web/feedback-plan.test.mjs
import assert from 'node:assert/strict';
import { askAfterPractice, dayKey, questionId, cleanBody, MOODS, MAX_BODY, FIRST_EVERY_TIME, dialogueId, dialogueContext, shortHash, MAX_CONTEXT } from './feedback-plan.js';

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
check('대화 번호: 장소 대화는 장소·길이·변형, 내 상황은 글 지문(같은 글이면 같은 번호)', () => {
  assert.equal(dialogueId({ sceneId: 'cafe', len: 'short', variant: 2 }), 'talk:place:cafe:short:2');
  const a = dialogueId({ lines: ['안녕하세요', '커피요'] });
  assert.match(a, /^talk:gen:[0-9a-f]{8}$/);
  assert.equal(a, dialogueId({ lines: ['안녕하세요', '커피요'] }));
  assert.notEqual(a, dialogueId({ lines: ['안녕하세요', '차요'] }));
  assert.equal(shortHash('x').length, 8);
});
check('신고에 붙는 생성 문장: 말한 사람과 신고한 자리(▶), 4000자까지', () => {
  const turns = [{ speaker: 'other', speakerName: '점원', text: '어서 오세요' }, { speaker: 'me', text: '커피요' }];
  assert.equal(dialogueContext(turns, 1), '점원: 어서 오세요'+String.fromCharCode(10)+'▶ 나: 커피요');
  assert.equal(dialogueContext([{ speaker: 'me', text: '가'.repeat(5000) }], 0).length, MAX_CONTEXT);
});
if (failed) { console.log(`${failed}개 실패`); process.exit(1); }
