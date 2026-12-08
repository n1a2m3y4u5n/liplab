/** `npm run gates` — prints the machine-gate table (markdown) for docs/03-ml/avatar-machine-gates.md. */
import { gates, SENTENCES, STYLES, WORDS } from './metrics.ts';

const g = gates();
const mark = (p: boolean | null) => (p === null ? '측정 전' : p ? '통과' : '미달');
const lines = [
  `입력: 낱말 ${WORDS.length}개 + 문장 ${SENTENCES.length}개 × 말투 ${STYLES.length}가지(또박또박·보통·빠른 일상), 씨앗 7.`,
  '',
  '| 지표 | 값 | 기준 | 판정 |',
  '|---|---|---|---|',
  ...g.rows.map((r) => `| ${r.metric} | ${r.value} | ${r.gate} | ${mark(r.pass)} |`),
  '',
  '| 모음 쌍 | 시점 | 거리 | 왜 보는가 |',
  '|---|---|---|---|',
  ...g.pairs.map((p) => `| ${p.a} / ${p.b} | ${p.at === 'onset' ? '시작' : '전환점'} | ${p.d.toFixed(3)} | ${p.why} |`),
];
console.log(lines.join('\n'));
process.exitCode = g.rows.some((r) => r.pass === false) ? 1 : 0;
