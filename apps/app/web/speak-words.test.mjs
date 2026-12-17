// 낱말 말해 보기 판(speak-words.js) 확인.  node web/speak-words.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BOARDS, boardOf, allWords, pickBoard, boardItems, wordNote, WORD_STAGE } from './speak-words.js';
import { keyOf } from './tts-play.js';
import STAGES from './data/listen-stages.json' with { type: 'json' };

let failed = 0;
const check = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const parts = (w) => [...w].map((c) => { const n = c.charCodeAt(0) - 0xac00; return { cho: CHO[Math.floor(n / 588)], jong: JONG[n % 28] }; });

check('3단계 판: 듣기 3단계 자음 짝 12개마다 한 판, 번호 3-1~3-12', () => {
  const l3 = STAGES.pairs.filter((p) => p.ready && p.unit === 'L3').map((p) => p.id);
  assert.deepEqual(BOARDS[3].map((b) => b.id), l3);
  assert.equal(BOARDS[3][0].no, '3-1'); assert.equal(BOARDS[3][11].no, '3-12');
  assert.equal(boardOf('L3-4').name, 'ㅅ·ㅈ 말해 보기');
});
check('한 판 낱말 6개 안팎(5~7), 판 안에 같은 낱말 없음', () => {
  for (const b of [...BOARDS[3], ...BOARDS[4]]) {
    assert.ok(b.words.length >= 5 && b.words.length <= 7, b.id);
    assert.equal(new Set(b.words).size, b.words.length, b.id);
    for (const w of b.words) assert.match(w, /^[가-힣]{1,4}$/, `${b.id} ${w}`);
  }
});
check('자음 판: 짝의 소리가 모두 낱말에 나온다(받침 판은 받침으로, 소리마다 1개 이상)', () => {
  for (const b of BOARDS[3]) {
    const p = b.words.flatMap(parts);
    for (const c of b.set) {
      const n = b.id === 'L3-11' ? p.filter((x) => x.jong === c).length : p.filter((x) => x.cho === c).length;
      assert.ok(n >= 1, `${b.id} ${c}`);
    }
  }
});
check('본보기 소리: 모든 낱말이 이미 만든 기계 생성 음성(tts-play.js KNOWN_KEYS)에 있다', () => {
  const src = readFileSync(fileURLToPath(new URL('./tts-play.js', import.meta.url)), 'utf8');
  const known = JSON.parse(/const KNOWN_KEYS = (\{.*?\});/s.exec(src)[1]);
  const missing = allWords().filter((w) => !(keyOf(w) in known));
  assert.deepEqual(missing, []);
});
check('한 글자 낱말은 전체에서 1개 이하(채점기가 짧은 소리를 보류함)', () => {
  const one = allWords().filter((w) => w.length === 1);
  assert.ok(one.length <= 1, one.join(','));
});
check('판 고르기: 주소의 짝 > 듣기에서 틀린 짝 > 가장 오래 안 한 판', () => {
  assert.equal(pickBoard(3, { want: 'L3-6' }).id, 'L3-6');
  assert.equal(pickBoard(3, { want: 'nope', worst: 'L3-5' }).id, 'L3-5');
  assert.equal(pickBoard(3).id, 'L3-0');
  const rounds = BOARDS[3].map((b, i) => ({ k: 'speak', s: WORD_STAGE[3], x: b.id, t: 100 + i }));
  rounds[4].t = 1; // L3-4 를 가장 오래전에
  assert.equal(pickBoard(3, { rounds }).id, 'L3-4');
  assert.equal(pickBoard(4, { want: 'w4-3' }).id, 'w4-3');
  assert.equal(pickBoard(4, { rounds: [{ k: 'speak', s: 7, x: 'w4-1', t: 5 }] }).id, 'w4-2');
  assert.equal(pickBoard(5), null);
});
check('말하기 화면 문항: 문장 문항과 같은 모양(낱말 하나 = 강조 칸)', () => {
  const its = boardItems(boardOf('w4-2'));
  assert.equal(its.length, 6);
  for (const it of its) {
    assert.deepEqual(Object.keys(it).filter((k) => ['parts', 'focusIdx', 'targetPath', 'bandPath', 'userPath', 'endY'].includes(k)).length, 6);
    assert.equal(it.parts.length, 1); assert.equal(it.focusIdx, 0);
    assert.match(it.bandPath, /Z$/); assert.match(it.targetPath, /^M 76 /);
  }
  assert.deepEqual(boardItems(null), []);
});
check('보류 문구: 낱말 판에서는 "문장" 대신 "낱말"로, 다른 결과는 그대로', () => {
  for (const r of ['too_short', 'too_long', 'alignment', 'mismatch', 'unsupported_text']) {
    const t = wordNote({ kind: 'abstain', reason: r, text: '문장…' }).text;
    assert.doesNotMatch(t, /문장/); assert.match(t, /낱말|천천히/);
  }
  const busy = { kind: 'abstain', reason: 'busy', text: 'x' }; assert.equal(wordNote(busy), busy);
  const band = { kind: 'band', band: 'mid' }; assert.equal(wordNote(band), band);
});

if (failed) { console.log(`${failed}개 실패`); process.exitCode = 1; } else console.log('speak-words: 모두 통과');
