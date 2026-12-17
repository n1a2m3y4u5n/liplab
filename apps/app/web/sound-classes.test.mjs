// node web/sound-classes.test.mjs — 소리 계열 분류·집계(sound-classes.js, RESULT3)
import assert from 'node:assert/strict';
import {
  AXES, LIPS, classOf, usable, diffSpots, trialClasses, tally, classRows, speakRows, tipOf, trendLine, pickPair, pickedJamo, codaRep, jamoLabel,
} from './sound-classes.js';

const [MANNER, PLACE] = AXES.listen;
// 분류
assert.equal(classOf(0, 'ㅅ', MANNER).id, 'fric');
assert.equal(classOf(0, 'ㅈ', MANNER).id, 'lax');
assert.equal(classOf(0, 'ㅊ', MANNER).id, 'asp');
assert.equal(classOf(0, 'ㅆ', MANNER).id, 'tense');
assert.equal(classOf(0, 'ㅇ', MANNER), null); // 첫소리 ㅇ은 소리 없음
assert.equal(classOf(1, 'ㅠ', MANNER).id, 'round');
assert.equal(classOf(1, 'ㅘ', MANNER).id, 'diph');
assert.equal(classOf(2, 'ㅅ', MANNER).id, 'coda-stop'); // 받침 ㅅ → 대표음 ㄷ
assert.equal(classOf(2, 'ㄺ', MANNER).id, 'coda-stop');
assert.equal(classOf(2, 'ㅇ', MANNER).id, 'coda-son');
assert.equal(codaRep('ㅎ'), 'ㄷ');
assert.equal(classOf(0, 'ㅂ', PLACE).id, 'labial');
assert.equal(classOf(0, 'ㄱ', PLACE).id, 'velar');
assert.equal(classOf(0, 'ㅁ', LIPS).id, 'v-closed');
assert.equal(classOf(2, 'ㅁ', LIPS).id, 'v-closed'); // 독화: 받침 ㅁ도 입술 닫힘
assert.equal(classOf(2, 'ㅇ', LIPS).id, 'v-back');
assert.equal(classOf(1, 'ㅓ', LIPS).id, 'v-open');
assert.equal(classOf(1, 'ㅔ', LIPS).id, 'v-spread');
// 모든 자모가 어느 계열엔가 들어간다(첫소리 ㅇ 빼고)
for (const axis of [MANNER, PLACE, LIPS]) {
  for (const j of 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅈㅉㅊㅋㅌㅍㅎ') assert.ok(classOf(0, j, axis), `${j} 첫소리 계열 없음`);
  if (axis !== PLACE) for (const j of 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ') assert.ok(classOf(1, j, axis), `${j} 모음 계열 없음`);
}

// 견줄 수 있는 문항
assert.equal(usable('우유'), true);
assert.equal(usable('3천 원'), false); // 숫자
assert.equal(usable('TV'), false); // 영문
assert.equal(usable('천천히 말씀해 주세요'), false); // 7글자 넘는 문장
assert.deepEqual(diffSpots('우유', '오이'), [{ slot: 1, jamo: 'ㅜ', syl: 0 }, { slot: 1, jamo: 'ㅠ', syl: 1 }]);
assert.equal(diffSpots('우유', '우'), null);
assert.deepEqual(diffSpots('사', '사'), []);

// 한 문항의 계열: 틀림은 내 답과 달랐던 자리, 맞힘은 보기와 달랐던 자리
const T = (answer, picked, options) => ({ answer, picked, options, correct: answer === picked });
assert.deepEqual(trialClasses(T('우유', '오이', ['우유', '오이']), LIPS).hits.map((h) => h.cls.id), ['v-round']);
assert.equal(trialClasses(T('우유', '오이', ['우유', '오이']), LIPS).ok, false);
assert.deepEqual(trialClasses(T('사', '사', ['사', '자']), MANNER).hits.map((h) => h.cls.id), ['fric']); // 묻지 않은 ㅏ는 세지 않음
assert.deepEqual(trialClasses({ answer: '바다', picked: '바다', correct: true }, LIPS).hits.map((h) => h.cls.id).sort(), ['v-closed', 'v-open', 'v-tip']); // 보기 없으면 모든 자리
assert.equal(trialClasses(T('우유', '우', ['우유', '우']), LIPS), null); // 글자 수 다른 답
assert.deepEqual(trialClasses(T('삼천 원', '사천 원', ['삼천 원', '사천 원']), MANNER).hits.map((h) => h.cls.id), ['coda-son']); // 띄어쓰기는 빼고 견줌(숫자 판은 부르는 쪽 exclude 로 뺌)
assert.equal(trialClasses(T('3시', '4시', ['3시', '4시']), MANNER), null); // 숫자

// 사장님 화면 재현: 독화 낱말 8개 4/8, 우유→오이·여우, 바다→아기, 사자→바다
const LIPS8 = [T('우유', '오이', ['우유', '오이']), T('우유', '여우', ['우유', '여우']), T('바다', '아기', ['바다', '아기']), T('사자', '바다', ['사자', '바다']),
  T('오이', '오이', ['오이', '우유']), T('아기', '아기', ['아기', '바다']), T('바다', '바다', ['바다', '사자']), T('사자', '사자', ['사자', '바다'])];
const lips8 = LIPS8;
const L = classRows(lips8, 'lips');
assert.ok(L && L.rows.length >= 2);
assert.equal(L.weak[0].id, 'v-round'); assert.deepEqual([L.weak[0].ok, L.weak[0].n], [1, 3]);
assert.deepEqual(L.rows.map((r) => [r.id, r.ok, r.n]), [['v-round', 1, 3], ['v-tip', 2, 4], ['v-closed', 1, 2], ['v-spread', 2, 2]]); // 안쪽(ㄱ) 1문항은 뺌
assert.deepEqual(L.weak[0].jamo, ['ㅜ', 'ㅠ']);
assert.ok(L.rows.every((r, i, a) => i === 0 || a[i - 1].pct <= r.pct)); // 약한 순
assert.equal(L.weak.length, 1); // 혀끝 2/4·입술 1/2 는 같은 50%라 빨강으로 가르지 않음
const tipL = tipOf(L, 'lips');
assert.match(tipL, /^우유를 오이·여우로 봤어요\. ㅗ·ㅜ는 입술이 앞으로 동그랗게 모여요/);
assert.doesNotMatch(tipL, /\d/); // 지어낸 수치 없음
assert.doesNotMatch(tipL, /치료/);

// 듣기 ㅅ·ㅈ 판: 마찰·예사 두 계열
const sj = [T('사', '자', ['사', '자']), T('사', '자', ['사', '자']), T('자', '자', ['사', '자']), T('사', '사', ['사', '자']), T('자', '자', ['사', '자']), T('자', '사', ['사', '자']), T('사', '사', ['사', '자']), T('자', '자', ['사', '자'])];
const S = classRows(sj, 'listen');
assert.deepEqual(S.rows.map((r) => [r.id, r.ok, r.n]), [['fric', 2, 4], ['lax', 3, 4]]);
assert.equal(S.axis, 0);
assert.equal(S.weak.length, 1); // 가장 잘한 계열과 같은 비율이 아니면 약함
assert.match(tipOf(S, 'listen'), /^사를 자로 들었어요\. ㅅ·ㅎ은/);
// ㅂ·ㄷ·ㄱ 판: 방법 축은 한 계열뿐 → 자리 축
const bdg = [T('바', '다', ['바', '다', '가']), T('다', '다', ['바', '다', '가']), T('가', '가', ['바', '다', '가']), T('바', '바', ['바', '다', '가']), T('다', '가', ['바', '다', '가']), T('가', '가', ['바', '다', '가'])];
const B = classRows(bdg, 'listen');
assert.equal(B.axis, 1);
assert.deepEqual(B.rows.map((r) => r.id).sort(), ['alveolar', 'labial', 'velar']);
// 한 계열뿐(ㅛ·ㅠ)이면 카드 없음, 문항 1개뿐인 계열은 뺌
assert.equal(classRows([T('요', '유', ['요', '유']), T('유', '유', ['요', '유'])], 'listen'), null);
assert.equal(classRows([T('사', '자', ['사', '자']), T('아', '아', ['아', '어'])], 'listen'), null);
// 재시험(retest) 문항은 빼고 첫 시도만(QADATA)
assert.deepEqual(tally([T('사', '자', ['사', '자']), { ...T('사', '사', ['사', '자']), retest: true }], MANNER).map((r) => [r.id, r.ok, r.n]), [['fric', 0, 1]]);
// exclude: 생활 소리 같은 판
assert.equal(tally([T('초인종', '조용함', ['초인종', '조용함'])], MANNER, { exclude: (t) => t.options.includes('조용함') }).length, 0);
// 모두 맞히면 약한 계열 없음, 풀이는 잘한 줄
const allOk = classRows(sj.map((t) => ({ ...t, picked: t.answer, correct: true })), 'listen');
assert.equal(allOk.weak.length, 0);
assert.match(tipOf(allOk, 'listen'), /고르게 잘 들었어요/);

// 말하기: 짚힌 소리의 계열
const says = [
  { text: '천천히 말씀해 주세요', tok: 'o:ㅊ', alt: 'o:ㅈ', re: '앱에는 ‘천천히’ 첫째 글자 ‘천’의 첫소리 ㅊ이 ㅈ처럼 들렸어요.', scored: true },
  { text: '다시 한번 말해 주시겠어요', scored: true },
  { text: '조금 크게 말해 주세요', scored: true },
  { text: '천천히 걸어요', tok: 'o:ㅊ', scored: true },
];
const P = speakRows(says);
assert.equal(P.weak[0].id, 'asp');
assert.equal(P.weak[0].ok, 1); assert.equal(P.weak[0].n, 3); // '크게'의 ㅋ도 거센소리
assert.ok(P.rows.length <= 4 && P.rows.length >= 2);
assert.match(tipOf(P, 'speak'), /^앱에는 ‘천천히’.*ㅈ처럼 들렸어요\. 거센소리는/);
assert.equal(speakRows(says.map((s) => ({ ...s, tok: undefined }))), null); // 짚힌 소리가 없으면 카드 없음
assert.equal(speakRows([{ text: '천천히', tok: 'o:ㅊ', scored: false }]), null); // 결과 안 나온 문장은 안 셈

// 지난 7일
const hist = [{ id: 'v-round', n: 8, ok: 4, pct: 50 }, { id: 'v-open', n: 10, ok: 5, pct: 50 }];
assert.equal(trendLine(L, hist, 'lips'), 'ㅜ·ㅠ는 지난 7일에도 자주 헷갈렸어요.');
assert.equal(trendLine(L, [{ id: 'v-round', n: 5, ok: 0, pct: 0 }], 'lips'), ''); // 6문항 미만이면 말하지 않음
const better = { rows: [{ id: 'fric', jamo: ['ㅅ'], pct: 100, n: 4 }, { id: 'lax', jamo: ['ㅈ'], pct: 75, n: 4 }], weak: [] };
assert.equal(trendLine(better, [{ id: 'fric', n: 10, ok: 5, pct: 50 }], 'listen'), 'ㅅ은 지난 7일보다 잘 들었어요.');
assert.match(tipOf(L, 'lips', 'ㅜ·ㅠ는 지난 7일에도 자주 헷갈렸어요.'), /모여요\. ㅜ·ㅠ는 지난 7일에도/);

// 연습할 짝
const pairs = [{ id: 'L2-6', set: ['ㅑ', 'ㅛ'] }, { id: 'L3-4', set: ['ㅅ', 'ㅈ'] }, { id: 'L3-6', set: ['ㅅ', 'ㅊ'] }, { id: 'L3-5', set: ['ㅈ', 'ㅊ'] }, { id: 'L4-0', set: ['손', '산', '선'] }];
const fr = S.weak[0];
assert.deepEqual(pickedJamo(fr), ['ㅈ']);
assert.equal(pickPair(pairs, fr, { picked: pickedJamo(fr) }).id, 'L3-4');
assert.equal(pickPair(pairs, { id: 'asp', jamo: ['ㅋ'], wrong: [] }, { axis: MANNER }).id, 'L3-6'); // 같은 계열 자모(ㅊ)를 가진 첫 짝
assert.equal(pickPair(pairs, { id: 'diph', jamo: ['ㅘ'], wrong: [] }, { axis: MANNER }), null);
assert.equal(jamoLabel(L.weak[0]), 'ㅜ·ㅠ');
console.log('sound-classes ok');

// 합친 뒤(MERGE 12-17): 모두 같은 비율이라 약한 계열이 없을 때, 낮은 판(0/4·0/2·0/2)에는 칭찬하지 않는다
{
  const tie = { rows: [{ id: 'a', name: '둥근 입 모음', pct: 0, n: 4, ok: 0 }, { id: 'b', name: '입술 닫는 소리', pct: 0, n: 2, ok: 0 }], weak: [] };
  const line = tipOf(tie, 'lips');
  assert.doesNotMatch(line, /잘 봤어요/); assert.equal(line, '둥근 입 모음 네 번, 입술 닫는 소리 두 번 헷갈렸어요.');
  // 3/4·3/4 같은 판: 사실대로 틀린 횟수(MERGE-fixb 12-17)
  const sj = { rows: [{ id: 'fric', name: '갈이소리', jamo: ['ㅅ'], pct: 75, n: 4, ok: 3 }, { id: 'lax', name: '예사소리', jamo: ['ㅈ'], pct: 75, n: 4, ok: 3 }], weak: [] };
  assert.equal(tipOf(sj, 'listen'), 'ㅅ·ㅈ 모두 한 번씩 헷갈렸어요.');
  const good = { rows: [{ id: 'a', name: '둥근 입 모음', pct: 100, n: 4, ok: 4 }, { id: 'b', name: '입술 닫는 소리', pct: 100, n: 2, ok: 2 }], weak: [] };
  assert.match(tipOf(good, 'lips'), /고르게 잘 봤어요/);
}
console.log('sound-classes 칭찬 문턱 ok');
