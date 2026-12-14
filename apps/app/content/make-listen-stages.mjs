// 듣기 단계 데이터(apps/app/web/data/listen-stages.json) 만들기.  node apps/app/content/make-listen-stages.mjs
// 읽는 것: screens/practice-extra.js 의 UNIT_CONTRASTS(소리 짝 목록), 옛 앱의 문항 은행(apps/web/src/data/listen/*.json),
//          개발용 합성 음성 색인(D:/work/liplab-dev-assets/tts-ming/manifest.json, 소리 파일은 git 밖).
// 쓰는 것: 소리가 다 있는 짝만 ready:true. 화면은 ready 인 짝만 열고, 나머지는 '곧 열려요'.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const WEB = path.join(ROOT, 'apps/app/web');
const BANK = path.join(ROOT, 'apps/web/src/data/listen');
const MANIFEST = process.env.LIPLAB_TTS_MANIFEST || 'D:/work/liplab-dev-assets/tts-ming/manifest.json';
const keyOf = (t) => crypto.createHash('sha1').update(String(t).trim()).digest('hex').slice(0, 16);
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

const man = rd(MANIFEST);
const have = new Map(man.items.map((i) => [i.text, i]));
const hrw = rd(path.join(ROOT, 'apps/app/content/human-recording-wanted.json')); // 사람 녹음으로 바꿀 자리(글 목록)
const HUMAN = new Set(hrw.texts);

// UNIT_CONTRASTS 를 코드 파일에서 꺼낸다(브라우저 모듈이라 import 하지 않고 글에서 객체만 읽는다)
const src = fs.readFileSync(path.join(WEB, 'screens/practice-extra.js'), 'utf8');
const a = src.indexOf('export const UNIT_CONTRASTS = ') + 'export const UNIT_CONTRASTS = '.length;
const b = src.indexOf('\n};', a) + 3;
const UNIT_CONTRASTS = new Function(`return ${src.slice(a, b - 1)}`)();

const STEP_OF_UNIT = { L0: 1, L1: 1, L2: 2, L3: 3, L4: 4, L7: 4, L5: 5, L6: 6 };
const STEP_TITLE = { 1: '소리 알아차리기', 2: '모음', 3: '자음', 4: '낱말과 숫자', 5: '문장', 6: '실생활' };

const words = rd(path.join(BANK, 'words.json')).items;
const sentences = rd(path.join(BANK, 'sentences.json')).items;
const numbers = rd(path.join(BANK, 'numbers.json')).items;

// 받침·대조 짝: 보기에 나온 글을 한 번씩 들려준다
const syllableItems = (examples, n = 8) => Array.from({ length: n }, (_, i) => {
  const x = examples[i % examples.length];
  return { play: x, answer: x, options: examples };
});
const rot = (arr, k) => arr.map((_, i) => arr[(i + k) % arr.length]);
const pick = (arr, n) => arr.slice(0, n);

function sentenceItems(step) {
  const xs = sentences.filter((s) => s.step === step);
  if (step === 'question') {
    return xs.flatMap((s) => {
      const want = s.keys.map((k) => k.word);
      const ok = (s.replies || []).find((r) => want.every((w) => r.says.includes(w)));
      return ok ? [{ play: s.text, answer: ok.text, options: s.replies.map((r) => r.text) }] : [];
    });
  }
  return xs.map((s) => { const k = s.keys[0]; return { play: s.text, answer: k.word, options: [k.word, ...k.alt].slice(0, 4) }; });
}
function numberItems(step) {
  const xs = numbers.filter((n) => n.step === step);
  const says = [...new Set(xs.map((x) => x.say))];
  return xs.map((x, i) => {
    const others = says.filter((s) => s !== x.say);
    const opts = [x.say, ...rot(others, i).slice(0, 2)];
    return { play: x.text, answer: x.say, options: rot(opts, i % opts.length) };
  }).filter((x) => x.options.length >= 2);
}

const L5_STEP = { '구': 'phrase', '짧은 문장': 'sentence', '질문에 답하기': 'question' };
const L7_STEP = { '가격': 'price', '시간·날짜': 'time', '번호': 'number' };

// L0 생활 소리·L6 실생활은 코드로 만든 소리와 처리한 소리를 쓴다(만드는 법·수치는 listen-sound-meta.json, 출처는 sound-credits.md)
const it = (play, answer, options) => ({ play, answer, options });
const two = (a, b, pa, pb) => [0, 1].flatMap((i) => [it(`${pa}/${i + 1}`, a, [a, b]), it(`${pb}/${i + 1}`, b, [a, b])]);
const sentS = ['약은 하루 세 번 드세요', '따뜻한 물 한 잔 주세요', '내일 아침 아홉 시에 만나요'];
const OVERRIDE = {
  'L0-0': two('초인종', '조용함', '@생활/doorbell', '@생활/quiet'),
  'L0-1': two('초인종', '전화벨', '@생활/doorbell', '@생활/phone'),
  'L0-2': two('물 끓는 소리', '알람', '@생활/boil', '@생활/alarm'),
  'L0-3': [it('@생활/knock3/1', '문 두드림', ['문 두드림', '이름 부름']), it('민수야', '이름 부름', ['문 두드림', '이름 부름']), it('@생활/knock3/2', '문 두드림', ['문 두드림', '이름 부름']), it('영희야', '이름 부름', ['문 두드림', '이름 부름'])],
  'L0-4': two('한 번', '두 번', '@생활/knock1', '@생활/knock2'),
  'L0-5': two('길게', '짧게', '@생활/long', '@생활/short'),
  'L6-0': [10, 5, 0].flatMap((snr, j) => [it(sentS[j], '조용함', ['조용함', '생활 소음']), it(`@소음/${j + 1}/${snr}`, '생활 소음', ['조용함', '생활 소음'])]),
  'L6-1': sentS.flatMap((s, j) => [it(s, '보통', ['보통', '전화 음질']), it(`@전화/${j + 1}`, '전화 음질', ['보통', '전화 음질'])]),
  'L6-2': [1, 2].flatMap((i) => [it(`@방송/지하철/${i}`, '지하철', ['지하철', '병원 호출']), it(`@방송/병원/${i}`, '병원 호출', ['지하철', '병원 호출'])]),
};
const pairs = [];
for (const [unit, list] of Object.entries(UNIT_CONTRASTS)) {
  list.forEach((p, idx) => {
    let items = [];
    let reason = '';
    if (OVERRIDE[`${unit}-${idx}`]) items = OVERRIDE[`${unit}-${idx}`];
    else if (unit === 'L1') items = syllableItems(p.set, 8); // 음절 수·높낮이·Ling-6: 보기 글이 곧 들려줄 소리
    else if (unit === 'L2' || unit === 'L3' || unit === 'L4') items = syllableItems(p.examples, unit === 'L4' ? 6 : 8);
    else if (unit === 'L5') items = pick(sentenceItems(L5_STEP[p.step]), 8);
    else if (unit === 'L7') items = pick(rot(numberItems(L7_STEP[p.step]), idx), 8);
    else reason = 'device'; // L0·L1·L6: 기기에서 만드는 소리와 소음·전화 음질 처리라 이 목록의 소리 파일이 없다
    const texts = [...new Set(items.map((i) => i.play))];
    const missing = texts.filter((t) => !have.has(t));
    const ready = items.length > 0 && missing.length === 0;
    pairs.push({
      id: `${unit}-${idx}`, unit, step: p.step, set: p.set, band: p.band, ready,
      ...(ready ? {} : { reason: reason || 'no-sound', missing }),
      items: ready ? items : [],
      synthetic: true,
      chip: unit === 'L0' && !p.set.includes('이름 부름') ? '코드로 만든 소리' : '기계 생성 음성',
      humanRecordingWanted: ready && texts.some((t) => HUMAN.has(t)),
    });
  });
}

const steps = Object.entries(STEP_TITLE).map(([n, title]) => {
  const ps = pairs.filter((p) => STEP_OF_UNIT[p.unit] === Number(n));
  const files = [...new Set(ps.filter((p) => p.ready).flatMap((p) => p.items.map((i) => i.play)))]
    .flatMap((t) => [`${keyOf(t)}.m4a`, `${keyOf(t)}.ogg`]);
  return { n: Number(n), id: `listen-${n}`, title, ready: ps.filter((p) => p.ready).length, total: ps.length, pairs: ps.map((p) => p.id), files };
});

const out = {
  version: 1,
  note: '듣기 단계와 소리 짝. ready 인 짝만 화면에서 열린다. 소리는 기계로 만든 음성(Ming-3.0)이고 파일은 /dev-tts/<key>.(m4a|ogg)로 받는다(git 밖). humanRecordingWanted 는 사람 녹음으로 바꿀 자리.',
  engine: 'Ming-3.0-tts-0.5B',
  stages: Object.fromEntries(steps.map((s) => [s.id, { title: s.title, files: s.files }])), // 앱이 처음 쓸 때 받을 소리 목록
  steps: steps.map(({ files, ...s }) => s),
  pairs,
};
const dest = path.join(WEB, 'data/listen-stages.json');
fs.writeFileSync(dest, JSON.stringify(out, null, 1) + '\n');
console.log(`pairs ${pairs.length} ready ${pairs.filter((p) => p.ready).length}`);
for (const p of pairs.filter((x) => !x.ready)) console.log(' soon', p.id, p.set.join('/'), p.reason, (p.missing || []).join(','));
for (const s of steps) console.log(s.id, `${s.ready}/${s.total}`, 'files', s.files.length);
