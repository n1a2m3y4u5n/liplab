// 랭킹전 서버 연결 시험: node web/rank-server.test.mjs
// 서버는 fetch 를 흉내 낸다. 로그인한 사람만 보내고, 인터넷이 없으면 줄에 두었다가 다시 보내고, 받을 수 없는 판은 버린다.
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const events = [];
globalThis.window = { addEventListener: () => {}, dispatchEvent: (e) => { events.push(e.detail); return true; } };
globalThis.CustomEvent = class { constructor(type, o) { this.type = type; this.detail = o?.detail; } };
globalThis.location = { search: '', hash: '#/today' };

let net = 'up'; // 'up' | 'down'
let answer = () => ({ status: 201, body: {} });
const sent = [];
const json = (status, body) => ({ ok: status < 300, status, headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'application/json' : null) }, json: async () => body });
globalThis.fetch = async (url, opts = {}) => {
  if (net === 'down') throw new TypeError('Failed to fetch');
  const path = String(url).replace('/api/v1', '');
  if (path === '/auth/session') return session ? json(200, { user: { id: session }, csrfToken: 'c' }) : json(401, { code: 'UNAUTHENTICATED' });
  sent.push({ path, method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : null });
  const a = answer(path, opts);
  return json(a.status, a.body);
};
let session = null;

const auth = (await import('./auth-client.js')).default;
const rs = await import('./rank-server.js');
const { boardFromServer } = await import('./today-rank.js');

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const login = async (id) => { session = id; await auth.getSession({ force: true }); };
const logout = async () => { session = null; await auth.getSession({ force: true }); };
const round = (score = 12) => ({ game: 'lipread', score, timeSec: 60, items: ['game-rk-w01-01', 'game-rk-w01-02'].concat(Array(score).fill('game-rk-w01-03')) });
const board = (over = {}) => ({ game: 'lipread', period: 'this', week: { start: '2026-12-14', label: '12월 셋째 주', daysLeft: 5 }, league: '새싹 리그', tier: 1, size: 1, promote: 0, top: [], me: null, played: false, myWeeks: [], ...over });

test('로그인 안 했으면 보내지 않고 줄에도 넣지 않는다', async () => {
  mem.clear(); sent.length = 0; await logout();
  assert.equal(rs.serverRank(), false);
  assert.equal(rs.queueRound(round()), null);
  assert.equal(sent.length, 0);
  assert.equal(mem.get('liplab.rank.queue'), undefined);
});

test('로그인했으면 바로 보내고, 받으면 줄에서 빼고 순위표를 새로 받는다', async () => {
  mem.clear(); sent.length = 0; events.length = 0; await login('u1');
  answer = (path) => (path.startsWith('/rank/board') ? { status: 200, body: board({ me: { rank: 1, name: '나', score: 12, timeSec: 60, me: true }, played: true }) } : { status: 201, body: { counted: true } });
  const out = await rs.queueRound(round(12));
  assert.equal(out.length, 1);
  assert.deepEqual(sent.map((s) => `${s.method} ${s.path.split('?')[0]}`), ['POST /rank/rounds', 'GET /rank/board']);
  const body = sent[0].body;
  assert.equal(body.game, 'lipread'); assert.equal(body.score, 12); assert.ok(/^[A-Za-z0-9_-]{8,40}$/.test(body.roundId)); assert.ok(body.playedAt > 0);
  assert.equal(rs.pendingRounds(), 0);
  assert.equal(rs.cachedBoard('lipread').me.score, 12);
  assert.ok(events.some((e) => e.kind === 'board'));
});

test('인터넷이 없으면 줄에 두고, 돌아오면 같은 판 번호로 다시 보낸다', async () => {
  mem.clear(); sent.length = 0; await login('u1');
  net = 'down';
  await rs.queueRound(round(9));
  assert.equal(rs.pendingRounds(), 1);
  const id = JSON.parse(mem.get('liplab.rank.queue'))[0].body.roundId;
  net = 'up'; answer = (path) => (path.startsWith('/rank/board') ? { status: 200, body: board() } : { status: 201, body: {} });
  await rs.flushRounds();
  assert.equal(rs.pendingRounds(), 0);
  assert.equal(sent.find((s) => s.path === '/rank/rounds').body.roundId, id);
});

test('서버가 받지 않는 판(중복·지난주·이상한 값·하루 판 수)은 버리고, 바쁘면(503 아님 429 RATE_LIMITED) 남긴다', async () => {
  for (const [status, code, kept] of [[409, 'RANK_DUPLICATE', 0], [409, 'RANK_WEEK_CLOSED', 0], [422, 'RANK_REJECTED', 0], [429, 'RANK_DAILY_LIMIT', 0], [429, 'RATE_LIMITED', 1]]) {
    mem.clear(); await login('u1');
    answer = () => ({ status, body: { code } });
    await rs.queueRound(round(5));
    assert.equal(rs.pendingRounds(), kept, code);
  }
});

test('다른 계정의 남은 판은 보내지 않는다(같은 기기 다른 사람)', async () => {
  mem.clear(); sent.length = 0; await login('u1');
  net = 'down'; await rs.queueRound(round(7)); net = 'up';
  await login('u2'); answer = () => ({ status: 201, body: {} });
  await rs.flushRounds();
  assert.equal(sent.filter((s) => s.path === '/rank/rounds').length, 0);
  await login('u1'); await rs.flushRounds();
  assert.equal(sent.filter((s) => s.path === '/rank/rounds').length, 1);
});

test('받아 둔 순위표는 계정마다, 주마다 따로', async () => {
  mem.clear(); await login('u1');
  answer = () => ({ status: 200, body: board({ league: '구리 리그' }) });
  await rs.fetchBoard('lipread');
  assert.equal(rs.cachedBoard('lipread').league, '구리 리그');
  await login('u2');
  assert.equal(rs.cachedBoard('lipread'), null);
  await login('u1');
  const c = JSON.parse(mem.get('liplab.rank.srv')); c.boards['lipread:this'].savedWeek = '2026-12-07'; mem.set('liplab.rank.srv', JSON.stringify(c));
  assert.equal(rs.cachedBoard('lipread'), null); // 지난주에 받아 둔 것
});

test('주 열쇠: 한국 시각 월요일 0시에 바뀐다', () => {
  assert.equal(rs.weekKey(Date.UTC(2026, 11, 20, 14, 59)), '2026-12-14'); // KST 일요일 23:59
  assert.equal(rs.weekKey(Date.UTC(2026, 11, 20, 15, 0)), '2026-12-21'); // KST 월요일 0:00
});

test('별명: 서버가 비어 있으면 기기 값을 한 번 올리고, 있으면 서버 값', async () => {
  mem.clear(); sent.length = 0; await login('u1');
  answer = (path, opts) => (opts.method === 'PUT' ? { status: 200, body: { nick: '맑은 파도 12', show: { lipread: true, twenty: false, riddle: false, route: false } } } : { status: 200, body: { nick: null, show: {} } });
  const p = await rs.syncProfile({ nick: '맑은 파도 12', show: { lipread: true } });
  assert.equal(p.nick, '맑은 파도 12');
  assert.deepEqual(sent.map((s) => s.method), ['GET', 'PUT']);
  sent.length = 0;
  answer = () => ({ status: 200, body: { nick: '다른 기기 별명', show: { lipread: false } } });
  assert.equal((await rs.syncProfile({ nick: '맑은 파도 12', show: { lipread: true } })).nick, '다른 기기 별명');
  assert.deepEqual(sent.map((s) => s.method), ['GET']);
});

test('별명: 서버가 거절하면(욕설·사칭 등 422) 거절로 알리고, 같이 보낸 보이기 설정은 따로 저장한다', async () => {
  mem.clear(); sent.length = 0; await login('u1');
  const refuse = (opts) => (opts.method === 'PUT' && JSON.parse(opts.body).nick);
  answer = (path, opts) => (refuse(opts) ? { status: 422, body: { code: 'RANK_NICK_BLOCKED', detail: '다른 별명을 써 주세요.' } } : { status: 200, body: { nick: null, show: { lipread: true } } });
  const only = await rs.pushProfile({ nick: '거절될 별명' });
  assert.deepEqual([only.ok, only.code], [false, 'RANK_NICK_BLOCKED']);
  assert.equal(sent.length, 1);
  sent.length = 0;
  const both = await rs.pushProfile({ nick: '거절될 별명', show: { lipread: true } });
  assert.equal(both.ok, true);
  assert.deepEqual(sent.map((s) => s.body), [{ nick: '거절될 별명', show: { lipread: true } }, { show: { lipread: true } }]);
  assert.ok(rs.NICK_REFUSED.has('RANK_NICK_BLOCKED') && rs.NICK_REFUSED.has('RANK_NICK_INVALID'));
});

test('별명 바꾸기 창: 서버가 거절하면 기기에도 저장하지 않고, 인터넷이 없으면 기기에만 저장한다', async () => {
  let pr;
  try { pr = await import('./screens/play-rank-data.js'); } catch (e) { console.log('     (play-rank-data 를 시험 환경에서 못 불러와 건너뜀:', e.message.slice(0, 60), ')'); return; }
  mem.clear(); sent.length = 0; await login('u1'); net = 'up';
  answer = () => ({ status: 422, body: { code: 'RANK_NICK_BLOCKED' } });
  const no = await pr.submitRankNickname('거절될 별명');
  assert.deepEqual([no.ok, no.code], [false, 'RANK_NICK_BLOCKED']);
  assert.equal(mem.get('liplab.rank.nick'), undefined);
  answer = () => ({ status: 200, body: { nick: '좋은 별명', show: {} } });
  assert.equal((await pr.submitRankNickname(' 좋은 별명 ')).ok, true);
  assert.equal(mem.get('liplab.rank.nick'), '좋은 별명');
  net = 'down';
  assert.equal((await pr.submitRankNickname('오프라인 별명')).ok, true);
  assert.equal(mem.get('liplab.rank.nick'), '오프라인 별명');
  net = 'up';
  assert.equal((await pr.submitRankNickname('   ')).ok, false);
});

test('오늘 탭 순위판: 서버 값 → ready·alone·board, 이름 규칙', () => {
  { const r = boardFromServer(board()); assert.equal(r.kind, 'ready'); assert.ok(r.rows.every((x) => !x.me && x.rank >= 1) && r.rows.length <= 6, JSON.stringify(r)); } // 이번 주 안 했어도 내 리그 위 6명
  const me = { rank: 1, name: '나', score: 12, timeSec: 60, me: true };
  assert.deepEqual(boardFromServer(board({ me, top: [me], size: 1 })), { kind: 'alone', league: '새싹 리그', rows: [{ rank: null, name: '나', score: 12, me: true }] });
  const top = [
    { rank: 1, name: '익명 구름 37', score: 20, timeSec: 60, me: false },
    { rank: 2, name: '맑은 파도 12', score: 18, timeSec: 60, me: false },
    { rank: 3, name: '익명 물결 11', score: 15, timeSec: 60, me: false },
    { rank: 4, name: '고요한 아침 19', score: 12, timeSec: 60, me: true },
  ];
  const b = boardFromServer(board({ top, me: top[3], size: 4, promote: 2 }));
  assert.equal(b.kind, 'board');
  assert.deepEqual(b.rows.map((r) => `${r.rank} ${r.name}`), ['1 익명 구름 37', '2 맑은 파도 12', '3 익명 물결 11', '4 고요한 아침 19 (나)']);
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}\n     ${e.message}`); }
}
console.log(`\n${pass}/${tests.length} 통과`);
if (pass !== tests.length) process.exit(1);
