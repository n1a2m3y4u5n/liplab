// node web/speak-quant.test.mjs — 말하기 정량 분석(SPEAKQ): 점수·띠 칩·크기 말·반음·자/초·지난번 대비·짚힌 소리 횟수
import assert from 'node:assert/strict';
import { scoreOf, activeDbfs, loudQ, pitchQ, paceQ, spotsOf, hitCounts, hitsLine, loudWord, scoreLabel, SCORE_LABELS, chipOf, roundSummary, lastAvg, deltaText, weekTrend, weekAvg, weekWeak, weakPractice, DB_OK } from './speak-quant.js';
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
assert.equal(loudQ(-41).word, '기준보다 3dB 작아요'); // 음수 dBFS 는 보이지 않고 기준 범위(−38~−22)와의 차이만
assert.equal(loudQ(-18).word, '기준보다 4dB 커요');
assert.equal(loudWord(-38.4), '알맞아요'); // 여유 2dB 안쪽
assert.equal(loudQ(-21.5).key, 'ok'); assert.equal(loudQ(-21.5).word, '알맞아요'); // MERGE-scorerpath: 1dB 커요 빨강이던 값
assert.equal(loudQ(-20).key, 'ok'); assert.equal(loudQ(-19.9).key, 'loud'); // 범위 끝 −22 에서 2dB 까지는 알맞음, 넘으면 빨강
assert.equal(loudQ(-19.5).key, 'loud'); assert.equal(loudQ(-19.5).word, '기준보다 3dB 커요'); // 2.5dB 밖 → 빨강, N 은 실제 차이 2.5 → 3
assert.equal(loudQ(-40).key, 'ok'); assert.equal(loudQ(-40.5).key, 'quiet');
assert.equal(pitchQ(3.4, 6).key, 'ok'); // 배율 0.57: 0.6 아래지만 ±10% 여유(0.54) 안쪽
assert.equal(pitchQ(3, 6).key, 'flat'); // 0.5 → 여유 밖
assert.equal(paceQ(3.0, 2, 10).key, 'ok'); // 1.5배: 1.45 넘지만 여유(1.595) 안쪽
assert.equal(paceQ(1.3, 2, 10).key, 'ok'); assert.equal(paceQ(1.2, 2, 10).key, 'fast'); // 0.65배는 여유(0.63) 안, 0.6배는 밖
assert.equal(loudWord(-22), '알맞아요');
assert.equal(loudWord(null), '');

/* 띠 칩: 점수 구간 80/65/50, 짚은 글자가 있으면 한 단계 낮춤 */
assert.deepEqual(SCORE_LABELS.map(([n]) => n), [80, 65, 50, 0]);
assert.equal(scoreLabel(91), '아주 가까워요');
assert.equal(scoreLabel(80), '아주 가까워요');
assert.equal(scoreLabel(79), '가까워요');
assert.equal(scoreLabel(65), '가까워요');
assert.equal(scoreLabel(64), '조금 달라요');
assert.equal(scoreLabel(50), '조금 달라요');
assert.equal(scoreLabel(49), '많이 달라요');
assert.equal(scoreLabel(78, { lower: true }), '조금 달라요');
assert.equal(scoreLabel(30, { lower: true }), '많이 달라요'); // 맨 아래에서 더 내려가지 않음
assert.equal(scoreLabel(null), '');
/* 두 번 깎기 금지: BAND 점수면 짚어도 구간 그대로, display 옛 경로만 한 단계 낮춤 */
assert.equal(chipOf({ score: 58, banded: true, marked: true }), '조금 달라요');
assert.equal(chipOf({ score: 58, banded: false, marked: true }), '많이 달라요');
assert.equal(chipOf({ score: 82, banded: true }), '아주 가까워요');
assert.equal(loudQ(-30, { clipped: true }).word, '너무 커서 깨졌어요');

/* 높낮이 반음: 내 폭 3, 본보기 6 → 기준 3.6~10.2, 조금 평평 */
const p = pitchQ(3, 6);
assert.equal(p.semi, 3); assert.equal(p.lo, 3.6); assert.equal(p.hi, 10.2); assert.equal(p.word, '조금 평평');
assert.equal(pitchQ(6, 6).key, 'ok');
assert.equal(pitchQ(11, 6).key, 'ok'); assert.equal(pitchQ(12, 6).key, 'wide'); // 1.83배는 여유(1.87) 안, 2배는 밖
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

/* 짚힌 소리 횟수: 점수가 나온 문장만, 많이 짚힌 순, % 없음 */
const says = [
  { text: '천천히', score: 80, tok: 'o:ㅊ' },
  { text: '천천히', score: 70, tok: 'o:ㅊ' },
  { text: '천천히', score: 75, tok: 'n:ㅓ' },
  { text: '안녕', score: 60, tok: 'c:ㄴ' },
  { text: '천천히', score: 90, tok: '' },
  { text: '천천히', score: null, tok: 'o:ㅊ' }, // 보류 — 세지 않음
];
const hc = hitCounts(says);
assert.deepEqual(hc.map((h) => [h.name, h.miss]), [['ㅊ', 2], ['ㅓ', 1], ['받침 ㄴ', 1]]);
assert.equal(hc[0].label, '첫소리 ㅊ');
assert.equal(hitsLine(hc), 'ㅊ 2번 · ㅓ 1번 · 받침 ㄴ 1번');
assert.equal(hitsLine([]), '짚힌 소리 없어요');
assert.ok(!('pct' in hc[0]));

/* 판 끝 요약 */
const sum = roundSummary([
  { text: '천천히', score: 80, tok: 'o:ㅊ', voice: { loud: loudQ(-30), pitch: pitchQ(3, 6), pace: paceQ(1.25, 2, 10) } },
  { text: '천천히', score: 91, tok: '', voice: { loud: loudQ(-41), pitch: pitchQ(6, 6), pace: paceQ(2, 2, 10) } },
  { text: '천천히', score: null, tok: '', voice: {} },
]);
assert.equal(sum.avg, 86); // (80+91)/2 = 85.5 → 86
assert.equal(sum.scored, 2);
assert.deepEqual(sum.scores, [80, 91, null]);
assert.equal(sum.loud.value, -35); assert.equal(sum.loud.word, '알맞아요'); assert.equal(sum.loud.inside, 1); assert.equal(sum.loud.n, 2);
assert.equal(sum.pitch.value, 4.5); assert.equal(sum.pitch.inside, 1);
assert.equal(sum.pace.value, 6.5); assert.equal(sum.pace.inside, 1);
assert.equal(sum.weak.tok, 'o:ㅊ');
assert.equal(roundSummary([{ text: '가', score: null }]).avg, null);
/* 보류 문장은 목소리 평균에서 뺀다, 평균마다 판정 말(key·word) */
const hs = roundSummary([
  { text: '천천히', score: 84, tok: '', voice: { loud: loudQ(-12), pitch: pitchQ(6, 6), pace: paceQ(2, 2, 10) } },
  { text: '천천히', score: null, tok: '', hold: true, voice: { loud: loudQ(-50), pitch: pitchQ(1, 6), pace: paceQ(4, 2, 10) } },
]);
assert.equal(hs.loud.n, 1); assert.equal(hs.loud.value, -12); assert.equal(hs.loud.key, 'loud'); assert.equal(hs.loud.word, '기준보다 10dB 커요');
assert.equal(hs.pitch.key, 'ok'); assert.equal(hs.pitch.word, '알맞아요');
assert.equal(hs.pace.key, 'ok');
assert.equal(sum.pitch.word, '알맞아요'); // 배율 평균 (0.5+1)/2 = 0.75 → 범위 안
assert.equal(roundSummary([{ text: '가', score: null, hold: true, voice: { loud: loudQ(-30) } }]).loud, null); // 보류뿐이면 잴 수 없음 // 점수 없으면 평균도 없다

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
assert.deepEqual(ww.map((x) => [x.tok, x.miss]), [['o:ㅊ', 1], ['n:ㅓ', 1]]); // 같은 횟수면 첫소리 → 모음 → 받침 순, 7일 밖은 뺌
assert.ok(ww.length <= 3);

/* 약한 소리 연습: 첫소리 ㅊ(ㅈ처럼) → ㅈ·ㅊ 판, 모음 → 모음 만들기, 받침 ㄴ → L3-11 */
assert.equal(weakPractice({ slot: 0, jamo: 'ㅊ' }, BOARDS[3], 'ㅈ').href, '#/practice/speak?w=3&pair=L3-5');
assert.equal(weakPractice({ slot: 1, jamo: 'ㅓ' }, BOARDS[3]).href, '#/practice/speak/vowel');
assert.equal(weakPractice({ slot: 2, jamo: 'ㄴ' }, BOARDS[3]).href, '#/practice/speak?w=3&pair=L3-11');
assert.equal(weakPractice({ slot: 0, jamo: 'ㅎ' }, BOARDS[3]), null); // 연습 판이 없으면 지어내지 않음
assert.equal(weakPractice(null), null);

/* 받침은 대표음(옷 → c:ㄷ) */
assert.deepEqual(spotsOf('옷').filter((x) => x.slot === 2).map((x) => x.jamo), ['ㄷ']);

console.log('speak-quant: 모두 통과');
