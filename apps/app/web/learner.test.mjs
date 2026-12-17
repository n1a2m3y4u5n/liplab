// 고도 난청 시작 경로 규칙(learner.js hearingTier·severeStep·eyesFirst·recommend) 확인.  node web/learner.test.mjs
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { hearingTier, betterEarPta, severeStep, eyesFirst, recommend, vibrateFor } = await import('./learner.js');

const ear = (db) => ({ 250: db, 500: db, 1000: db, 2000: db, 4000: db, 8000: db });
const ans = (pid, ok, t) => ({ kind: 'listen', pid, ok, t, n: 2 });
const many = (pid, n, okEvery = 1, t0 = 1) => Array.from({ length: n }, (_, i) => ans(pid, i % okEvery === 0, t0 + i));
let failed = 0;
const check = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };

check('정보가 없으면 늘 하던 대로', () => assert.equal(hearingTier({}), null));
check('정도 질문이 거의 안 들림·구별 어려움이면 고도', () => {
  assert.equal(hearingTier({ lv1: '소리가 거의 들리지 않음' }), 'severe');
  assert.equal(hearingTier({ lv1: '소리는 들리나 말소리 구별 어려움' }), 'severe');
  assert.equal(hearingTier({ lv1: '입모양을 같이 봐야 이해됨' }), null);
});
check('청력 검사표: 좋은 쪽 귀 4주파수 평균 65 dB 이상', () => {
  assert.equal(betterEarPta({ right: ear(70), left: ear(40) }), 40);
  assert.equal(hearingTier({ audiogram: { right: ear(70), left: ear(75) } }), 'severe');
  assert.equal(hearingTier({ audiogram: { right: ear(70), left: ear(40) } }), null);
  assert.equal(hearingTier({ audiogram: { right: { 500: 70 }, left: {} } }), null); // 칸이 모자라면 쓰지 않는다
  assert.equal(hearingTier({ hcConsent: false, audiogram: { right: ear(90), left: ear(90) } }), null); // 동의를 끄면 읽지 않는다
});
check('소리 체크가 있으면 그것을 따르고, 자기 입력이 고도면 한 칸 낮게', () => {
  assert.equal(hearingTier({ startPoint: 1 }), 'severe');
  assert.equal(hearingTier({ startPoint: 0 }), 'severe');
  assert.equal(hearingTier({ startPoint: 2 }), null);
  assert.equal(hearingTier({ startPoint: 2, lv1: '소리가 거의 들리지 않음' }), 'severe');
  assert.equal(hearingTier({ startPoint: 3, lv1: '소리가 거의 들리지 않음' }), null);
});
const SEV = { lv1: '소리는 들리나 말소리 구별 어려움' };
check('고도 경로는 소리 있음·없음부터, 8답 85%면 다음 짝', () => {
  assert.equal(severeStep({ events: [], profile: SEV }).id, 'L0-0');
  assert.equal(severeStep({ events: many('L0-0', 8), profile: SEV }).id, 'L0-5');
  assert.equal(severeStep({ events: many('L0-0', 8, 2), profile: SEV }).id, 'L0-0'); // 50%면 그대로
  assert.equal(severeStep({ events: [], profile: {} }), null);
});
check('경로를 다 마치면 모델 추천으로 돌아간다', () => {
  const ids = ['L0-0', 'L0-5', 'L0-4', 'L0-3', 'L1-0', 'L1-2', 'L1-1', 'L1-3', 'L1-4', 'L2-1', 'L2-0'];
  const ev = ids.flatMap((id, k) => many(id, 8, 1, k * 100));
  assert.equal(severeStep({ events: ev, profile: SEV }), null);
  assert.notEqual(recommend({ events: ev, profile: SEV })?.why, 'severe');
});
check('추천: 고도면 경로, 아니면 모음 짝부터', () => {
  assert.deepEqual(recommend({ events: [], profile: SEV }), { id: 'L0-0', why: 'severe' });
  assert.deepEqual(recommend({ events: [], profile: {} }), { id: 'L4-0', why: 'start' }); // 소리 체크를 건너뛰면 기본 시작점(낱말·문장)
});
check('소리 체크 시작점이 처음 권하는 짝을 정한다(가벼움·중간·고도·건너뛰기)', () => {
  assert.deepEqual(recommend({ events: [], profile: { startPoint: 4 } }), { id: 'L7-0', why: 'start' }); // 가벼움: 시작은 4단계(낱말과 숫자)까지
  assert.deepEqual(recommend({ events: [], profile: { startPoint: 3 } }), { id: 'L4-0', why: 'start' }); // 중간: 낱말·문장
  assert.deepEqual(recommend({ events: [], profile: { startPoint: 2 } }), { id: 'L2-0', why: 'start' }); // 소리 구별: 모음 짝
  assert.deepEqual(recommend({ events: [], profile: { startPoint: 1 } }), { id: 'L0-0', why: 'severe' }); // 고도: 소리 있음·없음부터
  assert.deepEqual(recommend({ events: [], profile: { startPoint: 0 } }), { id: 'L0-0', why: 'severe' });
  assert.deepEqual(recommend({ events: [], profile: {} }), { id: 'L4-0', why: 'start' }); // 건너뛰기 = 기본값
  assert.equal(recommend({ events: [], profile: { audiogram: { right: ear(80), left: ear(85) }, startPoint: 2 } }).why, 'severe'); // 청력 검사표가 고도면 소리 체크보다 한 칸 낮게 시작
});
check('눈으로 먼저: 소리 체크 0, 체크 전 거의 안 들림, 경로 16답 60% 미만', () => {
  assert.equal(eyesFirst({ events: [], profile: { startPoint: 0 } }), true);
  assert.equal(eyesFirst({ events: [], profile: { lv1: '소리가 거의 들리지 않음' } }), true);
  assert.equal(eyesFirst({ events: [], profile: SEV }), false);
  assert.equal(eyesFirst({ events: many('L0-0', 16, 2), profile: SEV }), true);
  assert.equal(eyesFirst({ events: many('L0-0', 16), profile: SEV }), false);
  assert.equal(eyesFirst({ events: many('L0-0', 16, 2), profile: {} }), false);
});
check('진동은 고도 경로의 짝에서만', () => {
  assert.equal(vibrateFor('L0-0', SEV), true);
  assert.equal(vibrateFor('L3-0', SEV), false);
  assert.equal(vibrateFor('L0-0', {}), false);
});
check('저장소에서 읽기(기본 인자)', () => {
  store.set('liplab.dc1.v1', JSON.stringify(SEV));
  store.set('liplab.r5.learn.v1', JSON.stringify({ events: many('L0-0', 8) }));
  assert.equal(severeStep().id, 'L0-5');
  store.clear();
});

if (failed) { console.log(`${failed}개 실패`); process.exit(1); }
console.log('모두 통과');
