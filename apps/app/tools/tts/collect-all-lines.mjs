// 앱이 소리 내는 모든 문장을 코드·자료에서 뽑아 사전 음원 목록(tts-play.js KNOWN_KEYS)과 견준다.
//   node tools/tts/collect-all-lines.mjs            표 출력
//   node tools/tts/collect-all-lines.mjs --check    빠진 문장이 있으면 1로 끝남(시험)
//   node tools/tts/collect-all-lines.mjs --json out.json   빠진 문장 목록 저장(--json-all all.json: 전체 문장 목록, 남자 목소리 생성용)(음원 만들기 입력: [{key,text,game}])
// 조합 규칙은 화면과 같은 순수 모듈(play-twenty-core.js)에서 가져온다. 새 게임·새 문장 조합을 만들면 여기 규칙을 더한다.
// 사용자가 직접 입력한 글, 내 상황 만들기로 생성한 대화, 이름이 들어가는 말은 미리 알 수 없어 서버 실시간 생성(POST /api/v1/tts)이 맡는다.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '../../web');
const S = (f) => pathToFileURL(join(WEB, 'screens', f)).href;
const clean = (t) => String(t || '').trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
export const keyOf = (t) => (clean(t) ? createHash('sha1').update(clean(t), 'utf8').digest('hex').slice(0, 16) : '');

const src = readFileSync(join(WEB, 'tts-play.js'), 'utf8');
const known = JSON.parse(/const KNOWN_KEYS = (\{.*?\});/s.exec(src)[1]);

const g1 = await import(S('play-gm1-data.js'));
const g2 = await import(S('play-gm2-data.js'));
const core = await import(S('play-twenty-core.js'));
const data = await import(pathToFileURL(join(WEB, 'data.js')).href);

const lines = []; // { game, text }
const add = (game, text) => { if (clean(text)) lines.push({ game, text: clean(text) }); };

// 스무고개: 질문 대답(질문 순서 seed 0~3), 정답 문장, 힌트 문장, 첫 말
add('스무고개', core.FIRST_SAY);
for (const it of g2.TWENTY_ITEMS) for (const t of core.twentyLines(it)) add('스무고개', t);
// 길 찾기: 안내 글 전체(steps 이어 붙임)
for (const it of g2.WAYFINDING_ITEMS) add('길 찾기', it.steps.join(' '));
// 수수께끼·속담: 문제(속담은 앞말), 소리 켠 연습에서는 '뒤에 이어질 말은 무엇일까요?'를 붙임
const isProverb = (it) => it.subType === '속담 잇기';
const front = (it) => (isProverb(it) ? it.prompt.replace(/\s*다음\s*말은\??\s*$/, '').trim() : it.prompt);
for (const it of g2.RIDDLE_ITEMS) { add('수수께끼', front(it)); if (isProverb(it)) add('수수께끼', `${front(it)}. 뒤에 이어질 말은 무엇일까요?`); }
// 숨은 소리: 소리 설명(cue)
for (const sc of g2.HIDDEN_SCENES) for (const t of sc.targets) add('숨은 소리', t.cue);
// 말 알아맞히기·입모양 퀴즈: 낱말
for (const it of g1.SPEED_QUIZ_ITEMS) add('스피드 퀴즈', it.w);
for (const it of g1.RANK_SET_ITEMS) add('랭킹전 낱말', it.w);
// 상황 놀이: 대사
for (const s of g1.SITUATION_LIST) for (const it of s.items) add('상황 놀이', it.t);

// 연습·카드·병원 말(data.js): 듣기 문제 낱말, 말하기 문장, 카드 문장, 병원 표현, 낱말
for (const it of data.LISTEN_ITEMS) { add('듣기 연습', it.answer); for (const o of [...(it.options || []), ...(it.two || [])]) add('듣기 연습', o); }
for (const g of data.SPEAK_SENTENCES) for (const t of g.sentences) add('말하기 연습', typeof t === 'string' ? t : t.text);
for (const c of data.CARDS) add('카드', c.text);
for (const c of data.HOSPITAL_PHRASES) add('병원 말', c.text);
for (const c of data.PHRASES) { add('자주 쓰는 말', c.text); if (c.alt) add('자주 쓰는 말', c.alt); }
for (const w of data.WORDS) { add('낱말', w.word); for (const a of w.alts || []) add('낱말', a); }

const uniq = new Map();
for (const l of lines) { const k = keyOf(l.text); if (!uniq.has(k)) uniq.set(k, { key: k, text: l.text, game: l.game }); }
const rows = [...uniq.values()];
const missing = rows.filter((r) => !(r.key in known));
const byGame = {};
for (const l of lines) { const g = (byGame[l.game] ||= { total: new Set(), missing: new Set() }); const k = keyOf(l.text); g.total.add(k); if (!(k in known)) g.missing.add(k); }

export { rows, missing, known };
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log('게임\t문장 수\t음원 없음');
  for (const [g, v] of Object.entries(byGame)) console.log(`${g}\t${v.total.size}\t${v.missing.size}`);
  console.log(`합계\t${rows.length}\t${missing.length}\t(음원 목록 ${Object.keys(known).length}개)`);
  const j = process.argv.indexOf('--json');
  if (j > 0) writeFileSync(process.argv[j + 1], JSON.stringify(missing, null, 1), 'utf8');
  const ja = process.argv.indexOf('--json-all');
  if (ja > 0) writeFileSync(process.argv[ja + 1], JSON.stringify(rows, null, 1), 'utf8');
  if (process.argv.includes('--check') && missing.length) {
    console.error(`음원 없는 문장 ${missing.length}개. 예: ${missing.slice(0, 3).map((m) => m.text).join(' / ')}`);
    process.exit(1);
  }
}
