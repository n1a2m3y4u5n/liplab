// 입 모양 문장 읽기 규칙(lip-sentences.js) 확인.  node web/lip-sentences.test.mjs
import assert from 'node:assert/strict';
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { SENTENCES, ROUND, lipCode, lipDistance, optionsFor, pickRound, wordCount, hintOf, readSeen, saveSeen } = await import('./lip-sentences.js');
const { buildMouthTrack } = await import('./screens/practice-3d.js').catch(() => ({}));
let failed = 0;
const check = (name, fn) => { try { store.clear(); fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };

check('문장은 2~4어절, 한글만으로 입 움직임이 생긴다(숫자·영문 없음), 겹치지 않음', () => {
  assert.ok(SENTENCES.length >= 30);
  assert.equal(new Set(SENTENCES.map((s) => s.text)).size, SENTENCES.length);
  for (const s of SENTENCES) {
    assert.ok(wordCount(s.text) >= 2 && wordCount(s.text) <= 4, s.text);
    assert.ok(!/[0-9A-Za-z]/.test(s.text), s.text);
    assert.ok(lipCode(s.text).filter((x) => x !== '|').length >= 4, s.text);
  }
});
if (buildMouthTrack) check('3D 얼굴 입 움직임: 문장마다 음절 수만큼 구간이 생긴다', () => {
  for (const s of SENTENCES) {
    const tr = buildMouthTrack(s.text);
    assert.equal(tr.syllables.length, s.text.replace(/[^가-힣]/g, '').length, s.text);
    assert.ok(tr.duration > 1, s.text);
  }
});
check('입 모양 묶음: 바/마/파는 같고, 바/사는 다르다', () => {
  assert.deepEqual(lipCode('바'), lipCode('마')); assert.deepEqual(lipCode('바'), lipCode('파'));
  assert.notDeepEqual(lipCode('바'), lipCode('사'));
  assert.deepEqual(lipCode('물 좀'), ['BO-', '|', 'DOB']);
  assert.equal(lipDistance('바다', '마다'), 0);
  assert.ok(lipDistance('예약하셨어요?', '예약하고 왔어요.') < lipDistance('예약하셨어요?', '도와주셔서 고맙습니다.'));
});
check('보기 4개: 정답 포함·서로 다름·정답 자리는 seed 로 돈다', () => {
  for (const s of SENTENCES) {
    const o = optionsFor(s.text, undefined, 0);
    assert.equal(o.length, 4); assert.equal(new Set(o).size, 4); assert.ok(o.includes(s.text));
  }
  const at = [0, 1, 2, 3].map((k) => optionsFor('머리가 아파요.', undefined, k).indexOf('머리가 아파요.'));
  assert.deepEqual(at, [0, 1, 2, 3]);
});
check('보기는 입 모양이 가까운 문장(어절 수가 대개 같다)', () => {
  let same = 0; let all = 0;
  for (const s of SENTENCES) for (const o of optionsFor(s.text)) { if (o === s.text) continue; all += 1; if (wordCount(o) === wordCount(s.text)) same += 1; }
  assert.ok(same / all > 0.6, `${same}/${all}`);
});
check('한 판: 6문제, 문제끼리 다르고, 틀린 문장이 앞으로·본 문장은 뒤로', () => {
  const r = pickRound({ day: 3 });
  assert.equal(r.length, ROUND); assert.equal(new Set(r.map((x) => x.answer)).size, ROUND);
  const seen = r.map((x) => x.answer);
  const r2 = pickRound({ day: 3, seen });
  assert.equal(r2.filter((x) => seen.includes(x.answer)).length, 0);
  const r3 = pickRound({ day: 3, seen, missed: [seen[4]] });
  assert.equal(r3[0].answer, seen[4]);
  assert.deepEqual(pickRound({ day: 9 }).map((x) => x.answer), pickRound({ day: 9 }).map((x) => x.answer));
});
check('힌트 한 줄과 기기 기록', () => {
  assert.equal(hintOf({ where: '병원', words: 3 }), '병원에서 · 세 마디');
  assert.equal(hintOf({ where: '일상', words: 2 }), '일상에서 · 두 마디');
  saveSeen({ seen: ['a'], missed: ['b'] }); assert.deepEqual(readSeen(), { seen: ['a'], missed: ['b'] });
  store.set('liplab.lipsent.v1', '깨진 값'); assert.deepEqual(readSeen(), { seen: [], missed: [] });
});
if (failed) { console.log(`${failed}개 실패`); process.exit(1); }
console.log('lip-sentences: 모두 통과');
