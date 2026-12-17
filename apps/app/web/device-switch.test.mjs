// 기기 바꿔 로그인 뒤 같은 진행(FIXA 12-17, QAPROD 심각 1).  node web/device-switch.test.mjs
// 기기 A(따로 띄운 node)에서 듣기 판(짝 판 + 섞어서 판)을 이틀 하고('소리만 다시' 포함), 서버가 돌려줄 모양(AttemptIn 필드만)으로 문항 기록을 넘긴다.
// 기기 B(빈 저장소)는 syncAttempts 로 받기만 한다. 두 기기의 오늘 탭 추천·내 길 지도(칸 상태·통과까지 숫자)·복습·소리 지도가 같아야 한다.
// 예전 서버 기록(pid·mix 표시 없음)으로도 같은 단계 칸이 나오는지 함께 본다.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const role = process.argv[2] || '';
const DAY = 86_400_000;
// 한국 시간 2026-12-16 10:00 을 '오늘'로 고정(시험이 날짜에 따라 흔들리지 않게)
const NOW = new Date(2026, 11, 16, 10, 0, 0).getTime();
const SERVER_FIELDS = ['v', 'id', 't', 'kind', 'where', 'step', 'session', 'itemId', 'shown', 'answer', 'picked', 'ok', 'options', 'heard', 'turns', 'ms', 'hinted', 'pair', 'speed', 'plays', 'slow', 'cams', 'edits', 'pid', 'mix', 'firstTry', 'hintUsed', 'retest', 'sent', 'sk'];
const OLD_FIELDS = SERVER_FIELDS.filter((k) => !['pid', 'mix', 'firstTry', 'hintUsed', 'retest', 'sent', 'sk'].includes(k));

async function boot(now) {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i], get length() { return store.size; } };
  globalThis.window = globalThis; globalThis.document = { addEventListener() {}, querySelector: () => null, getElementById: () => null, createElement: () => ({ dataset: {} }), head: { appendChild() {} } };
  globalThis.addEventListener = () => {}; globalThis.dispatchEvent = () => true;
  let clock = now; Date.now = () => clock;
  const ls = await import('./learn-store.js');
  const cur = await import('./curriculum.js');
  const tp = await import('./today-plan.js');
  const data = await import('./data.js');
  return { ls, cur, tp, data, store, setClock: (t) => { clock = t; } };
}

/** 지금 저장소로 본 화면 값(두 기기에서 같아야 하는 것) */
function view({ cur, tp, data, ls }) {
  cur.migrateLegacy({ now: NOW, profile: {} }); // 지도 화면이 처음 열릴 때처럼(옛 단계 옮기기)
  const map = cur.mapOf({ now: NOW, profile: {} });
  cur.notePasses(map, NOW);
  const map2 = cur.mapOf({ now: NOW, profile: {} });
  const card = tp.planCard({ now: NOW, profile: {}, rot: 0 });
  ls.applyLearning();
  return {
    cells: map2.cells.map((x) => `${x.id}:${x.state}:${x.stat ? `${x.stat.n ?? x.stat.tries}/${x.stat.ok ?? ''}/${x.stat.days ?? ''}` : '-'}`),
    cur: map2.cur,
    plan: card.items.map((x) => `${x.name}|${x.href}|${x.right}|${x.done}`),
    why: card.why,
    review: ls.reviewItems(6).map((x) => x.options.join('/')),
    phon: data.PHONEMES.map((p) => `${p.label}:${p.state}`).join(' '),
  };
}

if (role === 'A') {
  const env = await boot(NOW - DAY);
  const { ls } = env;
  const OPTS = { 'L3-4': ['사', '자'], 'L3-0': ['마', '사', '다'] };
  const L = (item, chosen, pid, mix = false) => ls.logAttempt({ kind: 'listen', item, chosen, ok: item === chosen, options: OPTS[pid], extra: { speed: 1, pid, n: OPTS[pid].length, ...(mix ? { mix: 1 } : {}) }, trace: true });
  // 어제: ① 짝 하나(L3-4) 7문제, 하나는 틀린 뒤 ③ 다시 맞힘
  ls.beginSession('listen');
  for (let i = 0; i < 7; i += 1) {
    env.setClock(NOW - DAY + i * 20_000);
    const ref = L('사', i === 2 ? '자' : '사', 'L3-4');
    if (i === 2) { ls.logHintUsed(ref); env.setClock(NOW - DAY + i * 20_000 + 9000); ls.logRetest(ref, { kind: 'listen', item: '사', chosen: '사', ok: true, options: ['사', '자'], extra: { pid: 'L3-4' } }); }
  }
  ls.finishSession('listen');
  // 오늘: ① 6문제 더(둘째 날) + 다른 짝(L3-0 마·사·다) 틀림 두 번
  ls.beginSession('listen');
  for (let i = 0; i < 10; i += 1) { env.setClock(NOW - 3 * 3600e3 + i * 20_000); L('사', '사', 'L3-4'); }
  ls.finishSession('listen');
  ls.beginSession('listen'); // 다른 짝은 다른 판(앱에서 한 판 = 한 짝)
  env.setClock(NOW - 3600e3); L('사', '다', 'L3-0');
  ls.finishSession('listen');
  // 섞기 판(③) 3문제: 짝 둘이 한 판에
  ls.beginSession('listen');
  env.setClock(NOW - 1800e3); L('사', '사', 'L3-4', true); env.setClock(NOW - 1800e3 + 20_000); L('마', '마', 'L3-0', true); env.setClock(NOW - 1800e3 + 40_000); L('사', '마', 'L3-0', true);
  ls.finishSession('listen');
  const raw = JSON.parse(env.store.get('liplab.r5.learn.v1'));
  process.stdout.write(JSON.stringify({ attempts: raw.attempts, view: view(env), store: Object.fromEntries(env.store) }));
} else if (role === 'B') {
  const { attempts, old } = JSON.parse(process.env.FIXA_IN);
  const env = await boot(NOW);
  const keep = old ? OLD_FIELDS : SERVER_FIELDS;
  const served = attempts.map((a) => Object.fromEntries(Object.entries(a).filter(([k]) => keep.includes(k))));
  const api = async (path, opts = {}) => (opts.method === 'POST' ? { ok: true, data: {} } : { ok: true, data: { items: served, nextCursor: 'c1', hasMore: false } });
  const r = await env.ls.syncAttempts({ api, ensureLearner: async () => ({ id: 'L-B' }) });
  // 한 번 더 받아도 겹치지 않는다
  await env.ls.syncAttempts({ api: async (p, o = {}) => (o.method === 'POST' ? { ok: true } : { ok: true, data: { items: served, nextCursor: 'c2', hasMore: false } }), ensureLearner: async () => ({ id: 'L-B' }) });
  const raw = JSON.parse(env.store.get('liplab.r5.learn.v1'));
  process.stdout.write(JSON.stringify({ r, events: raw.events.length, view: view(env), passes: JSON.parse(env.store.get('liplab.curr.v1') || '{}').cells || {} }));
} else {
  const self = fileURLToPath(import.meta.url);
  const run = (arg, env = {}) => {
    const p = spawnSync(process.execPath, [self, arg], { env: { ...process.env, TZ: 'Asia/Seoul', ...env }, encoding: 'utf8' });
    if (p.status !== 0) throw new Error(p.stderr);
    return JSON.parse(p.stdout);
  };
  let fail = 0;
  const check = (name, fn) => { try { fn(); console.log(`ok   ${name}`); } catch (e) { fail += 1; console.log(`FAIL ${name} ${e.message}`); } };
  const A = run('A');
  const B = run('B', { FIXA_IN: JSON.stringify({ attempts: A.attempts }) });
  const OLD = run('B', { FIXA_IN: JSON.stringify({ attempts: A.attempts, old: true }) });
  check('기기 A 기록이 실제로 진행을 만든다(시험 자체 확인)', () => {
    assert.ok(A.view.cells.some((c) => c.startsWith('s3.listen:passed')), A.view.cells.join(' '));
    assert.ok(A.view.plan.length === 3);
  });
  check('새 기기 B: 받은 기록이 events 로 들어가고 겹치지 않음(첫 시도 21 + ③ 다시 1)', () => {
    assert.equal(B.r, 'ok'); assert.equal(B.events, 22);
  });
  check('새 기기 B: 내 길 지도 칸 상태·통과까지 숫자가 A 와 같음', () => { assert.deepEqual(B.view.cells, A.view.cells); assert.equal(B.view.cur, A.view.cur); });
  check('새 기기 B: 오늘 탭 추천 3줄(이름·주소·단추 글·끝냄)과 이유가 A 와 같음', () => { assert.deepEqual(B.view.plan, A.view.plan); assert.equal(B.view.why, A.view.why); });
  check('새 기기 B: 복습·소리 지도가 A 와 같음', () => { assert.deepEqual(B.view.review, A.view.review); assert.equal(B.view.phon, A.view.phon); });
  check('새 기기 B: 통과 칸이 저장됨(기기를 바꿔도 사라지지 않음)', () => { assert.ok(B.passes['s3.listen'], JSON.stringify(B.passes)); });
  check('예전 서버 기록(pid 없음)도 낱말·보기로 같은 칸이 나옴', () => { assert.deepEqual(OLD.view.cells, A.view.cells); assert.deepEqual(OLD.view.plan.map((x) => x.split('|')[0]), A.view.plan.map((x) => x.split('|')[0])); });
  console.log(fail ? `\n${fail}개 실패` : '\n모두 통과');
  process.exit(fail ? 1 : 0);
}
