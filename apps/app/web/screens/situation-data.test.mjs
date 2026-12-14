// 장소별 상황 대화 자료 시험.  node apps/app/web/screens/situation-data.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeSituations, LENGTHS, placeFromText, lengthKey } from './situation-core.js';

const RAW = JSON.parse(readFileSync(new URL('../data/situations.json', import.meta.url), 'utf8'));
const { PLACES, placeTurns: placeTurnsAll, variantCount } = makeSituations(RAW);
const placeTurns = placeTurnsAll;
/** 장소의 모든 (길이, 대화 번호) 조합 */
const runsOf = (p) => ['short', 'long'].flatMap((len) => Array.from({ length: variantCount(p.id, len) }, (_, v) => [len, v]));

const BANNED = /진단|치료|청력 개선|정상|치과/;
const HELP = /다시|천천히|글로|적어|써 |마스크|문자|화면|손짓|자막|채팅|메모|못 들|안 들|전광판|진동벨/;
const END = /[요다까죠]\s*[.?]$/;
// 장소마다 그 장소에서만 나오는 낱말. 다른 장소 대화에 섞이면 안 된다(공유되는 말은 넣지 않는다)
const MARKERS = {
  hospital: ['진료', '의사', '처방해'],
  pharmacy: ['약사', '식후'],
  bank: ['통장', '창구', '비밀번호'],
  cafe: ['아메리카노', '라테', '진동벨'],
  mart: ['봉투', '회원'],
  office: ['등본', '지문', '수수료'],
  transit: ['승강장', '열차', '전광판'],
  restaurant: ['된장찌개', '공깃밥', '메뉴판'],
  parcel: ['상자', '소포', '택배'],
  meeting: ['안건', '대리', '회의'],
  phone: ['연락처', '뒷자리'],
};
// 이 장소 대화에서 써도 되는 다른 장소 낱말
const ALLOW = { bank: ['진동벨'], cafe: [], office: ['창구'], hospital: [], pharmacy: [] };

let n = 0;
const bad = [];
const t = (name, fn) => { try { fn(); n += 1; } catch (e) { bad.push(`[${name}] ${String(e.message).split('\n')[0]}`); } };

t('장소 열한 곳, 길이는 4턴·8턴', () => {
  assert.equal(PLACES.length, 11);
  assert.deepEqual(LENGTHS, { short: 4, long: 8 });
  for (const p of PLACES) {
    assert.equal(p.short.length, 4, `${p.id} short`);
    assert.equal(p.long.length, 8, `${p.id} long`);
    // 장소마다 길이별로 대화가 둘 이상(이름·숫자·상황을 달리한 다른 대화)
    for (const len of ['short', 'long']) {
      assert.ok(variantCount(p.id, len) >= 2, `${p.id} ${len} 대화가 하나뿐이에요`);
      for (const d of p.more[len]) assert.equal(d.length, LENGTHS[len], `${p.id} more.${len}`);
    }
  }
  assert.equal(new Set(PLACES.map((p) => p.id)).size, PLACES.length);
});

for (const p of PLACES) {
  for (const [len, v] of runsOf(p)) {
    const placeTurns = (id, l) => placeTurnsAll(id, l, v); // 아래 시험들이 이 대화를 본다
    const tag = `${p.id} ${len}#${v + 1}`;
    t(`${tag}: 상대가 먼저, 번갈아, 끝은 내 말`, () => {
      const turns = placeTurns(p.id, len);
      turns.forEach((x, i) => assert.equal(x.speaker, i % 2 === 0 ? 'other' : 'me', `${p.id} ${len} #${i}`));
      assert.equal(turns.at(-1).speaker, 'me');
    });
    t(`${tag}: 상대 말 핵심 낱말·보기`, () => {
      for (const x of placeTurns(p.id, len).filter((y) => y.speaker === 'other')) {
        assert.ok(x.text.includes(x.hardWords[0]), `핵심 낱말이 문장에 있어야 해요: ${x.text}`);
        assert.equal(x.quiz.options.length, 3);
        assert.equal(new Set(x.quiz.options).size, 3, `보기가 겹쳐요: ${x.text}`);
        assert.equal(x.quiz.options[x.quiz.best], x.hardWords[0]);
        for (const w of x.quiz.options.filter((_, j) => j !== x.quiz.best)) assert.ok(!x.text.includes(w), `오답이 문장에 있어요: ${w} / ${x.text}`);
      }
    });
    t(`${tag}: 바꿔 말하기는 같은 뜻 다른 표현`, () => {
      for (const x of placeTurns(p.id, len).filter((y) => y.speaker === 'me')) {
        assert.notEqual(x.altText, x.text, `바꿔 말하기가 같아요: ${x.text}`);
        assert.ok(x.altText.length >= 4);
      }
    });
    t(`${tag}: 존댓말·짧은 문장·금지 낱말 없음`, () => {
      for (const x of placeTurns(p.id, len)) {
        for (const s of [x.text, x.altText]) {
          assert.ok(END.test(s), `끝맺음이 존댓말 문장이 아니에요: ${s}`);
          assert.ok(!BANNED.test(s), `금지 낱말: ${s}`);
          assert.ok(s.length <= 40, `너무 길어요(${s.length}): ${s}`);
          assert.ok(!/(해라|했어\.|먹어\.|가자)/.test(s), `반말: ${s}`);
        }
      }
    });
    t(`${tag}: 다시 말해 달라기·글로 써 달라기 같은 대처가 한 번 이상`, () => {
      const mine = placeTurns(p.id, len).filter((y) => y.speaker === 'me').map((y) => y.text);
      assert.ok(mine.some((s) => HELP.test(s)), `${p.id} ${len}`);
    });
    t(`${tag}: 다른 장소 낱말이 섞이지 않음`, () => {
      const all = placeTurns(p.id, len).map((x) => `${x.text} ${x.altText}`).join(' ');
      for (const [other, words] of Object.entries(MARKERS)) {
        if (other === p.id) continue;
        for (const w of words) {
          if ((ALLOW[p.id] || []).includes(w)) continue;
          if (p.id === 'pharmacy' && w === '처방해') continue;
          assert.ok(!all.includes(w), `${p.id} ${len} 대화에 ${other}의 낱말 '${w}'`);
        }
      }
    });
  }
}

t('은행 대화에는 치과·병원이 없다', () => {
  const all = ['short', 'long'].flatMap((l) => [0, 1].flatMap((v) => placeTurnsAll('bank', l, v))).map((x) => `${x.text} ${x.altText} ${x.quiz?.options.join(' ') ?? ''}`).join(' ');
  assert.ok(!/치과|병원|진료|의사/.test(all));
});

t('같은 장소의 대화들은 서로 다르다(문장이 겹치지 않음)', () => {
  for (const p of PLACES) {
    for (const len of ['short', 'long']) {
      const texts = Array.from({ length: variantCount(p.id, len) }, (_, v) => placeTurnsAll(p.id, len, v).map((x) => x.text));
      const flat = texts.flat();
      assert.equal(new Set(flat).size, flat.length, `${p.id} ${len} 대화끼리 같은 문장이 있어요`);
    }
  }
  // 번호는 개수로 돌려 쓴다
  assert.deepEqual(placeTurnsAll('bank', 'short', 2).map((x) => x.text), placeTurnsAll('bank', 'short', 0).map((x) => x.text));
});

t('길이 이름·장소 찾기', () => {
  assert.equal(lengthKey('normal'), 'long');
  assert.equal(lengthKey(4), 'short');
  assert.equal(lengthKey(8), 'long');
  assert.equal(placeFromText('내일 이비인후과 첫 진료'), 'hospital');
  assert.equal(placeFromText('은행에서 통장 만들기'), 'bank');
  assert.equal(placeFromText('약국에서 약 묻기'), 'pharmacy');
  assert.equal(placeFromText('아무 말'), null);
  assert.equal(placeTurns('없는곳'), null);
});

if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log(`situation-data: ${n} 시험 통과`);
