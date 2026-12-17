// 기록 · 소리 지도(SOUNDMAP 12-18): 칸 상태 판정·최근 10번·헷갈린 소리·말하기 짚힘·들려줄 글자.  node web/soundmap.test.mjs
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.window = globalThis; globalThis.document = { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ dataset: {}, style: {} }), head: { appendChild() {} }, documentElement: { dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} } } };
globalThis.addEventListener = () => {}; globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { soundRec, stateOf, sylOf, render } = await import('./screens/r1-sound-map.js');
const { PHONEMES } = await import('./data.js');

const ok = (name, fn) => { fn(); console.log(`ok   ${name}`); };
let t = 1;
const ev = (kind, j, good, extra = {}) => ({ t: (t += 1), kind, item: j, ok: good, jamo: [j], ...extra });

ok('들려줄 글자: 자음 + ㅏ, 모음은 ㅇ + 모음, ㅇ 은 받침', () => {
  assert.equal(sylOf('ㅅ'), '사'); assert.equal(sylOf('ㅍ'), '파'); assert.equal(sylOf('ㅜ'), '우'); assert.equal(sylOf('ㅡ'), '으'); assert.equal(sylOf('ㅇ'), '앙');
});

ok('듣기: 최근 10번만 세고, 2번 이상 헷갈린 짝을 고른다', () => {
  const es = [];
  for (let i = 0; i < 3; i += 1) es.push(ev('listen', 'ㅅ', false, { pair: ['ㅅ', 'ㅊ'] })); // 오래된 3번(최근 10번 밖)
  for (let i = 0; i < 10; i += 1) es.push(ev('listen', 'ㅅ', i < 6, i < 6 ? {} : { pair: ['ㅅ', 'ㅈ'] }));
  const r = soundRec('listen', 'ㅅ', es);
  assert.equal(r.n, 13); assert.equal(r.last.length, 10); assert.equal(r.last.filter(Boolean).length, 6);
  assert.equal(r.pair, 'ㅈ', '헷갈린 짝은 전체 기록에서 센다: ㅈ 4번 > ㅊ 3번');
});

ok('헷갈린 짝은 2번 이상일 때만', () => {
  const r = soundRec('listen', 'ㅂ', [ev('listen', 'ㅂ', false, { pair: ['ㅂ', 'ㅍ'] }), ev('listen', 'ㅂ', true)]);
  assert.equal(r.pair, '');
});

ok('입 모양 상태: 3번 이상·80% 이상 = 익숙해요, 기록 있으면 연습 중, 없으면 아직', () => {
  const fam = soundRec('lips', 'ㅁ', [1, 2, 3, 4, 5].map(() => ev('lips', 'ㅁ', true)));
  assert.equal(stateOf('lips', 'ㅁ', fam), 'familiar');
  const two = soundRec('lips', 'ㅁ', [ev('lips', 'ㅁ', true), ev('lips', 'ㅁ', true)]);
  assert.equal(stateOf('lips', 'ㅁ', two), 'practicing', '2번뿐이면 아직 익숙해요가 아니다');
  const low = soundRec('lips', 'ㅁ', [1, 2, 3, 4, 5].map((i) => ev('lips', 'ㅁ', i < 4)));
  assert.equal(stateOf('lips', 'ㅁ', low), 'practicing');
  assert.equal(stateOf('lips', 'ㅁ', soundRec('lips', 'ㅁ', [])), 'todo');
});

ok('듣기 상태는 앱 규칙(PHONEMES.state)을 그대로 쓴다', () => {
  const p = PHONEMES.find((x) => x.label === 'ㅈ'); const was = p.state;
  p.state = 'familiar'; assert.equal(stateOf('listen', 'ㅈ', soundRec('listen', 'ㅈ', [])), 'familiar');
  p.state = was;
});

ok('말하기: 최근 10문장에서 그 소리가 짚히면 짚혔어요, 아니면 말해 봤어요, 최근 점수', () => {
  const es = [ev('speak', 'ㅅ', true, { score: 70 }), ev('speak', 'ㅅ', true, { score: 80, tok: 'o:ㅅ' }), ev('speak', 'ㅅ', true, { score: 82 })];
  const r = soundRec('speak', 'ㅅ', es);
  assert.equal(r.miss, 1); assert.equal(r.score, 82); assert.equal(stateOf('speak', 'ㅅ', r), 'practicing');
  const clean = soundRec('speak', 'ㄴ', [ev('speak', 'ㄴ', true, { score: 90, tok: 'o:ㅅ' })]);
  assert.equal(clean.miss, 0); assert.equal(stateOf('speak', 'ㄴ', clean), 'familiar');
  // 받침으로 짚혀도(c:ㄴ) 그 소리 기록에 든다
  const bat = soundRec('speak', 'ㄴ', [{ t: 99, kind: 'speak', item: '안', ok: true, jamo: ['ㅇ', 'ㅏ'], tok: 'c:ㄴ', score: 60 }]);
  assert.equal(bat.n, 1); assert.equal(bat.miss, 1);
});

ok('화면: 기록 없음이면 소리 20칸 모두 아직, ㅅ 을 고르고 판에 기록 없음', () => {
  const html = render({ query: new URLSearchParams('state=empty') });
  assert.equal((html.match(/class="sm-cell is-todo/g) || []).length, 20);
  assert.match(html, /data-j="ㅅ" aria-pressed="true"/);
  assert.match(html, /아직 기록이 없어요/); assert.match(html, /href="#\/practice\/listen"[^>]*>.*이 소리 연습/s); assert.match(html, /아직 <span class="n-num">20<\/span>/);
});

ok('화면: 입 모양은 입 모양 여섯 묶음, 말하기 범례는 말해 봤어요·짚혔어요·아직', () => {
  const lips = render({ query: new URLSearchParams('state=empty&type=lips') });
  for (const g of ['다문 입', '둥근 입', '편 입', '벌린 입', '이가 보이는 입', '입 안에서 나는 소리']) assert.ok(lips.includes(`aria-label="${g}"`), g);
  const sp = render({ query: new URLSearchParams('state=empty&type=speak') });
  assert.match(sp, /말해 봤어요 <span/); assert.match(sp, /#\/practice\/speak/); assert.match(lips, /#\/practice\/lipread/); assert.match(sp, /짚혔어요 <span/);
});
console.log('\n모두 통과');
