/**
 * Avatar-render validation, step 2 of 2 (run: `npx vite-node ml/mouth-mirror/analyse.ts` from the repo root).
 * Reads results/avatar-features.json and results/avatar-sequences.json (render.mjs) and runs the app's own code on
 * them: calibration, shape, classifier, cue, and the full live loop (MirrorSession) for whole utterances.
 * Writes results/validation.json and prints the tables the model card quotes.
 *
 * Avatar renders are not real faces. This checks the pipeline end to end on stimuli whose truth is known; it says
 * nothing about agreement on people (docs/03-ml/mouth-mirror-model-card.md §7 has that check).
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { TURN, shapeOf, turnedAway, type Raw } from '../../apps/web/src/mirror/features';
import { classify, cueFor } from '../../apps/web/src/mirror/compare';
import { CLASSES, planFor, type VisemeClass } from '../../apps/web/src/mirror/targets';
import { MirrorSession } from '../../apps/web/src/mirror/session';
import { PAIRS } from './pairs.mjs';

const here = join(process.cwd(), 'ml', 'mouth-mirror');
const results = join(here, 'results');

type Row = { cls: string; word: string; jamo: string; nth: number; preset: string; cond: string; raw: Raw | null };
const out: Record<string, unknown> = { when: new Date().toISOString() };
const lines: string[] = [];
const say = (s = '') => {
  lines.push(s);
  console.log(s);
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)]! : NaN;
};
function baselineOf(rows: Row[]): Raw | null {
  const rs = rows.map((r) => r.raw).filter((r): r is Raw => !!r);
  if (!rs.length) return null;
  return Object.fromEntries(Object.keys(rs[0]!).map((k) => [k, median(rs.map((r) => r[k as keyof Raw]))])) as Raw;
}
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : '-');

type Matrix = Record<VisemeClass, Record<VisemeClass, number>>;
const emptyMatrix = (): Matrix => Object.fromEntries(CLASSES.map((a) => [a, Object.fromEntries(CLASSES.map((b) => [b, 0]))])) as Matrix;
function printMatrix(title: string, m: Matrix) {
  say(`\n${title}  (rows: engine class rendered, columns: classifier)`);
  say(`| | ${CLASSES.join(' | ')} | 일치 |`);
  say(`|---|${CLASSES.map(() => '---:').join('|')}|---:|`);
  for (const a of CLASSES) {
    const n = CLASSES.reduce((s, b) => s + m[a][b], 0);
    say(`| **${a}** | ${CLASSES.map((b) => (m[a][b] ? String(m[a][b]) : '·')).join(' | ')} | ${pct(m[a][a], n)} |`);
  }
  const diag = CLASSES.reduce((s, a) => s + m[a][a], 0);
  const all = CLASSES.reduce((s, a) => s + CLASSES.reduce((t, b) => t + m[a][b], 0), 0);
  say(`전체 일치 ${diag}/${all} = ${pct(diag, all)}`);
  return { diag, all };
}

// ── 1. still images ──────────────────────────────────────────────────────────────────────────────────────────────
const featFile = existsSync(join(results, 'avatar-features.json')) ? 'avatar-features.json' : 'avatar-features-quick.json';
const rows: Row[] = JSON.parse(readFileSync(join(results, featFile), 'utf8')).rows;
const conds = [...new Set(rows.map((r) => r.cond))];
const restOf = Object.fromEntries(conds.map((c) => [c, baselineOf(rows.filter((r) => r.cond === c && r.cls === 'rest'))]));
const frontal = restOf.base ?? null;

say(`# 입모양 거울: 아바타 렌더 검증 (${featFile})`);
say(`이미지 ${rows.filter((r) => r.cls !== 'rest').length}장, 조건 ${conds.length}개, 클래스 ${CLASSES.length}개`);

const perCond: Record<string, { detected: number; n: number; agreeSame: number; agreeFrontal: number; flagged: number; agreeKept: number; calRefused: boolean }> = {};
const cueOwnBy: Record<string, { similar: number; n: number }> = {};
const mBase = emptyMatrix();
const mAll = emptyMatrix();
const mRead = emptyMatrix();
const mPreset: Record<string, Matrix> = {};
const cueOwn = { similar: 0, n: 0 };
const cueOther = { notSimilar: 0, n: 0 };
const canon: Record<string, ReturnType<typeof planFor>['syllables'][number]> = {};
for (const c of CLASSES) if (c !== 'ㅁ') canon[c] = planFor({ ㅏ: '아', ㅓ: '어', ㅗ: '오', ㅜ: '우', ㅡ: '으', ㅣ: '이' }[c]).syllables[0]!;

for (const r of rows) {
  if (r.cls === 'rest') continue;
  const pc = (perCond[r.cond] ??= { detected: 0, n: 0, agreeSame: 0, agreeFrontal: 0, flagged: 0, agreeKept: 0, calRefused: Math.abs(restOf[r.cond]?.yaw ?? 0) > TURN.yaw });
  pc.n++;
  const b = restOf[r.cond];
  if (!r.raw || !b) continue;
  pc.detected++;
  const truth = r.cls as VisemeClass;
  const shape = shapeOf(r.raw, b);
  const got = classify(shape).cls;
  if (got === truth) pc.agreeSame++;
  if (frontal) {
    const ok = classify(shapeOf(r.raw, frontal)).cls === truth;
    if (ok) pc.agreeFrontal++;
    // the live loop does not read frames from a head turned/nodded away from the (frontal) calibration
    if (turnedAway(r.raw, frontal)) pc.flagged++;
    else if (ok) pc.agreeKept++;
  }
  mAll[truth][got]++;
  if (frontal && !turnedAway(r.raw, frontal)) mRead[truth][got]++;
  if (r.cond === 'base') {
    mBase[truth][got]++;
    (mPreset[r.preset] ??= emptyMatrix())[truth][got]++;
  }
  // the cue logic on single-vowel targets: own class → 'similar' expected; another class → a cue expected
  if (truth !== 'ㅁ') {
    for (const c of Object.keys(canon)) {
      const cue = cueFor(shape, canon[c]!).key;
      if (c === truth) {
        cueOwn.n++;
        if (cue === 'similar') cueOwn.similar++;
        const o = (cueOwnBy[`${r.cond === 'base' ? 'base' : 'aug'}:${r.preset}`] ??= { similar: 0, n: 0 });
        o.n++;
        if (cue === 'similar') o.similar++;
      } else {
        cueOther.n++;
        if (cue !== 'similar') cueOther.notSimilar++;
      }
    }
  }
}

const base = printMatrix('## 정면·기본 조명 (모든 세기: 또박또박·보통·빠른)', mBase);
for (const p of ['clear', 'normal', 'fast']) if (mPreset[p]) printMatrix(`### 세기 ${p}`, mPreset[p]!);
const all = printMatrix('## 모든 조건 합침 (각 조건에서 보정)', mAll);
const read = printMatrix('## 앱이 읽는 프레임만 (정면에서 보정했다면 "정면을 봐 주세요"로 거르지 않았을 것)', mRead);

say('\n## 조건별');
say('A: 그 조건 그대로 2초 보정. B: 정면에서 보정한 뒤 그 조건으로 바뀜. 거름: 앱이 "정면을 봐 주세요"로 읽지 않는 비율(B).');
say('| 조건 | 얼굴 찾음 | 일치 A | 일치 B | 거름 B | 일치 B (거르지 않은 것) |');
say('|---|---:|---:|---:|---:|---:|');
for (const c of conds) {
  const p = perCond[c]!;
  const kept = p.detected - p.flagged;
  say(`| ${c} | ${pct(p.detected, p.n)} | ${p.calRefused ? '보정 거부' : pct(p.agreeSame, p.detected)} | ${pct(p.agreeFrontal, p.detected)} | ${pct(p.flagged, p.detected)} | ${kept ? pct(p.agreeKept, kept) : '-'} |`);
}
say('\n## 단서 (정지 이미지를 단음절 목표와 비교, 같은 조건 보정)');
say(`같은 모음 → '본보기와 비슷해요' ${pct(cueOwn.similar, cueOwn.n)} (${cueOwn.similar}/${cueOwn.n}), 다른 모음 → 고칠 단서 ${pct(cueOther.notSimilar, cueOther.n)} (${cueOther.notSimilar}/${cueOther.n})`);
say('| 같은 모음, 세기 | 정면·기본 | 증강 조건 |');
say('|---|---:|---:|');
for (const p of ['clear', 'normal', 'fast']) {
  const a = cueOwnBy[`base:${p}`];
  const b = cueOwnBy[`aug:${p}`];
  say(`| ${p} | ${a ? pct(a.similar, a.n) : '-'} | ${b ? pct(b.similar, b.n) : '-'} |`);
}
Object.assign(out, { stills: { file: featFile, base, all, perCond, matrixBase: mBase, matrixAll: mAll, read, matrixRead: mRead, matrixByPreset: mPreset, cueOwn, cueOther, cueOwnBy } });

// ── 2. whole utterances through the live loop ───────────────────────────────────────────────────────────────────
const seqFile = join(results, 'avatar-sequences.json');
if (existsSync(seqFile)) {
  type Seq = { say: string; speed: number; cond: string; frames: { t: number; raw: Raw | null }[] };
  const seqs: Seq[] = JSON.parse(readFileSync(seqFile, 'utf8')).seqs;
  const find = (s: string, speed: number, cond: string) => seqs.find((x) => x.say === s && x.speed === speed && x.cond === cond);
  say('\n## 발화 전체 (30 fps 영상, 앱과 같은 실시간 처리: 2초 보정 → 시도 자르기 → DTW 정렬 → 음절별 단서)');
  say('| 목표 | 아바타가 말함 | 속도 | 조건 | 시도 | 음절별 단서 | 기대 | 맞음 |');
  say('|---|---|---:|---|---:|---|---|:---:|');
  let ok = 0;
  let n = 0;
  const pairRows: unknown[] = [];
  for (const p of PAIRS) {
    const seq = find(p.say, p.speed, p.cond);
    if (!seq) continue;
    const plan = planFor(p.target);
    const ses = new MirrorSession(plan);
    const attempts: NonNullable<ReturnType<MirrorSession['push']>['finished']>[] = [];
    let calAt: number | null = null;
    for (const f of seq.frames) {
      const tk = ses.push(f.raw, f.t);
      if (calAt === null && tk.phase === 'live') calAt = f.t;
      if (tk.finished) attempts.push(tk.finished);
    }
    const res = attempts.find((a) => a.results)?.results ?? null;
    const cues = res ? res.map((r) => r.cue.key) : [];
    const expect: string[][] = p.expect ?? plan.syllables.map(() => ['similar']);
    const good = !!res && attempts.filter((a) => a.results).length === 1 && cues.length === expect.length && cues.every((c, i) => expect[i]!.includes(c));
    n++;
    if (good) ok++;
    say(`| ${p.target} | ${p.say} | ${p.speed} | ${p.cond} | ${attempts.filter((a) => a.results).length} | ${res ? res.map((r) => `${r.target.text}: ${r.cue.text}${r.closed === null ? '' : r.closed ? ' (닫힘 보임)' : ' (닫힘 없음)'}`).join(' / ') : '(없음)'} | ${expect.map((e) => e.join('|')).join(' / ')} | ${good ? 'O' : 'X'} |`);
    pairRows.push({ ...p, calibratedAtMs: calAt, attempts: attempts.length, cues, seen: res?.map((r) => ({ syl: r.target.text, looks: r.looks, closed: r.closed, seen: r.seen })), good });
  }
  say(`\n발화 단서가 기대와 같음: ${ok}/${n} = ${pct(ok, n)}`);
  out.sequences = { ok, n, pairs: pairRows };
}

const timingFile = join(results, 'timing.json');
if (existsSync(timingFile)) out.timing = JSON.parse(readFileSync(timingFile, 'utf8'));
writeFileSync(join(results, 'validation.json'), JSON.stringify(out, null, 1));
writeFileSync(join(results, 'validation.md'), lines.join('\n') + '\n');
