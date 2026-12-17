// QADATA 가장자리 경우(FIXA 12-17).  TZ=Asia/Seoul node web/fixa-edges.test.mjs (스스로 한국 시간으로 다시 띄운다)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (process.env.TZ !== 'Asia/Seoul') {
  const p = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, TZ: 'Asia/Seoul' }, stdio: 'inherit' });
  process.exit(p.status ?? 1);
}
const C = await import('./curriculum.js');
const { planCard } = await import('./today-plan.js');
let fail = 0;
const check = (name, fn) => { try { fn(); console.log(`ok   ${name}`); } catch (e) { fail += 1; console.log(`FAIL ${name} ${e.message}`); } };
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
const ans = (t, ok = true, pid = 'L3-4', extra = {}) => ({ t, kind: 'listen', pid, item: '사', ok, n: 2, ...extra });
const cell = C.cellOf('s3.listen');
const MIX = { mix: 1 }; // CURR7: 듣기 칸 통과에는 섞어서 판 답이 하나 이상 있어야 해서, 날짜 셈 시험은 섞어서 판 답으로 한다

check('2일 셈: 한국 같은 날 오전 8시·10시 12답 100% 는 아직 1일(통과 아님)', () => {
  const events = [...Array(6)].map((_, i) => ans(at(16, 8, i))).concat([...Array(6)].map((_, i) => ans(at(16, 10, i))));
  const st = C.cellStat(cell, C.cellRecords(cell, { events, rounds: [] }), at(16, 12));
  assert.equal(st.days, 1); assert.equal(st.passed, false);
});
check('2일 셈: 23:30 과 다음 날 00:30 은 2일(통과)', () => {
  const events = [...Array(6)].map((_, i) => ans(at(15, 23, 30 + i), true, 'L3-4', MIX)).concat([...Array(6)].map((_, i) => ans(at(16, 0, 30 + i), true, 'L3-4', MIX)));
  const st = C.cellStat(cell, C.cellRecords(cell, { events, rounds: [] }), at(16, 12));
  assert.equal(st.days, 2); assert.equal(st.passed, true);
});
check('추천 1번 줄: 이름·이유·주소가 같은 짝(ㅅ→ㅈ 2번 L3-4 vs 다른 방향 3번 L3-7)', () => {
  const w = (t, pid, a, b) => ({ t, kind: 'listen', pid, item: a, chosen: b, ok: false, pair: [a, b], n: 2 });
  const events = [w(at(15, 9), 'L3-4', 'ㅅ', 'ㅈ'), w(at(15, 9, 1), 'L3-4', 'ㅅ', 'ㅈ'), w(at(15, 9, 2), 'L3-7', 'ㅂ', 'ㅃ'), w(at(15, 9, 3), 'L3-7', 'ㅃ', 'ㅍ'), w(at(15, 9, 4), 'L3-7', 'ㅍ', 'ㅂ')];
  const c = planCard({ events, rounds: [], passes: {}, profile: { startPoint: 2 }, now: at(16, 12), rot: 0 });
  const top = c.items[0];
  const pid = /pair=([\w-]+)/.exec(top.href)?.[1];
  const confused = top.name.replace(/^다음 단계 · /, '').split(' ')[0].split('·');
  const P = C.confusedOf(3, { events, now: at(16, 12), pid });
  assert.ok(P.some((x) => x.heard === confused[0] && x.as === confused[1]), `${top.name} / ${top.href}`);
});
check('지금 단계가 4인데 3단계에서 틀린 짝도 1번 줄에', () => {
  const events = [...Array(3)].map((_, i) => ({ t: at(16, 9, i), kind: 'listen', pid: 'L3-4', item: 'ㅅ', chosen: 'ㅈ', ok: false, pair: ['ㅅ', 'ㅈ'], n: 2 }));
  const c = planCard({ events, rounds: [], passes: {}, profile: {}, now: at(16, 12), rot: 0 });
  assert.equal(c.items[0].href, '#/practice/listen?unit=L3&pair=L3-4'); assert.equal(c.items[0].name, 'ㅅ·ㅈ 듣기');
});
check("'기록이 없어서'는 기록이 전혀 없을 때만", () => {
  const events = [ans(at(16, 9), true, 'L2-0')];
  const c = planCard({ events, rounds: [], passes: {}, profile: { startPoint: 2 }, now: at(16, 12), rot: 0 });
  assert.doesNotMatch(c.why, /기록이 없어서/);
});
check("passLine: '85% 이상이면'", () => {
  const events = [...Array(6)].map((_, i) => ans(at(15, 9, i), i > 1, 'L3-4', MIX)).concat([...Array(6)].map((_, i) => ans(at(16, 9, i), i > 1, 'L3-4', MIX)));
  const m = C.mapOf({ events, rounds: [], passes: {}, profile: { startPoint: 2 }, now: at(16, 12) });
  assert.match(C.passLine(m.cells.find((x) => x.id === 's3.listen')), /85% 이상이면/);
});
check('통과 칸 다시 세기: 30일 창에서 빠진 옛 통과도 기록이 있으면 되살림', () => {
  const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const old = at(16, 9) - 40 * 86400000;
  const events = [...Array(6)].map((_, i) => ans(old + i * 1000, true, 'L3-4', MIX)).concat([...Array(6)].map((_, i) => ans(old + 86400000 + i * 1000)));
  assert.deepEqual(C.replayPasses({ events, rounds: [], now: at(16, 12) }), ['s3.listen']);
  assert.deepEqual(C.replayPasses({ events, rounds: [], now: at(16, 12) }), []); // 두 번 돌려도 겹치지 않음
});
console.log(fail ? `\n${fail}개 실패` : '\n모두 통과');
process.exit(fail ? 1 : 0);
