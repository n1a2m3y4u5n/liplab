// 사용 기록 모으기(usage-log.js) 확인.  node web/usage-log.test.mjs
import assert from 'node:assert/strict';
import { createUsageLog, normalizeRoute, apiPathOf, tapName, scrubMessage, LEVEL_KEY } from './usage-log.js';

/* ───────── 순수 도우미 ───────── */
assert.equal(normalizeRoute('#/practice/listen?pair=L3-4'), '/practice/listen');
assert.equal(normalizeRoute('#/help/inquiries/0a1b2c3d-1111-2222-3333-444455556666'), '/help/inquiries/:id');
assert.equal(normalizeRoute('#/cards/view?d=' + 'x'.repeat(300)), '/cards/view');
assert.equal(normalizeRoute(''), '/');
assert.equal(apiPathOf('/learners/0a1b2c3d-1111-2222-3333-444455556666/attempts?since=1'), '/learners/:id/attempts');
assert.equal(apiPathOf('/support/tickets/123456'), '/support/tickets/:id');
assert.equal(scrubMessage(`Cannot read 'x' of "홍길동 01012345678" a@b.co 123456789`), 'Cannot read # of # # #');

// 눌린 것의 이름: id · data-track · 경로 · 클래스. 글자(textContent·aria-label)는 쓰지 않는다
const el = (attrs, text = '') => {
  const node = { textContent: text, getAttribute: (k) => attrs[k] ?? null, id: attrs.id || '' };
  node.closest = () => node;
  return node;
};
assert.equal(tapName(el({ id: 'h1-bell', 'aria-label': '배가 아파요' }, '배가 아파요')), '#h1-bell');
assert.equal(tapName(el({ 'data-track': 'start-practice' })), 'start-practice');
assert.equal(tapName(el({ href: '#/practice/listen?pair=L3-4' })), 'go:/practice/listen');
assert.equal(tapName(el({ class: 'n-answer n-answer--big is-on' }, '소')), 'n-answer');
assert.equal(tapName(el({ 'aria-label': '내가 쓴 문장 010-1234-5678' }, '내가 쓴 문장')), null); // 이름표가 없으면 기록하지 않는다
assert.equal(tapName({ closest: () => null }), null);

/* ───────── 본체 ───────── */
let seq = 0;
function make(over = {}) {
  const mem = new Map();
  const sent = [];
  let t = 1_700_000_000_000;
  let online = true;
  let reply = { ok: true, status: 200 };
  const deps = {
    storage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) },
    now: () => t,
    rand: (n) => (++seq).toString(36).padStart(n, 'a'),
    online: () => online,
    env: () => ({ app: 'web', os: 'Windows 11', br: 'Chrome 131', av: '20261214-abc1234' }),
    send: async (body, opts) => { sent.push({ body: JSON.parse(JSON.stringify(body)), opts }); return typeof reply === 'function' ? reply(body) : reply; },
    ...over,
  };
  const log = createUsageLog(deps);
  return { log, mem, sent, tick: (ms) => { t += ms; }, setOnline: (v) => { online = v; }, setReply: (r) => { reply = r; }, mkLog: () => createUsageLog(deps) };
}
const names = (log) => log.peek().map((e) => e.n);

// 1) 고르기 전에는 아무것도 모으지 않는다(기기 id 도 만들지 않는다)
{
  const { log, mem, sent } = make();
  assert.equal(log.level(), 'pending');
  assert.equal(log.track('tap', { id: 'x' }), false);
  log.screen('#/today'); log.question({ kind: 'listen', item: '소', ok: true });
  assert.equal(log.pending(), 0);
  assert.equal(await log.flush(), 'off');
  assert.equal(sent.length, 0);
  assert.equal(mem.has('liplab.usage.did'), false);
}

// 2) 모두 보내기: 화면 머문 시간, 연습 시작·마침·중단 지점, 문항
{
  const { log, sent, tick } = make();
  log.setLevel('full');
  assert.deepEqual(names(log).slice(0, 2), ['session_start', 'consent']);
  log.screen('#/today'); tick(4000);
  log.screen('#/practice/listen?pair=L3-4'); tick(1000);
  log.note('play'); log.note('play'); log.note('cam');
  log.question({ kind: 'listen', item: '소', ok: false, ms: 2300, hinted: false, speed: 0.75, pid: 'L3-4', options: 2, pair: ['ㅅ', 'ㅈ'], slow: true });
  tick(3000);
  log.question({ kind: 'listen', item: '조', ok: true, ms: 1800, speed: 1, options: 2 });
  log.screen('#/practice/complete'); // 연습을 마쳤다: practice_end
  const ev = log.peek();
  const byName = (n) => ev.filter((e) => e.n === n);
  const today = byName('screen')[0];
  assert.deepEqual([today.sc, today.p.ms], ['/today', 4000]);
  const start = byName('practice_start')[0];
  assert.deepEqual(start.p, { kind: 'listen', pid: 'L3-4' });
  const q = byName('q');
  assert.equal(q.length, 2);
  assert.deepEqual(q[0].p, { kind: 'listen', item: '소', ok: false, ms: 2300, plays: 2, slow: true, speed: 75, pid: 'L3-4', opts: 2, cams: 1, idx: 0, pair: 'ㅅ·ㅈ' });
  assert.equal(q[1].p.plays, undefined); // 숫자는 문항마다 0 에서 다시 센다
  const end = byName('practice_end')[0];
  assert.deepEqual([end.p.kind, end.p.n, end.p.ok], ['listen', 2, 1]);
  assert.equal(byName('practice_quit').length, 0);
  // 보내기: 한 번에, 기기 id·세션 id 와 함께, 성공하면 비운다
  assert.equal(await log.flush(), 'sent');
  assert.equal(sent.length, 1);
  assert.match(sent[0].body.deviceId, /^d-/); assert.equal(sent[0].body.level, 'full');
  assert.ok(sent[0].body.events.every((e) => /^s-/.test(e.s)));
  assert.equal(log.pending(), 0);
}

// 3) 연습을 그만둔 지점: 완료 화면이 아닌 곳으로 나가면 practice_quit(몇 문항 푼 뒤)
{
  const { log, tick } = make();
  log.setLevel('full'); log.screen('#/practice/lipread'); tick(8000);
  log.question({ kind: 'lips', item: '바', ok: true, ms: 3000 });
  log.question({ kind: 'lips', item: '파', ok: false, ms: 4000 });
  log.screen('#/today');
  const quit = log.peek().find((e) => e.n === 'practice_quit');
  assert.deepEqual([quit.p.kind, quit.p.at, quit.p.ok, quit.p.why], ['lips', 2, 1, 'exit']);
  // 아무것도 안 풀고 바로 나가면(5초 안) 중단으로 치지 않는다
  log.screen('#/practice/listen'); log.screen('#/today');
  assert.equal(log.peek().filter((e) => e.n === 'practice_quit').length, 1);
}

// 4) 문장 풀이(말하기·상황 대화)에는 문항 id 를 보내지 않는다. 느린 듣기·힌트는 표시
{
  const { log } = make();
  log.setLevel('full');
  log.question({ kind: 'speak', item: '배가 아파서 왔어요', ok: true, ms: 5000, band: 'high' });
  log.question({ kind: 'talk', item: '내가 만든 상황', ok: true });
  log.question({ kind: 'lips', item: '바', ok: true, hinted: true });
  const q = log.peek().filter((e) => e.n === 'q').map((e) => e.p);
  assert.equal(q[0].item, undefined); assert.equal(q[1].item, undefined); assert.equal(q[2].item, '바'); assert.equal(q[2].hint, true);
  assert.equal(JSON.stringify(log.peek()).includes('배가 아파서'), false);
  assert.equal(JSON.stringify(log.peek()).includes('내가 만든'), false);
}

// 5) '오류만': 오류 이벤트만 쌓고, 전에 쌓인 다른 것은 지운다. '보내지 않기': 전부 지운다
{
  const { log, mem } = make();
  log.setLevel('full'); log.screen('#/today'); log.tap(el({ id: 'x1' }));
  assert.ok(log.pending() > 2);
  log.setLevel('errors');
  assert.equal(log.pending(), 0);
  log.tap(el({ id: 'x2' })); log.screen('#/practice/listen'); log.question({ kind: 'listen', item: '소', ok: true });
  assert.equal(log.pending(), 0);
  log.jsError({ message: `Boom 'secret' a@b.co`, filename: 'https://x/app.js?v=1', lineno: 3, colno: 4 });
  log.apiError({ path: '/learners/0a1b2c3d-1111-2222-3333-444455556666/attempts', method: 'post', status: 500, code: 'BOOM', ms: 120 });
  assert.deepEqual(names(log), ['err_js', 'err_api']);
  const e = log.peek();
  assert.equal(e[0].p.msg, 'Boom # #'); assert.equal(e[0].p.src, 'app.js');
  assert.equal(e[1].p.path, '/learners/:id/attempts'); assert.equal(e[1].p.m, 'POST');
  log.jsError({ message: `Boom 'secret' a@b.co`, filename: 'https://x/app.js', lineno: 3 }); // 같은 오류는 한 번만
  assert.equal(log.pending(), 2);
  log.setLevel('off');
  assert.equal(log.pending(), 0); assert.equal(mem.get('liplab.usage.q') ?? null, null);
  log.jsError({ message: 'x' }); assert.equal(log.pending(), 0);
  assert.equal(await log.flush(), 'off');
}

// 6) 기록 보내기 자신의 실패와 흔한 401 은 오류로 안 센다
{
  const { log } = make();
  log.setLevel('errors');
  log.apiError({ path: '/usage/events', method: 'POST', status: 500 });
  log.apiError({ path: '/auth/session', method: 'GET', status: 401 });
  assert.equal(log.pending(), 0);
}

// 7) 못 보내면 기기에 두고(다음 보내기에 다시), 되돌아오면 한꺼번에. 서버가 모르면(404) 버리고 쉼
{
  const { log, mem, sent, tick, setReply, setOnline, mkLog } = make();
  log.setLevel('full'); log.tap(el({ id: 'a1' }));
  setReply({ ok: false, status: 0, down: true });
  const before = log.pending();
  assert.equal(await log.flush(), 'wait');
  assert.equal(log.pending(), before); // 그대로
  assert.equal(await log.flush(), 'wait'); assert.equal(sent.length, 1); // 쉬는 동안은 다시 부르지 않는다
  tick(70_000); setReply({ ok: true, status: 200 });
  assert.equal(await log.flush(), 'sent'); assert.equal(log.pending(), 0);
  // 오프라인이면 보내지 않고 기다린다. 앱을 껐다 켜도 남아 있다
  setOnline(false);
  log.tap(el({ id: 'a2' }));
  assert.equal(await log.tick(), 'wait'); // 30초 점검은 기기 저장소에도 적어 둔다
  const again = mkLog();
  assert.ok(again.pending() >= 1);
  // 422(묶음 형식 오류)는 버린다 — 같은 묶음을 영원히 다시 보내지 않게
  setOnline(true); tick(700_000); setReply({ ok: false, status: 422 });
  await again.flush(); assert.equal(again.pending(), 0);
  // 404: 옛 서버. 버리고 30분 쉼
  again.tap(el({ id: 'a3' })); setReply({ ok: false, status: 404 }); tick(700_000);
  assert.equal(await again.flush(), 'wait'); assert.equal(again.pending(), 0);
  again.tap(el({ id: 'a4' })); setReply({ ok: true, status: 200 });
  assert.equal(await again.flush(), 'wait'); // 30분 안에는 다시 안 부른다
}

// 8) 크기 한도: 500건·150KB. 큰 묶음은 100건·48KB 로 나눠 보낸다
{
  const { log, sent, mem } = make();
  log.setLevel('full');
  for (let i = 0; i < 700; i += 1) log.track('setting', { key: 'k', val: String(i) });
  assert.ok(log.pending() <= 500);
  assert.equal(await log.flush(), 'sent');
  assert.ok(sent.length >= 5 && sent.every((s) => s.body.events.length <= 100));
  assert.ok(sent.every((s) => JSON.stringify(s.body).length < 64 * 1024));
  assert.ok((mem.get('liplab.usage.q') ?? '').length < 150 * 1024);
}

// 9) 앞/뒤: 뒤로 갈 때 화면 시간을 적어 두고(열린 횟수에는 안 들어감), 쓰임 끝을 기록. 30분 넘게 비우면 새 세션
{
  const { log, tick } = make();
  log.setLevel('full'); log.screen('#/records'); tick(5000);
  const sid1 = log.sessionId();
  log.toBackground();
  const bg = log.peek().filter((e) => e.n === 'screen' || e.n === 'session_end' || e.n === 'app_state');
  assert.deepEqual(bg.map((e) => e.n), ['screen', 'session_end', 'app_state']);
  assert.deepEqual([bg[0].p.ms, bg[0].p.via], [5000, 'auto']);
  assert.equal(bg[1].p.dur, 5);
  tick(40 * 60_000); log.toForeground();
  assert.notEqual(log.sessionId(), sid1);
  assert.ok(names(log).includes('session_start'));
  tick(2000); log.screen('#/today');
  const leave = log.peek().filter((e) => e.n === 'screen').pop();
  assert.deepEqual([leave.sc, leave.p.ms], ['/records', 2000]); // 뒤에 있던 시간은 세지 않는다
}

// 10) 한 번에 너무 많이 누르는 건 기록하지 않는다(1분 120번)
{
  const { log } = make();
  log.setLevel('full');
  for (let i = 0; i < 300; i += 1) log.tap(el({ id: 'spam' }));
  assert.equal(log.peek().filter((e) => e.n === 'tap').length, 120);
}

// 11) 전시용처럼 끄는 곳에서는 고르더라도 모으지 않는다
{
  const { log } = make({ isOff: () => true });
  log.setLevel('full'); log.tap(el({ id: 'x' })); log.question({ kind: 'listen', item: '소', ok: true });
  assert.equal(log.pending(), 0); assert.equal(await log.flush(), 'off');
}
void LEVEL_KEY;
console.log('모두 통과');
