// node web/speak-quant.test.mjs — 말하기 정량 분석(SPEAKQ): 점수·dB·반음·자/초·지난번 대비·소리별 정확도
import assert from 'node:assert/strict';
import { scoreOf, activeDbfs, loudQ, pitchQ, paceQ, spotsOf, slotAccuracy, jamoAccuracy, roundSummary, lastAvg, deltaText, weekTrend, weekAvg, weekWeak, weakPractice, DB_OK } from './speak-quant.js';
import { BOARDS } from './speak-words.js';

/* 점수: BAND 새 점수(score) → therapist.display → 보류는 null */
assert.equal(scoreOf(null), null);
assert.equal(scoreOf({ status: 'abstain', abstain: 'no_speech' }), null);
assert.equal(scoreOf({ status: 'scored', band: 'mid', therapist: { display: 81.6 } }), 82);
assert.equal(scoreOf({ status: 'scored', band: 'mid', score: 77.2, therapist: { display: 81.6 } }), 77); // BAND 점수가 먼저
assert.equal(scoreOf({ status: 'scored', band: 'high' }), null); // 숫자가 없으면 만들지 않는다
assert.equal(scoreOf({ status: 'scored', therapist: { display: 120 } }), 100);

/* 크기 dB: 서버와 같은 식 — 진폭 0.1 사인 → RMS 0.0707 → −23.0dBFS. 무음 칸은 활성 구간에서 빠진다 */
const sr = 16000;
const tone = (amp, sec) => Float32Array.from({ length: sr * sec }, (_, i) => amp * Math.sin((2 * Math.PI * 200 * i) / sr));
assert.equal(activeDbfs(tone(0.1, 1)), -23);
const withSilence = new Float32Array(sr * 2); withSilence.set(tone(0.1, 1), sr / 2);
assert.equal(activeDbfs(withSilence), -23); // 앞뒤 무음이 있어도 같은 값(활성 구간 평균)
assert.equal(activeDbfs(new Float32Array(sr)), null); // 무음 → 셀 수 없음
assert.equal(activeDbfs(tone(0.001, 1)), null); // −63dBFS: 바닥(−50) 아래
assert.deepEqual(DB_OK, [-38, -22]);
assert.equal(loudQ(null), null);
assert.equal(loudQ(-30).word, '알맞아요');
assert.equal(loudQ(-30).db, -30);
assert.equal(loudQ(-41).key, 'quiet');
assert.equal(loudQ(-18).word, '조금 커요');
assert.equal(loudQ(-30, { clipped: true }).word, '너무 커서 깨졌어요');

/* 높낮이 반음: 내 폭 3, 본보기 6 → 기준 3.6~10.2, 조금 평평 */
const p = pitchQ(3, 6);
assert.equal(p.semi, 3); assert.equal(p.lo, 3.6); assert.equal(p.hi, 10.2); assert.equal(p.word, '조금 평평');
assert.equal(pitchQ(6, 6).key, 'ok');
assert.equal(pitchQ(11, 6).key, 'wide');
assert.equal(pitchQ(null, 6), null);
assert.equal(pitchQ(3, 0), null);

/* 빠르기 자/초: 10글자, 본보기 2초(5자/초) → 기준 5/1.45=3.4 ~ 5/0.7=7.1 */
const f = paceQ(1.25, 2, 10); // 8자/초, 0.625배 → 조금 빨라요
assert.equal(f.sps, 8); assert.equal(f.lo, 3.4); assert.equal(f.hi, 7.1); assert.equal(f.word, '조금 빨라요');
assert.equal(paceQ(2, 2, 10).key, 'ok');
assert.equal(paceQ(3.2, 2, 10).word, '조금 느려요');
assert.equal(paceQ(2, 0, 10), null); // 본보기 길이를 모르면 없음
assert.equal(paceQ(0, 2, 10), null);

/* 소리 자리: '천천히' = ㅊㅓㄴ ㅊㅓㄴ ㅎㅣ → 초성 3, 중성 3, 종성 2. '아이' 의 ㅇ 은 초성에서 뺀다 */
const sp = spotsOf('천천히');
assert.equal(sp.filter((x) => x.slot === 0).length, 3);
assert.equal(sp.filter((x) => x.slot === 2).length, 2);
assert.equal(spotsOf('아이').filter((x) => x.slot === 0).length, 0);

/* 소리별 정확도: 점수가 나온 문장만, 짚힌 자리 하나씩 뺀다 */
const says = [
  { text: '천천히', score: 80, tok: 'o:ㅊ' },
  { text: '천천히', score: 90, tok: '' },
  { text: '천천히', score: null, tok: 'o:ㅊ' }, // 보류 — 세지 않음
];
const acc = slotAccuracy(says);
assert.deepEqual(acc.map((r) => [r.name, r.ok, r.n, r.pct]), [['초성', 5, 6, 83], ['중성', 6, 6, 100], ['종성', 4, 4, 100]]);
const ja = jamoAccuracy(says);
assert.equal(ja.length, 1);
assert.equal(ja[0].tok, 'o:ㅊ'); assert.equal(ja[0].n, 4); assert.equal(ja[0].ok, 3); assert.equal(ja[0].pct, 75); assert.equal(ja[0].label, '첫소리 ㅊ');

/* 판 끝 요약 */
const sum = roundSummary([
  { text: '천천히', score: 80, tok: 'o:ㅊ', voice: { loud: loudQ(-30), pitch: pitchQ(3, 6), pace: paceQ(1.25, 2, 10) } },
  { text: '천천히', score: 91, tok: '', voice: { loud: loudQ(-41), pitch: pitchQ(6, 6), pace: paceQ(2, 2, 10) } },
  { text: '천천히', score: null, tok: '', voice: {} },
]);
assert.equal(sum.avg, 86); // (80+91)/2 = 85.5 → 86
assert.equal(sum.scored, 2);
assert.deepEqual(sum.scores, [80, 91, null]);
assert.equal(sum.loud.value, -35); assert.equal(sum.loud.inside, 1); assert.equal(sum.loud.n, 2);
assert.equal(sum.pitch.value, 4.5); assert.equal(sum.pitch.inside, 1);
assert.equal(sum.pace.value, 6.5); assert.equal(sum.pace.inside, 1);
assert.equal(sum.weak.tok, 'o:ㅊ');
assert.equal(roundSummary([{ text: '가', score: null }]).avg, null); // 점수 없으면 평균도 없다

/* 지난번 대비: 같은 열쇠의 바로 전 회차 평균만 */
const ss = [
  { kind: 'speak', key: 'speak:sent', avg: 70, id: 's1', t: 1 },
  { kind: 'speak', key: 'speak:sent', avg: 78, id: 's2', t: 2 },
  { kind: 'speak', key: 'speak:L3-4', avg: 50, id: 's3', t: 3 },
  { kind: 'speak', key: 'speak:sent', id: 's4', t: 4 }, // 평균 없는 회차(예전 기록)는 건너뜀
  { kind: 'speak', key: 'speak:sent', avg: 99, id: 'now', t: 5 }, // 이번 판
];
assert.equal(lastAvg(ss, { key: 'speak:sent', exceptId: 'now' }), 78);
assert.equal(lastAvg(ss, { key: 'speak:w4-1', exceptId: 'now' }), null); // 처음
assert.equal(deltaText(82, 78), '지난번보다 +4점');
assert.equal(deltaText(75, 78), '지난번보다 −3점');
assert.equal(deltaText(78, 78), '지난번과 같아요');
assert.equal(deltaText(78, null), '');

/* 기록 탭: 최근 7일 날짜별 평균, 약점 상위 3 */
const now = new Date(2026, 11, 17, 15).getTime(); const D = 86400000;
const ev = [
  { kind: 'speak', t: now - 8 * D, item: '천천히', score: 10, tok: 'o:ㅊ' }, // 7일 밖
  { kind: 'speak', t: now - 2 * D, item: '천천히', score: 70, tok: 'o:ㅊ' },
  { kind: 'speak', t: now - 2 * D + 1000, item: '천천히', score: 81, tok: '' },
  { kind: 'speak', t: now, item: '천천히', score: 88, tok: 'n:ㅓ' },
  { kind: 'speak', t: now, item: '천천히', band: 'mid' }, // 점수 없는 예전 기록
  { kind: 'listen', t: now, item: '사과', ok: true },
];
const tr = weekTrend(ev, now);
assert.deepEqual(tr.map((x) => [x.avg, x.n]), [[76, 2], [88, 1]]);
assert.equal(weekAvg(ev, now), 80); // (70+81+88)/3 = 79.7 → 80, 7일 밖·점수 없는 기록은 뺌
assert.equal(weekAvg([], now), null);
const ww = weekWeak(ev, now);
assert.deepEqual(ww.map((x) => x.tok), ['n:ㅓ', 'o:ㅊ']); // 첫소리 ㅊ 6자리 중 1번 짚힘(83%), 모음 ㅓ 6자리 중 1번(83%) — 같으면 많이 짚힌 쪽, 그다음 글자 순
assert.ok(ww.length <= 3);

/* 약한 소리 연습: 첫소리 ㅊ(ㅈ처럼) → ㅈ·ㅊ 판, 모음 → 모음 만들기, 받침 ㄴ → L3-11 */
assert.equal(weakPractice({ slot: 0, jamo: 'ㅊ' }, BOARDS[3], 'ㅈ').href, '#/practice/speak?w=3&pair=L3-5');
assert.equal(weakPractice({ slot: 1, jamo: 'ㅓ' }, BOARDS[3]).href, '#/practice/speak/vowel');
assert.equal(weakPractice({ slot: 2, jamo: 'ㄴ' }, BOARDS[3]).href, '#/practice/speak?w=3&pair=L3-11');
assert.equal(weakPractice({ slot: 0, jamo: 'ㅎ' }, BOARDS[3]), null); // 연습 판이 없으면 지어내지 않음
assert.equal(weakPractice(null), null);

/* 받침은 대표음(옷 → c:ㄷ), 철자에 없는 짚힌 소리(약은 → 야근의 o:ㄱ)도 한 번 나온 것으로 센다 */
assert.deepEqual(spotsOf('옷').filter((x) => x.slot === 2).map((x) => x.jamo), ['ㄷ']);
const lia = jamoAccuracy([{ text: '약은', score: 70, tok: 'o:ㄱ' }]);
assert.equal(lia[0].n, 1); assert.equal(lia[0].miss, 1); assert.equal(lia[0].pct, 0);
assert.deepEqual(slotAccuracy([{ text: '약은', score: 70, tok: 'o:ㄱ' }]).map((r) => r.name), ['중성', '종성']); // 초성 자리가 없는 문장이면 초성 줄을 만들지 않는다

console.log('speak-quant: 모두 통과');
