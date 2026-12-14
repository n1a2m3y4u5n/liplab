// 똑똑한 연습 알림 계획(notify-plan.js) 단위 시험.  node web/notify-plan.test.mjs
import assert from 'node:assert/strict';
import { plan, habit, practiceDays, slotMinute, ignoreStreak, gapDays, pickMessage, reconcile, POOL, KINDS, DAY } from './notify-plan.js';

let failed = 0;
const check = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };

const NOW = new Date(2026, 11, 14, 12, 0).getTime(); // 2026-12-14 월요일 낮 12시
const at = (back, h, m = 0) => { const d = new Date(NOW); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, h, m).getTime(); };
const ev = (back, h, m = 0) => ({ t: at(back, h, m), kind: 'listen', ok: true, item: '소' });
const clock = (t) => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
const ymd = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const dayDiff = (t, base = NOW) => Math.round((ymd(t) - ymd(base)) / DAY);
const first = (events, extra = {}) => plan({ now: NOW, events, ...extra })[0];

/* ── 패턴 3종 ── */
check('저녁형: 매일 20:10쯤 연습 → 오늘 19:55에 한 번', () => {
  const n = first([1, 2, 3, 4, 5, 6].map((b) => ev(b, 20, 10)));
  assert.equal(dayDiff(n.at), 0); assert.equal(clock(n.at), '19:55');
});
check('아침형: 07:45쯤 연습 → 조용한 시간(08시 전)이라 08:00으로, 오늘 12시가 지났으니 내일', () => {
  const n = first([1, 2, 3, 4, 5].map((b) => ev(b, 7, 45)));
  assert.equal(dayDiff(n.at), 1); assert.equal(clock(n.at), '8:00');
});
check('요일 가중: 주말은 아침, 평일은 저녁에 연습하면 토요일 습관 시각이 월요일보다 이르다', () => {
  const evs = [ev(1, 9), ev(2, 9), ev(3, 20), ev(4, 20), ev(5, 20), ev(6, 20), ev(8, 9), ev(9, 9)];
  const days = practiceDays(evs);
  const sat = new Date(2026, 11, 19).getTime(); const mon = new Date(2026, 11, 21).getTime();
  assert.ok(habit(days, NOW, sat).minute < habit(days, NOW, mon).minute, `토 ${habit(days, NOW, sat).minute} < 월 ${habit(days, NOW, mon).minute}`);
});
check('기록이 3일 미만이면 첫 연습 시각 기준', () => {
  const evs = [ev(2, 21, 10), ev(1, 18, 0)];
  const h = habit(practiceDays(evs), NOW);
  assert.equal(h.basis, 'first'); assert.equal(h.minute, 21 * 60 + 10);
  assert.equal(clock(first(evs).at), '20:55');
});
check('기록이 전혀 없으면 저녁 7시 15분 전', () => {
  assert.equal(habit([], NOW).basis, 'none');
  assert.equal(clock(first([]).at), '18:45');
});
check('자정을 넘나드는 시각도 원형 평균으로(23:50·00:10 → 자정 근처)', () => {
  const m = habit(practiceDays([ev(1, 23, 50), ev(2, 0, 10), ev(3, 23, 50), ev(4, 0, 10)]), NOW).minute;
  assert.ok(m < 30 || m > 1410, `분 ${m}`);
});

/* ── 오늘 이미 연습 · 조용한 시간 ── */
check('오늘 이미 연습했으면 오늘은 안 보낸다', () => {
  const evs = [1, 2, 3, 4].map((b) => ev(b, 20, 10)).concat([ev(0, 9)]);
  assert.equal(dayDiff(first(evs).at), 1);
});
check('조용한 시간(22:00~08:00)에는 보내지 않는다', () => {
  assert.equal(slotMinute(22 * 60 + 40), 21 * 60 + 30);
  assert.equal(slotMinute(5 * 60 + 30), 8 * 60);
  assert.equal(slotMinute(23 * 60 + 30), 21 * 60 + 30);
  for (let m = 0; m < 1440; m += 7) { const s = slotMinute(m); assert.ok(s >= 8 * 60 && s < 22 * 60, `습관 ${m} → ${s}`); }
  const h = new Date(first([1, 2, 3, 4].map((b) => ev(b, 23, 30))).at).getHours();
  assert.ok(h >= 8 && h < 22, `시 ${h}`);
});
check('하루 최대 1번: 예약 목록의 날이 서로 다르다', () => {
  const list = plan({ now: NOW, events: [1, 2, 3, 4, 5].map((b) => ev(b, 20, 10)) });
  const days = list.map((n) => dayDiff(n.at));
  assert.equal(new Set(days).size, days.length);
});

/* ── 피로 감소 ── */
const sent = (back, opened) => ({ at: at(back, 19, 55), key: `x${back}`, opened });
const OLD = [11, 12, 13, 14].map((b) => ev(b, 20, 10)); // 연습은 열흘 넘게 전(저녁 습관)
check('연속 무시 수와 쉬는 날', () => {
  assert.equal(ignoreStreak([sent(5, true), sent(4, false), sent(3, false)]), 2);
  assert.equal(ignoreStreak([sent(3, false), sent(2, true)]), 0);
  assert.equal([0, 2, 3, 6, 7, 9].map(gapDays).join(), '1,1,2,2,3,3');
});
check('잘 보고 있으면 매일(어제 보냈어도 오늘 보낸다)', () => {
  assert.equal(dayDiff(first(OLD, { history: [sent(1, true)] }).at), 0);
});
check('3번 연속 무시하면 이틀에 한 번: 어제 보냈다면 오늘은 쉰다', () => {
  const n = first(OLD, { history: [sent(3, false), sent(2, false), sent(1, false)] });
  assert.equal(dayDiff(n.at), 1);
});
check('3번 연속 무시: 그제 보냈다면 오늘은 보낸다(간격 2일)', () => {
  const n = first(OLD, { history: [sent(4, false), sent(3, false), sent(2, false)] });
  assert.equal(dayDiff(n.at), 0);
});
check('7번 연속 무시하면 사흘에 한 번(주 2번쯤)', () => {
  const hist = [7, 6, 5, 4, 3, 2, 1].map((b) => sent(b, false));
  assert.equal(ignoreStreak(hist), 7);
  assert.equal(dayDiff(first(OLD, { history: hist }).at), 2); // 어제 보냈으니 사흘 뒤가 아니라 모레(간격 3일: 어제+3)
  const hist2 = [9, 8, 7, 6, 5, 4, 3].map((b) => sent(b, false));
  assert.equal(dayDiff(first(OLD, { history: hist2 }).at), 0);
});
check('앱을 열어 본 알림이 끼면 다시 매일로 돌아온다', () => {
  assert.equal(ignoreStreak([sent(4, false), sent(3, false), sent(2, false), sent(1, true)]), 0);
});
check('예약이 지나면 24시간 안에 앱을 열었는지로 본 것·무시한 것을 가른다', () => {
  const r = reconcile({ planned: [{ at: NOW - 2 * 3600_000, key: 'a' }, { at: NOW - 3 * DAY, key: 'b' }, { at: NOW + DAY, key: 'c' }], history: [] }, NOW);
  assert.deepEqual(r.history.map((h) => [h.key, h.opened]), [['a', true], ['b', false]]);
  assert.deepEqual(r.planned.map((p) => p.key), ['c']);
});

/* ── 문구 ── */
check('문구 풀 40개 이상, 종류가 다 있다', () => {
  assert.ok(POOL.length >= 40, `${POOL.length}개`);
  for (const k of ['generic', 'streak', 'review', 'step', 'away3', 'away7', 'away14', 'weekly', 'eyes', 'severe']) assert.ok(KINDS.includes(k), k);
  assert.equal(new Set(POOL.map((m) => m.id)).size, POOL.length);
});
check('금지 표현 없음: 치료·청력 개선·진단·정상·이모지·협박·죄책감', () => {
  const BAD = /치료|청력 개선|진단|정상|안 하면|안하면|잊|포기|실망|왜 |벌써|큰일|후회|반드시|서둘러/;
  const EMOJI = /\p{Extended_Pictographic}/u;
  for (const m of POOL) {
    const t = `${m.title} ${m.body}`;
    assert.ok(!BAD.test(t), `금지어: ${t}`);
    assert.ok(!EMOJI.test(t), `이모지: ${t}`);
    assert.ok(m.body.length <= 48, `길다(${m.body.length}): ${m.body}`);
  }
});
check('채워 넣기: 모든 문구가 자리표시자 없이 나온다', () => {
  for (const m of POOL) {
    const others = Object.fromEntries(POOL.filter((x) => x.id !== m.id).map((x) => [x.id, NOW]));
    const out = pickMessage({
      now: NOW, dayKey: 'k', dow: m.kind === 'weekly' ? 0 : 3, streak: 4, weeklyDays: 5, reviewPair: '사·자', step: '낱말과 숫자',
      daysAway: m.kind.startsWith('away') ? Number(m.kind.slice(4)) : 0, eyes: m.kind === 'eyes', severe: m.kind === 'severe', recent: others,
    });
    if (m.kind === 'eyes' || m.kind === 'severe' || m.kind === 'generic') continue; // 순서상 다른 종류가 먼저 올 수 있어 아래 시험이 따로 본다
    assert.ok(out && out.id === m.id, `${m.id} 가 뽑히지 않음(${out?.id})`);
    assert.ok(!/[{}]/.test(out.title + out.body), out.body);
  }
  const g = pickMessage({ now: NOW, dayKey: 'z', dow: 3, streak: 0, daysAway: 0, recent: {} });
  assert.equal(g.kind, 'generic'); assert.ok(!/[{}]/.test(g.body));
});
check('실제 복습 항목 이름이 들어간다(어제 헷갈린 짝)', () => {
  const n = first([1, 2, 3].map((b) => ev(b, 20, 10)), { context: { reviewPair: '사·자' } });
  assert.equal(n.kind, 'review'); assert.ok(n.body.includes('사·자'));
  assert.equal(n.link, '#/practice/review?go=1');
});
check('새 단계가 열리면 단계 이름을 말한다', () => {
  const n = first([1, 2, 3].map((b) => ev(b, 20, 10)), { context: { step: '자음' } });
  assert.equal(n.kind, 'step'); assert.ok(n.body.includes('자음'));
});
check('연속 학습 문구에 n일째(숫자)', () => {
  const n = first([1, 2, 3, 4].map((b) => ev(b, 20, 10)));
  assert.equal(n.kind, 'streak'); assert.ok(/4|5/.test(n.title + n.body), n.body);
});
check('일요일 주간 요약', () => {
  const sat = new Date(2026, 11, 19, 12, 0).getTime();
  const evs = [0, 1, 2, 3].map((b) => ({ t: new Date(2026, 11, 19 - b, 20, 10).getTime(), kind: 'listen', ok: true }));
  const n = plan({ now: sat, events: evs })[0];
  assert.equal(new Date(n.at).getDay(), 0);
  assert.equal(n.kind, 'weekly'); assert.ok(/4|3/.test(n.body), n.body);
});
check('고도 경로·눈으로 먼저 사용자에게는 맞는 문구가 섞인다', () => {
  const run = (context) => { const kinds = new Set(); for (let d = 0; d < 20; d++) { const n = plan({ now: NOW + d * DAY, events: [1, 2, 3].map((b) => ev(b - d, 20, 10)), context })[0]; if (n) kinds.add(n.kind); } return kinds; };
  assert.ok(run({ eyes: true }).has('eyes'));
  assert.ok(run({ severe: true }).has('severe'));
});
check('같은 문구는 7일 안에 되풀이하지 않는다(30일 모의)', () => {
  const log = []; let history = []; const events = [];
  for (let d = 0; d < 30; d++) {
    const now = NOW + d * DAY;
    events.push({ t: new Date(2026, 11, 14 + d - 1, 20, 10).getTime(), kind: 'listen', ok: true }, { t: new Date(2026, 11, 14 + d - 2, 20, 10).getTime(), kind: 'listen', ok: true });
    const n = plan({ now, events, history })[0];
    if (!n) continue;
    log.push({ at: n.at, key: n.key });
    history = [...history, { at: n.at, key: n.key, opened: true }];
  }
  for (let i = 0; i < log.length; i++) for (let j = i + 1; j < log.length; j++) {
    if (log[i].key === log[j].key) assert.ok(log[j].at - log[i].at > 7 * DAY, `${log[i].key} ${(log[j].at - log[i].at) / DAY}일`);
  }
  assert.ok(log.length >= 25, `${log.length}번`);
});

/* ── 오랜만 복귀 ── */
check('쉬는 중이면 복귀 알림이 다음 1건 뒤에 예약된다(최대 4건, 번호 2001~2004)', () => {
  const list = plan({ now: NOW, events: [ev(2, 20, 10), ev(3, 20, 10), ev(4, 20, 10)] });
  assert.ok(list.length >= 2 && list.length <= 4, `${list.length}건`);
  assert.ok(list.every((n) => n.id >= 2001 && n.id <= 2004));
  assert.ok(list.slice(1).every((n) => n.kind.startsWith('away') && n.at > list[0].at));
});
check('3일째 쉬었으면 3일 복귀 문구가 첫 알림', () => {
  assert.equal(first([ev(3, 20, 10), ev(4, 20, 10), ev(5, 20, 10)]).kind, 'away3');
});
check('기록·입력이 없어도 오류 없이 한 건', () => {
  assert.equal(plan({ now: NOW }).length, 1);
});

if (failed) { console.log(`${failed}개 실패`); process.exit(1); }
console.log('모두 통과');
