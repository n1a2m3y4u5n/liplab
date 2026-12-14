// 자동 리뷰 요청 조건(review-plan.js) 단위 시험.  node web/review-plan.test.mjs
import assert from 'node:assert/strict';
import { decide, RULE } from './review-plan.js';
import { DAY } from './notify-plan.js';

let failed = 0;
const check = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };

const NOW = new Date(2026, 11, 14, 20, 0).getTime();
const day = (back) => NOW - back * DAY;
const sess = (n) => Array.from({ length: n }, (_, i) => ({ t: day(i % 9), kind: 'listen', count: 10, wrong: 1 }));
const evs = (days) => days.map((b) => ({ t: day(b), kind: 'listen', ok: true }));
const base = () => ({ now: NOW, events: evs([0, 1, 2, 3, 4, 5]), sessions: sess(16), finished: { count: 10, wrong: 1 }, state: { firstRun: day(10), lastError: 0, shown: [] } });

check('조건을 모두 채우면 요청한다', () => assert.deepEqual(decide(base()), { ok: true, reason: '' }));
check('서로 다른 날 5일 미만이면 안 한다', () => {
  const b = base(); b.events = evs([0, 1, 2]); b.sessions = sess(16).map((s) => ({ ...s, t: day(0) }));
  assert.equal(decide(b).reason, 'days');
});
check('연습 15번 미만이면 안 한다', () => { const b = base(); b.sessions = sess(14); assert.equal(decide(b).reason, 'sessions'); });
check('방금 연습이 잘 끝나지 않았으면 안 한다(정답률 85% 미만·문제 5개 미만)', () => {
  const b = base(); b.finished = { count: 10, wrong: 3 }; assert.equal(decide(b).reason, 'result');
  b.finished = { count: 4, wrong: 0 }; assert.equal(decide(b).reason, 'result');
  b.finished = { count: 10, wrong: 1 }; assert.equal(decide(b).ok, true);
});
check('최근 3일 안에 오류·실패가 있었으면 안 한다', () => {
  const b = base(); b.state.lastError = day(2); assert.equal(decide(b).reason, 'error');
  b.state.lastError = day(4); assert.equal(decide(b).ok, true);
});
check('첫 실행 3일 뒤부터', () => {
  const b = base(); b.state.firstRun = day(2); assert.equal(decide(b).reason, 'new');
  b.state.firstRun = 0; assert.equal(decide(b).reason, 'new');
});
check('한 사용자에게 90일에 한 번, 총 3번까지', () => {
  const b = base(); b.state.shown = [day(30)]; assert.equal(decide(b).reason, 'gap');
  b.state.shown = [day(91)]; assert.equal(decide(b).ok, true);
  b.state.shown = [day(300), day(200), day(100)]; assert.equal(decide(b).reason, 'max');
  assert.equal(RULE.maxTotal, 3); assert.equal(RULE.gapDays, 90);
});

if (failed) { console.log(`${failed}개 실패`); process.exit(1); }
console.log('모두 통과');
