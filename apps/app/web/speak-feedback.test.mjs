// node web/speak-feedback.test.mjs — 말하기 결과 '참고' 한 줄(speak-feedback.js)
import assert from 'node:assert/strict';
import { recheckView, noMarkLine, paceOf, loudOf, syllableAt, split, ga, reul } from './speak-feedback.js';

// 글자 찾기: 띄어쓰기·문장부호는 세지 않는다
assert.deepEqual(syllableAt('천천히 말씀해 주세요.', 3), { ch: '말', word: '말씀해', nth: 0, twice: false });
assert.deepEqual(syllableAt('천천히 말씀해 주세요.', 8), { ch: '요', word: '주세요', nth: 2, twice: false });
assert.equal(syllableAt('천천히', 9), null);
assert.deepEqual(split('말'), ['ㅁ', 'ㅏ', 'ㄹ']);

// 조사: 자음 이름은 받침으로 끝난다(미음이), 모음 이름은 안 끝난다(아가)
assert.equal(ga('ㅅ'), '이'); assert.equal(ga('ㅏ'), '가'); assert.equal(reul('ㅁ'), '을'); assert.equal(reul('ㅗ'), '를');

// 대신 들린 소리가 있을 때: 앱이 주어, 목표 소리 → 들린 소리, 입 모양 견주기 글자
{
  const v = recheckView('사과 주세요', { syllable: 0, token: 'o:ㅅ', alt: 'o:ㄷ' });
  assert.equal(v.line, '앱에는 ‘사’의 첫소리 ㅅ이 ㄷ처럼 들렸어요.');
  assert.equal(v.altCh, '다'); assert.equal(v.word, '사과');
}
{
  const v = recheckView('천천히 말씀해 주세요', { syllable: 0, token: 'n:ㅓ', alt: 'n:ㅗ' });
  assert.equal(v.line, '앱에는 ‘천천히’ 첫째 글자 ‘천’의 모음 ㅓ가 ㅗ처럼 들렸어요.'); // 같은 글자가 또 있으면 어느 것인지
  assert.equal(v.altCh, '촌');
}
// 예전 채점기(alt 없음): 한 번 더 들어 보자는 제안만, 조사도 맞게(예전 '모음를' 고침)
{
  const v = recheckView('천천히 말씀해 주세요', { syllable: 1, token: 'n:ㅓ' });
  assert.equal(v.line, '‘천천히’ 둘째 글자 ‘천’의 모음 ㅓ를 한 번 더 들어 볼까요?');
  assert.equal(v.altCh, null);
}
// 소리 나는 대로의 자모가 적힌 글자와 다를 때(연음: 밥을 → 바블): '자리에서 소리 나는 …'으로, 견주기 글자 없음
{
  const v = recheckView('밥을 먹어요', { syllable: 1, token: 'o:ㅂ', alt: 'o:ㅁ' });
  assert.equal(v.line, '앱에는 ‘을’ 자리에서 소리 나는 첫소리 ㅂ이 ㅁ처럼 들렸어요.');
  assert.equal(v.altCh, null);
}
// 이상한 값은 표시하지 않는다(거짓 표시보다 없는 쪽)
assert.equal(recheckView('사과', { syllable: 5, token: 'o:ㅅ' }), null);
assert.equal(recheckView('사과', { syllable: 0, token: 'x:ㅅ' }), null);
assert.equal(recheckView('사과', null), null);
// 종류가 다른 alt 는 버린다
assert.equal(recheckView('사과', { syllable: 0, token: 'o:ㅅ', alt: 'n:ㅏ' }).alt, null);

// 글자 표시가 없을 때: 잘 알아들었으면 '없었어요', 아니면 짚지 않고 '잘 안 들렸어요'
assert.match(noMarkLine({ kind: 'band', band: 'high' }), /짚은 글자가 없어요/);
assert.doesNotMatch(noMarkLine({ kind: 'band', band: 'high' }), /없었어요/); // 놓친 것을 '없었다'고 하지 않는다
assert.match(noMarkLine({ kind: 'band', band: 'low' }), /잘 안 들렸어요/);
assert.match(noMarkLine({ kind: 'band', band: 'mid', noisy: true }), /주변 소리/);
assert.equal(noMarkLine({ kind: 'abstain' }), '');

// 빠르기·크기
assert.equal(paceOf(3, 2).key, 'slow'); assert.equal(paceOf(1, 2).key, 'fast'); assert.equal(paceOf(2.1, 2).key, 'ok'); assert.equal(paceOf(2, 0), null);
assert.equal(loudOf(0.5).key, 'ok'); assert.equal(loudOf(0.2).key, 'quiet'); assert.equal(loudOf(0.5, { loud: true }).key, 'loud'); assert.equal(loudOf(null), null);

// 금지 말: 맞다·틀리다·점수 숫자·의료 표현
const all = [recheckView('사과', { syllable: 0, token: 'o:ㅅ', alt: 'o:ㄷ' }).line, noMarkLine({ kind: 'band', band: 'low' }), noMarkLine({ kind: 'band', band: 'high' })].join(' ');
assert.doesNotMatch(all, /틀렸|맞았|잘못|나빠|치료|진단|청력|\d/);
console.log('speak-feedback ok');
