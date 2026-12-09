// Seed generator for QA: a believable multi-week learner, written as { localStorageKey: value } JSON.
//
//   node apps/web/e2e/support/make-history.mjs [--weeks=3] [--band=4] [--label=민지] [--now=2026-12-09T15:00]
//        [--seed=7] [--empty] [--out=_tools/seed/out/history.json]
//
// The file plugs straight into `_tools/a11y/axe.mjs --seed=<file>` and `_tools/shot/shot.mjs --seed=<file>`.
// The e2e suite imports `makeHistory` from here (it lives in the repo so CI has it); _tools/seed/make-history.mjs
// forwards to this file, so tests and screenshots see the same kind of learner.
//
// What it writes (same shapes the app stores):
// - liplab.profile.v1   onboarded profile (band, minutes, optional 호칭, a sloping audiogram for band 3–4)
// - liplab.practice.v1  listening sessions that start at the band's ladder step and move one step on, accuracy
//                       improving week by week, voices f1/m1/f2, sound-only retests after misses, efforts;
//                       band 4 core items carry an SNR from a 1-down/4-up track; one or two lipreading sessions
// - liplab.reallife.v1  a few real-life check-ins
// - liplab.earNotes.v1  one fitting/mapping date and one hard situation
// With --empty: only the onboarded profile (a fresh learner who has not practised yet).
//
// DEV/QA ONLY. Nothing here ships in the app bundle.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN = 60_000;
const DAY = 86_400_000;

// The ladder steps the generator can practise (mirrors apps/web/src/session/plan.ts LADDER).
const STEPS = [
  { id: 'detect', title: '말소리 알아차리기', focus: 'ㅏ·ㅜ', sets: [['아', '우'], ['배', '배추'], ['나', '나비'], ['우', '우산'], ['모', '모자']] },
  { id: 'vowels', title: '큰 모음 ㅏ · ㅣ · ㅜ 구별', focus: 'ㅏ·ㅣ·ㅜ', sets: [['아', '이'], ['이', '우'], ['아', '이', '우'], ['사', '시', '수'], ['가', '구']] },
  { id: 'o-u', title: '모음 ㅗ · ㅜ 구별', focus: 'ㅗ·ㅜ', sets: [['오', '우'], ['고', '구'], ['소', '수']] },
  { id: 'manner', title: '방식 ㅁ · ㅅ · ㄷ 구별', focus: 'ㅁ·ㅅ·ㄷ', sets: [['마', '다'], ['마', '사'], ['사', '다'], ['마', '사', '다']] },
  { id: 'place', title: '위치 ㅂ · ㄷ · ㄱ 구별', focus: 'ㅂ·ㄷ·ㄱ', sets: [['바', '다'], ['다', '가'], ['바', '가'], ['바', '다', '가']] },
  { id: 's-j-ch', title: '첫소리 ㅅ · ㅈ · ㅊ 구별', focus: 'ㅅ·ㅈ·ㅊ', sets: [['사', '자'], ['사', '자', '차'], ['소', '조', '초'], ['시', '지', '치']] },
  { id: 'aspirated', title: '거센소리 ㅂ·ㅍ, ㄷ·ㅌ 구별', focus: 'ㅂ·ㅍ·ㄷ·ㅌ', sets: [['바', '파'], ['다', '타'], ['공', '콩'], ['자', '차']] },
  { id: 'tense', title: '된소리 ㅆ · ㅉ · ㄲ 구별', focus: 'ㅆ·ㅉ·ㄲ', sets: [['사', '싸'], ['자', '짜'], ['가', '까'], ['사', '싸', '짜']] },
  { id: 'finals', title: '받침 ㄴ · ㄹ · ㅁ · ㅇ 구별', focus: 'ㄴ·ㄹ·ㅁ·ㅇ', sets: [['산', '상'], ['살', '삼'], ['산', '살', '삼', '상']] },
];
// 3·4단계는 지금까지처럼 ㅅ·ㅈ·ㅊ를 연습해 온 사람으로 만든다(시연·시험 기록이 그 짝을 기대한다). 새 학습자의 진입은 plan.ts ENTRY
const ENTRY = { 1: 0, 2: 1, 3: 5, 4: 5 };
const VOICES = ['f1', 'm1', 'f2'];
// harder syllables start lower (첫소리 ㅊ, 센소리 ㅌ, 받침 ㅇ...)
const HARD = new Set(['차', '초', '치', '타', '콩', '짜', '까', '상', '삼']);

/** small deterministic PRNG (mulberry32) */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (t) => {
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const startOfDay = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const mondayOf = (t) => { const d = new Date(startOfDay(t)); const back = (d.getDay() + 6) % 7; return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime(); };
const addDays = (t, n) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes()).getTime(); };

export function profileFor({ band = 4, label = null, minutes = 10 } = {}) {
  return {
    onboarded: true, label, comm: 'speech', device: band >= 3 ? 'ha-both' : 'ci-one', ciActivated: null, onset: 'postlingual',
    memory: 'yes', selfRating: band >= 4 ? 4 : 3,
    audiogram: band >= 3
      ? [{ hz: 250, left: 30, right: 25 }, { hz: 500, left: 35, right: 30 }, { hz: 1000, left: 40, right: 38 }, { hz: 2000, left: 55, right: 50 }, { hz: 4000, left: 65, right: 62 }, { hz: 8000, left: 75, right: 70 }]
      : null,
    healthConsent: band >= 3, reading: 'fluent', isChild: false, goals: ['family', 'noise'], minutes,
    check: { doneAt: null, route: 'speaker', detected: 6, discrimination: band >= 3 ? 0.8 : 0.6, words: null, dinSrt: band >= 4 ? 4 : null },
    band,
  };
}

function listeningSession({ id, step, start, minutes, progress, band, rand, noiseStart }) {
  const items = Math.round(minutes * 2.4);
  const trials = [];
  const retests = [];
  let at = start + 20_000;
  let level = noiseStart;
  const snrLevels = [];
  for (let i = 0; i < items; i++) {
    const set = step.sets[Math.floor(rand() * step.sets.length)];
    const answer = set[Math.floor(rand() * set.length)];
    const core = i >= 2 && i < items - 1;
    const noisy = band >= 4 && core;
    // improves with progress; harder syllables lag; noise costs a little more as the level drops
    let p = 0.52 + 0.36 * progress - (HARD.has(answer) ? 0.1 : 0) + (set.length === 2 ? 0.06 : 0);
    // in noise: a psychometric curve around a threshold that improves from about +9 to +3 dB over the weeks
    if (noisy) p = Math.min(p + 0.12, 0.97) / (1 + Math.exp(-(level - (9 - 6 * progress)) / 2));
    const correct = rand() < Math.min(0.97, Math.max(0.2, p));
    const others = set.filter((s) => s !== answer);
    const picked = correct ? answer : others[Math.floor(rand() * others.length)];
    const t = {
      at, contrast: step.focus, options: set, answer, picked, correct, retest: false, hinted: false,
      ms: Math.round(850 + rand() * 900 + (correct ? 0 : 350)), voice: VOICES[(i + Math.floor(rand() * 2)) % VOICES.length],
    };
    if (noisy) {
      t.snr = level;
      snrLevels.push(level);
      level = Math.max(-6, Math.min(20, correct ? level - 1 : level + 4)); // weighted up-down (≈80% correct)
    }
    trials.push(t);
    if (!correct && rand() < 0.75) retests.push({ ...t, retest: true, snr: undefined, correct: rand() < p + 0.2 });
    at += Math.round(16_000 + rand() * 12_000);
    // put retests a few items later, sound only
    if (retests.length && (i % 4 === 3 || i === items - 1)) {
      for (const r of retests.splice(0)) {
        const picked2 = r.correct ? r.answer : r.options.find((o) => o !== r.answer);
        const rt = { ...r, at, picked: picked2, ms: Math.round(900 + rand() * 700) };
        delete rt.snr;
        trials.push(rt);
        at += 14_000;
      }
    }
  }
  const end = Math.min(start + minutes * MIN, at + 30_000);
  const effortRoll = rand();
  return {
    log: {
      id, unit: step.id, title: step.title, focus: step.focus, startedAt: start, endedAt: Math.max(end, at), trials,
      effort: effortRoll < 0.15 ? null : progress < 0.4 ? (effortRoll < 0.6 ? 4 : 3) : effortRoll < 0.55 ? 2 : 3,
    },
    nextNoise: snrLevels.length ? Math.round(snrLevels.slice(-6).reduce((a, b) => a + b, 0) / Math.min(6, snrLevels.length)) + 3 : noiseStart,
  };
}

function lipsSession({ id, start, rand, progress }) {
  const trials = [];
  let at = start + 15_000;
  const answers = ['마', '바', '파'];
  for (let i = 0; i < 12; i++) {
    const answer = answers[i % 3];
    const lookAlike = i % 4 === 3; // teaching item: never scored
    const options = lookAlike ? answers : [answer, i % 2 ? '아' : '우', '이'];
    const correct = lookAlike ? rand() < 0.4 : rand() < 0.6 + 0.3 * progress;
    trials.push({
      at, contrast: 'ㅁ·ㅂ·ㅍ', options, answer, picked: correct ? answer : options.find((o) => o !== answer), correct,
      retest: false, hinted: i < 3, ms: Math.round(1200 + rand() * 900), voice: 'f1',
    });
    at += 20_000;
  }
  return { id, unit: 'lips:closed', title: '입술이 닫히는 소리', focus: 'ㅁ·ㅂ·ㅍ', startedAt: start, endedAt: at + 20_000, trials, effort: 2 };
}

/**
 * @param {{ now?: number, weeks?: number, band?: 1|2|3|4, label?: string|null, seed?: number, empty?: boolean, minutes?: 5|10|15 }} o
 * @returns {Record<string, unknown>} localStorage key → value
 */
export function makeHistory({ now = Date.now(), weeks = 3, band = 4, label = null, seed = 7, empty = false, minutes = 10 } = {}) {
  const out = { 'liplab.profile.v1': profileFor({ band, label, minutes }) };
  if (empty) return out;
  const rand = rng(seed);
  const today = startOfDay(now);
  const first = addDays(mondayOf(now), -7 * (weeks - 1));
  // practice days: Mon, Wed, Thu, Sat of every week up to yesterday, plus today
  const days = [];
  for (let t = first; t < today; t = addDays(t, 1)) if ([1, 3, 4, 6].includes(new Date(t).getDay())) days.push(t);
  days.push(today);

  const entry = ENTRY[band] ?? 1;
  const sessions = [];
  let noise = 15;
  days.forEach((day, i) => {
    const progress = days.length > 1 ? i / (days.length - 1) : 0;
    const step = STEPS[Math.min(STEPS.length - 1, entry + (progress > 0.62 ? 1 : 0))];
    const mins = minutes + Math.round((rand() - 0.5) * 4);
    const isToday = day === today;
    // evenings, except today: just finished, whatever the clock says
    const start = isToday ? Math.max(today + MIN, now - (mins + 25) * MIN) : day + (19 * 60 + 10 + Math.floor(rand() * 90)) * MIN;
    const { log, nextNoise } = listeningSession({ id: `seed-${i}`, step, start, minutes: mins, progress, band, rand, noiseStart: noise });
    noise = Math.max(-4, Math.min(15, nextNoise));
    sessions.push(log);
    if (i === Math.floor(days.length / 2) || (weeks > 2 && i === days.length - 3)) {
      sessions.push(lipsSession({ id: `seed-lips-${i}`, start: log.endedAt + 6 * MIN, rand, progress }));
    }
  });
  out['liplab.practice.v1'] = { sessions };

  const mid = days[Math.floor(days.length / 2)];
  out['liplab.reallife.v1'] = {
    entries: [
      { at: new Date(addDays(first, 2) + 20 * 60 * MIN).toISOString(), situation: 'family', rating: 2 },
      { at: new Date(mid + 21 * 60 * MIN).toISOString(), situation: 'noise', rating: 2, note: '식당에서 옆 테이블 소리' },
      { at: new Date(Math.min(now - 3 * 60 * MIN, addDays(today, 0) + 9 * 60 * MIN)).toISOString(), situation: 'family', rating: 4 },
    ].filter((e) => Date.parse(e.at) <= now),
  };
  out['liplab.earNotes.v1'] = {
    notes: [
      { id: 'n-seed-1', kind: 'mapping', date: iso(addDays(first, 8)), title: '보청기 조절 (고음 +3)', body: '높은 소리 쪽을 조금 올렸어요.' },
      { id: 'n-seed-2', kind: 'situation', date: iso(addDays(first, 5)), title: '회사 회의', level: 4, helped: ['입모양 보기', '자막·문자'] },
    ].filter((n) => n.date <= iso(now)),
  };
  return out;
}

// ── CLI ───────────────────────────────────────────────────────────────────────────────────────────
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const flag = (k, d) => {
    const a = args.find((x) => x === `--${k}` || x.startsWith(`--${k}=`));
    if (!a) return d;
    const i = a.indexOf('=');
    return i < 0 ? true : a.slice(i + 1);
  };
  const now = flag('now', null) ? Date.parse(flag('now')) : Date.now();
  const data = makeHistory({
    now,
    weeks: Number(flag('weeks', 3)),
    band: Number(flag('band', 4)),
    label: flag('label', null) || null,
    seed: Number(flag('seed', 7)),
    empty: !!flag('empty', false),
    minutes: Number(flag('minutes', 10)),
  });
  const file = resolve(flag('out', resolve(dirname(fileURLToPath(import.meta.url)), 'out', flag('empty', false) ? 'empty.json' : 'history.json')));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 1));
  const s = data['liplab.practice.v1']?.sessions ?? [];
  const trials = s.reduce((a, x) => a + x.trials.length, 0);
  console.log(`${file}\n  ${s.length} sessions, ${trials} trials${s.length ? `, ${new Date(s[0].startedAt).toLocaleDateString('ko-KR')} → ${new Date(s[s.length - 1].endedAt).toLocaleDateString('ko-KR')}` : ''}`);
}
