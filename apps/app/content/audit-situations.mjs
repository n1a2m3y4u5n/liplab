// 상황 대화 전수 점검표 만들기.  node apps/app/content/audit-situations.mjs  →  docs/03-eval/situation-dialogue-audit.md
// - '고치기 전'은 옛 코드(커밋 2f435149)의 장소 자료와 뽑는 방식을 그대로 다시 돌려서 얻는다.
// - '고친 뒤'는 data/situations.json 을 지금 코드(situation-core.js)로 뽑아서 얻는다.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeSituations } from '../web/screens/situation-core.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const OLD = '2f435149';
const show = (f) => execFileSync('git', ['show', `${OLD}:${f}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
const grab = (src, name, endMark) => { const a = src.indexOf(name) + name.length; const b = src.indexOf(endMark, a); return new Function(`return ${src.slice(a, b + endMark.length - 1)}`)(); };

/* ───────── 고치기 전(옛 코드) ───────── */
const px = show('apps/app/web/screens/practice-extra.js');
const OLD_MAIN = grab(px, 'export const SITUATION_SCENES = ', '\n];\n');
const p6 = show('apps/app/web/screens/p6-situation.js');
const OLD_EXTRA = grab(p6, 'const EXTRA_SCENES = ', '\n];\n');
const WHO = { hospital: { role: '의사', parts: { 접수: '접수 직원', '수납·약': '수납 직원' } }, bank: { role: '창구 직원', parts: { 대기: '안내 직원' } }, meeting: { role: '동료' } };
const OLD_SCENES = [...OLD_MAIN.map((s) => ({ ...s, role: WHO[s.id]?.role ?? '직원', who: WHO[s.id]?.parts ?? {} })), ...OLD_EXTRA];
/** 옛 loadPlaceDialogue + p9-play loadScene 를 그대로 옮긴 것 */
function oldTurns(scene) {
  const turns = [];
  const phrases = scene.phrases || []; const cards = scene.cards || [];
  phrases.slice(0, 3).forEach((ph, idx) => {
    turns.push({ speaker: 'other', who: scene.who?.[ph.part] ?? scene.role, text: ph.text, stage: ph.part });
    const myLine = cards[idx % Math.max(1, cards.length)] || '천천히 한 번 더 말씀해 주시겠어요?';
    turns.push({ speaker: 'me', who: '나', text: myLine, alt: cards[3 + idx] ?? myLine, stage: ph.part });
  });
  return turns;
}
// 옛 치과 예시(앞 두 줄만 보여 줌): 내 상황 화면에서 만든 대화가 없으면 장소와 상관없이 이것으로 채웠다
const dentalSrc = show('apps/app/web/screens/p9-data.js');
const dentalTexts = [...dentalSrc.slice(dentalSrc.indexOf('export const DENTAL_TURNS'), dentalSrc.indexOf('const SAVED_KEY')).matchAll(/^    text: '([^']*)'/gm)].map((m) => m[1]);

/* ───────── 고친 뒤 ───────── */
const RAW = JSON.parse(readFileSync(resolve(ROOT, 'apps/app/web/data/situations.json'), 'utf8'));
const { PLACES, placeTurns, variantCount } = makeSituations(RAW);
const RUNS = PLACES.flatMap((p) => ['short', 'long'].flatMap((len) => Array.from({ length: variantCount(p.id, len) }, (_, v) => ({ p, len, v }))));

const esc = (s) => String(s ?? '').replace(/\|/g, '\\|');
const out = [];
out.push('# 상황 대화 전수 점검 (작업 TALK, 2026-12-14)', '');
out.push('사장님 말씀: "상황 대화 학습 자료가 대화가 성립되지 않는 것처럼 이상하다." 옛 코드를 그대로 다시 돌려 장소 × 길이 × 자막 시작 조합의 실제 대화를 뽑고, 고친 뒤와 견준 표예요.', '');

out.push('## 1. 고치기 전: 무엇이 이상했나', '');
out.push('| 원인 | 어디서 | 보이는 증상 |', '|---|---|---|');
out.push('| 내 말이 질문과 상관없는 "자주 쓰는 말 카드"로 채워짐 | `loadPlaceDialogue` 가 `cards[idx]` 를 내 대사로 씀 | 상대가 "성함이 어떻게 되세요?" 하면 내가 "마스크를 잠깐 내려 주실 수 있나요?" 라고 답함 |');
out.push('| 상대 말이 장소 목록의 첫 세 낱말 | `phrases.slice(0, 3)` | 접수 질문 세 개(성함·생년월일·불편)만 나오고 진료·수납은 안 나옴. 대화가 아니라 질문 세 개 |');
out.push('| 짧게/길게를 골라도 같은 6턴 | 길이를 읽지 않음 | 4턴·8턴 구분이 없음 |');
out.push('| 바꿔 말하기(다른 답)가 앞뒤와 무관 | `altText = cards[3 + n]` | 장소마다 카드가 2~4개뿐이라 둘째·셋째 턴은 `undefined` → 같은 문장이거나 엉뚱한 카드 |');
out.push('| 만든 대화가 없으면 치과 예시로 채움 | `getActiveTurns()` 의 `DENTAL_TURNS` 0·1·4·5번째 | 은행·식당 어디서 열어도 "안녕하세요, 김지은 님 맞으세요? 오늘 스케일링 예약으로 오셨죠?" 가 나오고, 0·1·4·5번만 뽑아 흐름이 끊김 |');
out.push('| 장소가 8곳뿐, 카페·마트·택배는 없음 | `SITUATION_SCENES` + `EXTRA_SCENES` | 자주 가는 곳이 빠져 있음 |', '');

out.push('### 1-1. 옛 대화 그대로 (길이·자막 시작 옵션과 무관하게 모두 같은 6턴이라 장소당 한 번만 적음)', '');
let oldBad = 0; let oldRows = 0;
for (const sc of OLD_SCENES) {
  out.push(`**${sc.title}** (역할: ${sc.role})`, '', '| # | 말하는 사람 | 문장 | 점검 |', '|---|---|---|---|');
  const ts = oldTurns(sc);
  ts.forEach((t, i) => {
    let note = '';
    if (t.speaker === 'me') { note = '질문과 이어지지 않음(고정 카드 문장)'; oldBad += 1; }
    if (t.speaker === 'me' && t.alt === t.text) note += ' · 바꿔 말하기가 같은 문장';
    oldRows += 1;
    out.push(`| ${i + 1} | ${esc(t.who)} | ${esc(t.text)} | ${note || '—'} |`);
  });
  out.push('');
}
out.push(`옛 자료 요약: 장소 ${OLD_SCENES.length}곳, 6턴 × ${OLD_SCENES.length} = ${oldRows}턴, 그 가운데 내 대사 ${oldBad}개가 모두 질문과 안 이어짐(고정 카드).`, '');
out.push('### 1-2. 내 상황 화면에서 만든 대화가 없을 때의 옛 대화(어느 장소·역할이든 같음)', '', '| # | 문장 |', '|---|---|');
[0, 1, 4, 5].forEach((k, i) => out.push(`| ${i + 1} | ${esc(dentalTexts[k] ?? '')} |`));
out.push('', '1·2번 다음에 바로 마취 이야기(5·6번)가 나와서 "증상 묻기" 차례가 통째로 빠져 있었어요.', '');

out.push('## 2. 고친 뒤: 장소 × 길이 전체 대화', '');
out.push(`장소 ${PLACES.length}곳 × (짧게 4턴·길게 8턴) × 대화 ${RUNS.length / (PLACES.length * 2)}개씩 = ${RUNS.length}개 대화. 같은 장소·길이의 두 대화는 이름·숫자·상황이 달라요(다음에 장소를 열면 번갈아 나옴). 자막 시작 옵션(\`initial\`/빈값)은 화면 표시만 바꾸고 문장은 같아서 조합마다 같은 대화예요. 같은 대화를 \`situation-data.test.mjs\` 가 아래를 자동으로 점검해요: 상대가 먼저·번갈아·끝은 내 말 / 핵심 낱말이 문장에 있음 / 오답이 문장에 없음 / 바꿔 말하기가 다름 / 존댓말 끝맺음·40자 이하 / 다시 말해 달라기·글로 써 달라기가 한 번 이상 / 다른 장소 낱말·치과·금지 낱말 없음.`, '');
let total = 0;
for (const { p, len, v } of RUNS) {
  {
    const ts = placeTurns(p.id, len, v);
    out.push(`**${p.title} · ${len === 'short' ? '짧게 4턴' : '길게 8턴'} · 대화 ${v + 1}**`, '', '| # | 말하는 사람 | 문장 | 바꿔 말하기(다른 답) | 핵심 낱말 |', '|---|---|---|---|---|');
    ts.forEach((t, i) => { total += 1; out.push(`| ${i + 1} | ${esc(t.speakerName)} | ${esc(t.text)} | ${t.speaker === 'me' ? esc(t.altText) : ''} | ${t.speaker === 'other' ? esc(t.hardWords[0]) : ''} |`); });
    out.push('');
  }
}
out.push(`고친 뒤 합계: ${RUNS.length}개 대화, ${total}턴. 치과 예시로 떨어지는 경로와 0·1·4·5번 뽑기는 코드에서 지웠어요.`, '');
writeFileSync(resolve(ROOT, 'docs/03-eval/situation-dialogue-audit.md'), `${out.join('\n')}\n`);
console.log(`옛 ${OLD_SCENES.length}곳/${oldRows}턴 · 새 ${RUNS.length}개 대화/${total}턴 → docs/03-eval/situation-dialogue-audit.md`);
