// 소리 계열 분류표와 판 끝 '어떤 소리가 어려웠나' 집계(RESULT3 12-17). 순수 함수만 둔다(화면은 screens/p8-complete.js).
//
// 근거
// - 듣기·말하기(소리 계열): 표준 발음법 제2장과 국어 음운론 교재의 자음 분류를 따른다.
//   · 소리 내는 방법: 파열·파찰의 세 갈래 — 예사소리(평음 ㄱㄷㅂㅈ) · 거센소리(격음 ㅋㅌㅍㅊ) · 된소리(경음 ㄲㄸㅃㅉㅆ),
//     갈이소리(마찰음 ㅅㅎ, ㅆ은 된소리 쪽에 둠) · 콧소리(비음 ㅁㄴㅇ) · 흐름소리(유음 ㄹ).
//     한국어 듣기에서 가장 많이 헷갈리는 것이 이 세 갈래(평음·격음·경음) 구별이라 이것을 첫째 축으로 쓴다.
//   · 소리 나는 자리: 입술(ㅂㅃㅍㅁ) · 혀끝(잇몸, ㄷㄸㅌㄴㄹㅅㅆㅈㅉㅊ) · 여린입천장(ㄱㄲㅋㅇ) · 목(ㅎ).
//     ㅂ·ㄷ·ㄱ처럼 소리 내는 방법이 모두 같은 판은 방법 축으로는 한 계열뿐이라, 그때만 자리 축으로 나눈다.
//   · 모음: 입술 모양(둥근 ㅗㅜㅛㅠ / 평순)과 혀 높이(벌린 ㅏㅑ)로 나누고, 반모음 w·ɰ가 붙는 이중모음(ㅘㅙㅚㅝㅞㅟㅢ)은 따로.
//     ㅑㅕㅛㅠ도 이중모음이지만 입 모양·소리가 바탕 모음(ㅏㅓㅗㅜ)과 같은 쪽이라 바탕 모음 계열에 둔다(지시서의 묶음 그대로).
//   · 끝소리(받침): 표준 발음법 제8~11항의 7대표음으로 모은 뒤 막히는 받침(ㄱㄷㅂ)과 울리는 받침(ㄴㅁㅇㄹ)으로 나눈다.
// - 독화(입 모양 계열, viseme): 보이는 입 모양만으로 묶는다. 영어권 viseme 연구(Fisher 1968, Owens & Blazek 1985)에서
//   가장 잘 갈리는 묶음이 '입술 닫힘(p b m)'이고, 혀끝 소리끼리·혀 뒤 소리끼리는 입으로는 거의 같아 보인다.
//   한국어 독화 viseme 연구(예: 한국어 립리딩용 viseme 분류 연구들)도 자음을 양순·치조·연구개(+성문)로, 모음을 원순·개구·평순(옆으로)으로 묶는다.
//   여기서는 입술 닫힘 ㅂㅃㅍㅁ / 혀끝 ㄷㄸㅌㄴㄹㅅㅆㅈㅉㅊ / 안쪽 ㄱㄲㅋㅇㅎ / 둥근 입 ㅗㅜㅛㅠ(+ㅘㅝㅚㅟㅙㅞ, 입술이 먼저 모임)
//   / 벌린 입 ㅏㅑㅓㅕ / 옆으로 ㅣㅡㅔㅐ(ㅖㅒㅢ). ㅐ·ㅔ는 요즘 말에서 거의 같게 소리 나고 입 모양도 같아 한데 둔다.
// - 첫소리 ㅇ은 소리가 없어(모음으로 시작) 어느 계열에도 넣지 않는다.
//
// 집계 규칙(지시서 RESULT3 2번)
// - 문항마다 정답과 내 답(틀렸을 때) 또는 다른 보기들(맞혔을 때)을 같은 글자 자리·같은 소리 자리(첫소리·모음·받침)끼리 견준다.
//   달랐던 자리의 '정답 자모'가 속한 계열에 그 문항 하나를 센다(한 문항이 같은 계열을 두 번 건드려도 한 번).
//   틀린 문항: 내 답과 달랐던 자리만 → 그 계열 틀림. 맞힌 문항: 보기들과 달랐던 자리(이 문항이 가린 소리) → 그 계열 맞음.
//   지시서는 '맞힌 문항은 그 문항이 가진 계열 모두'라고 했지만, 그러면 ㅅ·ㅈ 판에서 묻지도 않은 모음 ㅏ가 늘 8/8로 보여
//   가려 들은 소리처럼 읽힌다. 그래서 보기와 견줄 수 있으면 '가린 자리'만 세고, 견줄 보기가 없을 때만 모든 계열을 센다(보고서에 적음).
// - 빼는 문항: 한글이 아닌 글자(숫자·영문)가 든 것, 7글자 넘는 것(문장 — 글자 자리로 견줄 수 없음), 글자 수가 다른 답(자리 대응 불가),
//   재시험(retest:true, LISTENHINT ③ 다시) 문항 — 첫 시도만 센다(QADATA 검수),
//   그리고 부르는 쪽이 넘긴 exclude(생활 소리·소리 알아차리기·숫자 듣기 같은 판)에 걸린 것.
// - 문항 1개뿐인 계열은 뺀다. 남은 계열이 2개 이상일 때만 카드를 보인다.

import { split } from './speak-feedback.js';

/* ───────── 계열 ───────── */
// members: 어느 소리 자리(0 첫소리, 1 모음, 2 받침 대표음)의 어떤 자모가 이 계열인지
export const LISTEN_MANNER = [
  { id: 'lax', name: '예사소리', slot: 0, members: 'ㄱㄷㅂㅈ' },
  { id: 'asp', name: '거센소리', slot: 0, members: 'ㅋㅌㅍㅊ' },
  { id: 'tense', name: '된소리', slot: 0, members: 'ㄲㄸㅃㅉㅆ' },
  { id: 'fric', name: '갈이소리', slot: 0, members: 'ㅅㅎ' },
  { id: 'nasal', name: '콧소리', slot: 0, members: 'ㅁㄴ' },
  { id: 'liquid', name: '흐름소리', slot: 0, members: 'ㄹ' },
];
export const LISTEN_PLACE = [
  { id: 'labial', name: '입술 소리', slot: 0, members: 'ㅂㅃㅍㅁ' },
  { id: 'alveolar', name: '혀끝 소리', slot: 0, members: 'ㄷㄸㅌㄴㄹㅅㅆㅈㅉㅊ' },
  { id: 'velar', name: '혀 뒤 소리', slot: 0, members: 'ㄱㄲㅋ' },
  { id: 'glottal', name: '목 소리', slot: 0, members: 'ㅎ' },
];
export const LISTEN_VOWEL = [
  { id: 'round', name: '둥근 모음', slot: 1, members: 'ㅗㅜㅛㅠ' },
  { id: 'open', name: '벌린 모음', slot: 1, members: 'ㅏㅑ' },
  { id: 'flat', name: '평순 모음', slot: 1, members: 'ㅓㅕㅡㅣㅐㅒㅔㅖ' },
  { id: 'diph', name: '이중모음', slot: 1, members: 'ㅘㅙㅚㅝㅞㅟㅢ' },
];
export const LISTEN_CODA = [
  { id: 'coda-stop', name: '막히는 받침', slot: 2, members: 'ㄱㄷㅂ' },
  { id: 'coda-son', name: '울리는 받침', slot: 2, members: 'ㄴㅁㅇㄹ' },
];
export const LIPS = [
  { id: 'v-closed', name: '입술 닫는 소리', slot: 0, members: 'ㅂㅃㅍㅁ' },
  { id: 'v-tip', name: '혀끝 소리', slot: 0, members: 'ㄷㄸㅌㄴㄹㅅㅆㅈㅉㅊ' },
  { id: 'v-back', name: '안쪽 소리', slot: 0, members: 'ㄱㄲㅋㅇㅎ' },
  { id: 'v-round', name: '둥근 입 모음', slot: 1, members: 'ㅗㅜㅛㅠㅘㅙㅚㅝㅞㅟ' },
  { id: 'v-open', name: '벌린 입 모음', slot: 1, members: 'ㅏㅑㅓㅕ' },
  { id: 'v-spread', name: '옆으로 당긴 입 모음', slot: 1, members: 'ㅣㅡㅔㅖㅐㅒㅢ' },
];
// 독화에서 받침은 같은 입 모양 계열(첫소리 표)로 본다: 받침 ㅂ·ㅁ은 입술이 닫히고, ㅇ은 안쪽
const LIPS_CODA = { 2: 0 };

/** 축: 듣기·말하기는 소리 내는 방법 먼저, 한 계열뿐이면 자리. 독화는 입 모양 하나 */
export const AXES = {
  listen: [[...LISTEN_MANNER, ...LISTEN_VOWEL, ...LISTEN_CODA], [...LISTEN_PLACE, ...LISTEN_VOWEL, ...LISTEN_CODA]],
  lips: [LIPS],
};
AXES.speak = AXES.listen;
AXES.review = AXES.listen;

/* 받침 → 7대표음(표준 발음법 제8~11항, 겹받침은 흔한 쪽) */
const CODA_REP = {
  ㄱ: 'ㄱ', ㄲ: 'ㄱ', ㅋ: 'ㄱ', ㄳ: 'ㄱ', ㄺ: 'ㄱ',
  ㄷ: 'ㄷ', ㅅ: 'ㄷ', ㅆ: 'ㄷ', ㅈ: 'ㄷ', ㅊ: 'ㄷ', ㅌ: 'ㄷ', ㅎ: 'ㄷ',
  ㅂ: 'ㅂ', ㅍ: 'ㅂ', ㅄ: 'ㅂ', ㄿ: 'ㅂ',
  ㄴ: 'ㄴ', ㄵ: 'ㄴ', ㄶ: 'ㄴ', ㄹ: 'ㄹ', ㄼ: 'ㄹ', ㄽ: 'ㄹ', ㄾ: 'ㄹ', ㅀ: 'ㄹ', ㅁ: 'ㅁ', ㄻ: 'ㅁ', ㅇ: 'ㅇ',
};
export const codaRep = (j) => CODA_REP[j] || '';

/** 한 자리의 자모가 속한 계열(그 축에서). 첫소리 ㅇ·빈 받침은 null */
export function classOf(slot, jamo, axis) {
  if (!jamo) return null;
  let j = jamo; let s = slot;
  if (slot === 0 && jamo === 'ㅇ') return null;
  if (slot === 2) { j = codaRep(jamo); if (!j) return null; }
  const isLips = axis === LIPS || axis.some((c) => c.id.startsWith('v-'));
  if (isLips && slot === 2) s = LIPS_CODA[2];
  return axis.find((c) => c.slot === s && c.members.includes(j)) || null;
}

/* ───────── 문항 ───────── */
const HANGUL_ONLY = /^[가-힣]+$/;
const MAX_SYL = 7;
const clean = (w) => String(w || '').replace(/\s+/g, '');
/** 자모로 견줄 수 있는 낱말인가: 한글만(띄어쓰기는 뺌), 7글자 이하 */
export function usable(w) { const s = clean(w); return s.length > 0 && s.length <= MAX_SYL && HANGUL_ONLY.test(s); }

/** 두 낱말을 글자 자리·소리 자리끼리 견줘, a 쪽이 다른 자리들 [{slot, jamo, syl}]. 글자 수가 다르거나 못 견주면 null */
export function diffSpots(a, b) {
  const A = [...clean(a)]; const B = [...clean(b)];
  if (!A.length || A.length !== B.length) return null;
  const out = [];
  for (let i = 0; i < A.length; i += 1) {
    if (A[i] === B[i]) continue;
    const x = split(A[i]); const y = split(B[i]);
    if (!x || !y) return null;
    for (let k = 0; k < 3; k += 1) if (x[k] !== y[k]) out.push({ slot: k, jamo: x[k], syl: i });
  }
  return out;
}
/** 낱말이 가진 모든 자리 [{slot, jamo, syl}] */
export function allSpots(w) {
  const out = [];
  [...clean(w)].forEach((ch, i) => { const x = split(ch); if (x) x.forEach((j, k) => { if (j) out.push({ slot: k, jamo: j, syl: i }); }); });
  return out;
}

/**
 * 한 문항이 건드린 계열들. {ids:Set, ok, spots:[{cls, jamo}]} | null(못 셈)
 * trial: {answer, picked, options, correct}
 */
export function trialClasses(trial, axis) {
  if (!trial || !usable(trial.answer)) return null;
  const ok = !!trial.correct || trial.picked === trial.answer;
  let spots;
  if (!ok) {
    if (!usable(trial.picked)) return null;
    spots = diffSpots(trial.answer, trial.picked);
    if (!spots) return null; // 글자 수가 다른 답: 어느 소리를 헷갈렸는지 자리로 말할 수 없다
  } else {
    const others = (trial.options || []).filter((o) => o !== trial.answer && usable(o));
    const per = others.map((o) => diffSpots(trial.answer, o)).filter(Boolean);
    spots = per.length ? per.flat() : allSpots(trial.answer); // 견줄 보기가 없을 때만 모든 자리
  }
  const ids = new Map();
  spots.forEach((sp) => { const c = classOf(sp.slot, sp.jamo, axis); if (c && !ids.has(c.id)) ids.set(c.id, { cls: c, jamo: sp.slot === 2 ? codaRep(sp.jamo) : sp.jamo }); else if (c) { const cur = ids.get(c.id); const j = sp.slot === 2 ? codaRep(sp.jamo) : sp.jamo; if (!cur.more) cur.more = []; if (j !== cur.jamo && !cur.more.includes(j)) cur.more.push(j); } });
  if (!ids.size) return null;
  return { ok, hits: [...ids.values()] };
}

/* ───────── 집계 ───────── */
const MAX_ROWS = 5;
const SHOW_JAMO = 3;
/** 계열별 맞힘/전체. exclude(trial)=true 면 뺀다. 돌려줌: [{id, name, slot, n, ok, pct, jamo:[보인 자모], wrong:[{answer, picked}]}] 정답률 낮은 순 */
export function tally(trials, axis, { exclude = () => false } = {}) {
  const m = new Map();
  (trials || []).forEach((t) => {
    if (!t || t.retest || exclude(t)) return; // 재시험(LISTENHINT ③ 다시, retest:true)은 첫 시도가 아니라서 뺀다(QADATA)
    const r = trialClasses(t, axis); if (!r) return;
    r.hits.forEach(({ cls, jamo, more }) => {
      const row = m.get(cls.id) || { id: cls.id, name: cls.name, slot: cls.slot, n: 0, ok: 0, jamo: [], wrong: [], order: m.size };
      row.n += 1; if (r.ok) row.ok += 1;
      // 보일 자모: 틀린 자모를 앞에(둥근 입 모음 ㅜ·ㅠ), 맞힌 문항의 자모는 뒤에
      const js = [jamo, ...(more || [])].filter(Boolean);
      if (!r.ok) { row.miss = row.miss || []; js.forEach((j) => { if (!row.miss.includes(j)) row.miss.push(j); }); row.wrong.push({ answer: t.answer, picked: t.picked, jamo }); }
      js.forEach((j) => { if (!row.jamo.includes(j)) row.jamo.push(j); });
      m.set(cls.id, row);
    });
  });
  return [...m.values()].map(({ miss = [], ...r }) => ({ ...r, jamo: [...miss, ...r.jamo.filter((j) => !miss.includes(j))], nmiss: miss.length, pct: Math.round((r.ok / r.n) * 100) }));
}
const byWeak = (x, y) => x.pct - y.pct || y.n - x.n || x.order - y.order;

/**
 * 판 끝 계열 카드에 쓸 줄들. mode: listen|lips|review|speak(speak 은 speakRows).
 * 축마다 세어 보고, 2문항 이상인 계열이 2개 이상 나오는 첫 축을 쓴다. 없으면 null(카드 숨김).
 * 돌려줌 {axis:0|1, rows:[...{weak}], weak:[row]} — rows 는 약한 순, 최대 5줄. 약한 계열 = 다 맞히지 못한 줄 중 낮은 쪽 최대 2개
 */
export function classRows(trials, mode = 'listen', { exclude, minEach = 2 } = {}) {
  const axes = AXES[mode] || AXES.listen;
  for (let a = 0; a < axes.length; a += 1) {
    const rows = tally(trials, axes[a], { exclude }).filter((r) => r.n >= minEach);
    if (rows.length >= 2) return finish(rows, a);
  }
  return null;
}
function finish(rows, axis) {
  const sorted = [...rows].sort(byWeak).slice(0, MAX_ROWS);
  const top = Math.max(...sorted.map((r) => r.pct));
  // 약한 계열: 다 맞히지 못했고, 가장 잘한 계열보다 낮은 것(모두 같은 비율이면 가려 말할 수 없으니 표시 안 함)
  // 다음 줄과 비율이 같으면 그 줄은 빨강으로 가르지 않는다(같은 1/2 인데 하나만 빨강이면 거짓 구별)
  const cand = sorted.filter((r) => r.ok < r.n && r.pct < top);
  let k = Math.min(2, cand.length);
  while (k > 0 && sorted[k] && sorted[k].pct === sorted[k - 1].pct) k -= 1;
  const weak = sorted.slice(0, k);
  const ids = new Set(weak.map((r) => r.id));
  // 약한 계열은 틀린 자모만(둥근 입 모음 ㅜ·ㅠ), 나머지는 이번 판에 나온 자모 최대 3개
  const cut = (r, w) => r.jamo.slice(0, w && r.nmiss ? Math.min(r.nmiss, SHOW_JAMO) : SHOW_JAMO);
  return { axis, rows: sorted.map((r) => ({ ...r, jamo: cut(r, ids.has(r.id)), weak: ids.has(r.id) })), weak: weak.map((r) => ({ ...r, jamo: cut(r, true), weak: true })) };
}

/**
 * 말하기: 문장들에서 채점기가 짚은 소리(recheck token 'o:ㅊ'·'n:ㅓ'·'c:ㄴ')의 계열.
 * says: [{text, tok?, alt?, scored}] — scored(참고 결과가 나온 문장)만 센다. 한 문장이 가진 계열마다 1, 짚힌 계열이면 틀림.
 * 짚힌 소리가 하나도 없으면 null(근거 없는 카드 금지 — 채점기는 확실할 때만 글자를 짚어, 없다고 잘 말한 것이 아니다)
 */
export function speakRows(says, { minEach = 2 } = {}) {
  const list = (says || []).filter((s) => s && s.scored && typeof s.text === 'string');
  if (!list.some((s) => s.tok)) return null;
  const axes = AXES.speak;
  for (let a = 0; a < axes.length; a += 1) {
    const axis = axes[a];
    const m = new Map();
    list.forEach((s, si) => {
      const has = new Map();
      allSpots(s.text).forEach((sp) => { const c = classOf(sp.slot, sp.jamo, axis); if (c && !has.has(c.id)) has.set(c.id, c); });
      let hit = null;
      if (typeof s.tok === 'string' && s.tok.includes(':')) {
        const [k, j] = s.tok.split(':'); const slot = { o: 0, n: 1, c: 2 }[k];
        hit = slot == null ? null : classOf(slot, j, axis);
        if (hit) has.set(hit.id, hit);
      }
      has.forEach((c) => {
        const row = m.get(c.id) || { id: c.id, name: c.name, slot: c.slot, n: 0, ok: 0, jamo: [], wrong: [], order: si * 100 + m.size };
        row.n += 1;
        if (hit && hit.id === c.id) {
          const j = s.tok.split(':')[1]; const jj = c.slot === 2 ? codaRep(j) || j : j;
          if (!row.jamo.includes(jj)) row.jamo.unshift(jj);
          row.wrong.push({ text: s.text, re: s.re || '', jamo: jj, alt: s.alt || '' });
        } else row.ok += 1;
        m.set(c.id, row);
      });
    });
    // 짚힌 계열 + 많이 나온 계열로 최대 4줄(문장마다 거의 모든 계열이 들어 있어 줄이 너무 많아진다)
    const all = [...m.values()].filter((r) => r.n >= minEach).map((r) => ({ ...r, pct: Math.round((r.ok / r.n) * 100) }));
    const hitRows = all.filter((r) => r.ok < r.n);
    if (!hitRows.length) continue;
    const others = all.filter((r) => r.ok === r.n).sort((x, y) => y.n - x.n || x.order - y.order).slice(0, Math.max(0, 4 - hitRows.length));
    const rows = [...hitRows, ...others].map((r) => (r.jamo.length ? r : { ...r, jamo: exampleJamo(r.id, axis) }));
    if (rows.length >= 2) return finish(rows, a);
  }
  return null;
}
const exampleJamo = (id, axis) => { const c = axis.find((x) => x.id === id); return c ? [...c.members].slice(0, 2) : []; };

/* ───────── 한 줄 풀이(tip) ───────── */
// 계열을 알아보는 단서 한 문장. 듣기는 소리 단서, 독화는 입 모양 단서, 말하기는 발음 단서. 수치는 넣지 않는다
export const CLUE = {
  listen: {
    lax: 'ㄱ·ㄷ·ㅂ·ㅈ은 바람이 약하고 힘이 덜 들어가 부드럽게 시작해요.',
    asp: 'ㅋ·ㅌ·ㅍ·ㅊ은 첫소리 뒤에 ‘흐’ 하는 바람 소리가 붙어 들려요.',
    tense: 'ㄲ·ㄸ·ㅃ·ㅉ·ㅆ은 바람 없이 짧고 단단하게 터져 들려요.',
    fric: 'ㅅ·ㅎ은 막혔다 터지지 않고 ‘스—’, ‘흐—’ 하는 바람이 이어서 새어 나와요.',
    nasal: 'ㅁ·ㄴ은 코로 울려 나와 ‘음—’ 하고 부드럽게 이어져 들려요.',
    liquid: 'ㄹ은 혀끝이 한 번 가볍게 튀어 굴러가듯 짧게 들려요.',
    labial: 'ㅂ·ㅍ·ㅁ은 입술에서 나는 소리라 혀끝 소리보다 낮고 묵직하게 들려요.',
    alveolar: 'ㄷ·ㅌ·ㄴ·ㅅ은 혀끝에서 나서 소리가 또렷하고 높은 쪽으로 들려요.',
    velar: 'ㄱ·ㅋ은 혀 뒤쪽에서 나서 소리가 가운데 높이에 모여 들려요.',
    glottal: 'ㅎ은 목에서 바람만 새어 나와 아주 약하게 들려요.',
    round: 'ㅗ·ㅜ는 입술을 모아 소리가 어둡고 낮게 울려요.',
    open: 'ㅏ는 입을 크게 벌려 소리가 크고 밝게 퍼져요.',
    flat: 'ㅣ·ㅔ는 가늘고 밝게, ㅓ·ㅡ는 그보다 어둡게 들려요.',
    diph: '이중모음은 소리가 중간에 한 번 바뀌어요. 처음과 끝을 나눠 들어 봐요.',
    'coda-stop': '받침 ㄱ·ㄷ·ㅂ은 소리가 막히며 뚝 끊겨요.',
    'coda-son': '받침 ㄴ·ㅁ·ㅇ·ㄹ은 끊기지 않고 끝에서 울려요.',
  },
  lips: {
    'v-closed': 'ㅂ·ㅁ·ㅍ은 소리 나기 전에 입술이 꼭 닫혔다 열려요.',
    'v-tip': 'ㄷ·ㅅ·ㅈ·ㄴ은 입술이 닫히지 않고 이 사이로 혀끝이 살짝 보여요.',
    'v-back': 'ㄱ·ㅋ·ㅎ은 입 안쪽에서 나서 입술이 거의 그대로예요. 턱만 살짝 움직여요.',
    'v-round': 'ㅗ·ㅜ는 입술이 앞으로 동그랗게 모여요. ㅜ가 ㅗ보다 더 작게 모여요.',
    'v-open': 'ㅏ·ㅓ는 턱이 크게 내려가요. ㅏ가 ㅓ보다 입이 더 크게 벌어져요.',
    'v-spread': 'ㅣ·ㅡ·ㅔ는 입꼬리가 옆으로 당겨지고 입은 조금만 벌어져요.',
  },
  speak: {
    lax: '예사소리는 바람을 세게 내보내지 말고 부드럽게 시작해요.',
    asp: '거센소리는 첫소리에 ‘흐’ 하는 바람을 세게 실어 보내요.',
    tense: '된소리는 목에 힘을 주고 바람 없이 짧고 단단하게 내요.',
    fric: 'ㅅ은 혀끝을 윗잇몸 가까이 두고 바람을 길게 새어 보내요.',
    nasal: 'ㅁ·ㄴ은 코로 소리를 울려 보내요. 코에 손을 대면 떨림이 느껴져요.',
    liquid: 'ㄹ은 혀끝으로 윗잇몸을 한 번 가볍게 튕겨요.',
    labial: 'ㅂ·ㅍ·ㅁ은 두 입술을 꼭 붙였다가 떼며 내요.',
    alveolar: 'ㄷ·ㅌ·ㄴ은 혀끝을 윗잇몸에 대었다가 떼며 내요.',
    velar: 'ㄱ·ㅋ은 혀 뒤쪽을 입천장 안쪽에 붙였다가 떼며 내요.',
    glottal: 'ㅎ은 목을 열고 바람을 가볍게 내보내요.',
    round: 'ㅗ·ㅜ는 입술을 앞으로 동그랗게 모아 내요.',
    open: 'ㅏ는 턱을 크게 내려 입을 벌려 내요.',
    flat: 'ㅣ·ㅡ는 입꼬리를 옆으로 당기고, ㅓ는 턱을 살짝만 내려요.',
    diph: '이중모음은 처음 입 모양에서 끝 입 모양으로 미끄러지듯 옮겨 가요.',
    'coda-stop': '받침 ㄱ·ㄷ·ㅂ은 터뜨리지 말고 그 자리에서 막아 끝내요.',
    'coda-son': '받침 ㄴ·ㅁ·ㅇ·ㄹ은 짧게 끊지 말고 조금 울려 끝내요.',
  },
};
CLUE.review = CLUE.listen;

/** 조사: 낱말 끝 글자 받침 유무 */
const lastJong = (w) => { const s = clean(w); const j = split(s[s.length - 1]); return j ? j[2] : null; };
const eul = (w) => (lastJong(w) ? '을' : '를');
const ro = (w) => { const f = lastJong(w); return f && f !== 'ㄹ' ? '으로' : '로'; };
const eun = (jamoList) => { const last = jamoList[jamoList.length - 1] || ''; return 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'.includes(last) ? '는' : '은'; };
export const jamoLabel = (row) => (row?.jamo || []).join('·');

/**
 * 한 줄 풀이: 가장 약한 계열의 실제 틀린 예 + 그 계열 단서(+ 지난 7일 한 줄). 약한 계열이 없으면 잘한 것 한 줄
 * mode: listen|review|lips|speak, trend: trendLine() 이 돌려준 문장 또는 ''
 */
const TIMES = ['', '한 번', '두 번', '세 번', '네 번', '다섯 번'];
const times = (k) => TIMES[k] || `${k}번`;
/** 줄마다 틀린 횟수: 'ㅅ·ㅈ 모두 한 번씩 헷갈렸어요.' / 'ㅜ·ㅠ 네 번, ㅂ·ㅁ 두 번 헷갈렸어요.' 이름은 보인 자모(없으면 계열 이름) */
export function missLine(rows) {
  const list = (rows || []).filter((r) => r.n > r.ok).slice(0, 3).map((r) => ({ label: jamoLabel(r) || r.name, k: r.n - r.ok }));
  if (!list.length) return '';
  if (list.length === 1) return `${list[0].label} ${times(list[0].k)} 헷갈렸어요.`;
  if (list.every((x) => x.k === list[0].k)) return `${list.map((x) => x.label).join('·')} 모두 ${times(list[0].k)}씩 헷갈렸어요.`;
  return `${list.map((x) => `${x.label} ${times(x.k)}`).join(', ')} 헷갈렸어요.`;
}
export function tipOf(res, mode = 'listen', trend = '') {
  if (!res?.rows?.length) return '';
  const verb = mode === 'lips' ? '봤어요' : '들었어요';
  const w = res.weak[0];
  const tail = trend ? ` ${trend}` : '';
  if (!w) {
    const best = res.rows.map((r) => r.name).slice(0, 2).join('·');
    if (mode === 'speak') return `앱이 짚은 소리가 고르게 나뉘었어요.${tail}`;
    // 약한 계열이 없는 건 '모두 같은 비율'이라서일 수도 있다(0/4·0/2·0/2). 모든 계열이 85% 이상일 때만 칭찬하고,
    // 아니면 고르게 어려웠다고 말한다(1/8 판에 '고르게 잘 봤어요'가 나오던 것, MERGE 12-17)
    if (res.rows.every((r) => r.pct >= 85)) return `${best}까지 고르게 잘 ${verb}.${tail}`;
    // 85% 아래인데 약한 계열을 가를 수 없을 때(3/4·3/4, 0/4·0/2): 사실대로 틀린 횟수로 말한다(MERGE-fixb 12-17)
    return `${missLine(res.rows)}${tail}`;
  }
  const clue = (CLUE[mode] || CLUE.listen)[w.id] || '';
  let ex = '';
  if (mode === 'speak') ex = w.wrong[0]?.re || '';
  else {
    // 같은 정답을 여러 번 틀렸으면 내 답을 모아서: '우유를 오이·여우로 봤어요.'
    const first = w.wrong[0];
    if (first) {
      const picks = [...new Set(w.wrong.filter((x) => x.answer === first.answer).map((x) => x.picked))].slice(0, 2);
      ex = `${first.answer}${eul(first.answer)} ${picks.join('·')}${ro(picks[picks.length - 1])} ${verb}.`;
    }
  }
  return [ex, clue].filter(Boolean).join(' ') + tail;
}

/* ───────── 지난 7일 ───────── */
const HIST_MIN = 6; // 계열당 6문항 이상일 때만 견준다
/**
 * 지금 판의 줄들과 지난 7일 기록(같은 축으로 센 tally 결과)을 견준 한 줄. 기록이 모자라면 ''
 * - 가장 약한 계열이 지난 7일에도 70% 아래 → '…는 지난 7일에도 자주 헷갈렸어요.'
 * - 어떤 계열이 지난 7일보다 20%p 넘게 올랐으면 → '…는 지난 7일보다 잘 들었어요.'
 */
export function trendLine(res, histRows, mode = 'listen') {
  if (!res?.rows?.length || !histRows?.length) return '';
  const H = new Map(histRows.filter((r) => r.n >= HIST_MIN).map((r) => [r.id, r]));
  const name = (r) => `${jamoLabel(r) || r.name}${eun(r.jamo || [])}`;
  const w = res.weak[0];
  if (w && H.has(w.id) && H.get(w.id).pct < 70 && w.pct < 70) return `${name(w)} 지난 7일에도 자주 헷갈렸어요.`;
  const verb = mode === 'lips' ? '봤어요' : mode === 'speak' ? '말했어요' : '들었어요';
  const up = res.rows.filter((r) => H.has(r.id) && r.pct - H.get(r.id).pct > 20).sort((x, y) => (y.pct - H.get(y.id).pct) - (x.pct - H.get(x.id).pct))[0];
  if (up) return `${name(up)} 지난 7일보다 잘 ${verb}.`;
  return '';
}

/* ───────── 약한 계열 연습할 곳 ───────── */
/**
 * 듣기 짝 목록(listen-stages.json pairs)에서 약한 계열을 연습할 짝 하나. 짝의 set 이 자모(ㅅ·ㅈ)인 것만 본다.
 * 틀린 정답 자모와 내 답 자모를 둘 다 가진 짝 > 정답 자모를 가진 짝 > 같은 계열 자모를 가진 짝. 없으면 null
 */
export function pickPair(pairs, row, { picked = [], axis = null } = {}) {
  if (!row) return null;
  const want = row.wrong?.map((x) => x.jamo).filter(Boolean) || row.jamo || [];
  const cls = axis ? axis.find((c) => c.id === row.id) : null;
  let best = null; let bestScore = 0;
  (pairs || []).forEach((p) => {
    const set = (p.set || []).filter((x) => /^[ㄱ-ㅣ]$/.test(x));
    if (set.length < 2 || p.ready === false) return;
    let s = 0;
    if (want.some((j) => set.includes(j))) s = 2;
    if (s && picked.some((j) => set.includes(j) && !want.includes(j))) s = 3;
    if (!s && cls && set.some((j) => cls.members.includes(j))) s = 1;
    if (s > bestScore) { best = p; bestScore = s; }
  });
  return best;
}
/** 내 답 쪽 자모(약한 계열의 틀린 문항에서, 정답과 달랐던 자리) */
export function pickedJamo(row) {
  const out = [];
  (row?.wrong || []).forEach((x) => {
    if (!x.picked) return;
    (diffSpots(x.picked, x.answer) || []).forEach((sp) => { const j = sp.slot === 2 ? codaRep(sp.jamo) : sp.jamo; if (!out.includes(j)) out.push(j); });
  });
  return out;
}
