// 판 끝 분석(RESULT4 12-17): p8 판 끝 분석이 없던 연습·놀이의 '분석 카드' 계산. 순수 함수만 둔다(화면은 screens/nd-round-card.js).
// 카드 모양은 RESULT3 '어떤 소리가 어려웠나'(피그마 35:2·35:91)와 같다: 제목 → 줄마다 이름·막대·맞힘/전체 → 한 줄 풀이.
// 돌려주는 모양(모든 report 함수 공통): { title, rows: [{ name, jamo?, ok, n, p, val?, weak }], tip, act?: {label, href}|null } 또는 근거가 없으면 null.
//
// 규칙(MERGE-result3)
// - 첫 시도만 센다: 다시 하기·재시험으로 덮어쓴 기록은 부르는 쪽이 첫 기록만 넘긴다(firsts). 여기서도 retest:true 는 뺀다.
// - 수치는 넘겨받은 실제 기록에서만. 칭찬('고르게 잘 …')은 모든 줄이 85% 이상일 때만(통과 기준 RULE 85%와 같은 문턱).
// - 약한 줄(빨강)은 다 맞히지 못했고 가장 잘한 줄보다 낮은 줄, 최대 2개. 다음 줄과 비율이 같으면 가르지 않는다(거짓 구별 금지).
// - 말하기 계열(박자·모음·목소리 공·대화에서 내가 한 말) 문구는 '참고'로만: 판정이 아니라 앱이 잰 값이라고 말한다.
import { classRows, tipOf, jamoLabel, usable } from './sound-classes.js';
import { OK as RHY_OK } from './speak-rhythm.js';
import { was } from './screens/play-twenty-core.js';

export const GOOD = 0.85;
const MAX_ROWS = 5;
const pctOf = (ok, n) => (n ? Math.round((ok / n) * 100) : 0);
const sec = (ms) => `${(Math.round(ms / 100) / 10).toFixed(1)}초`;
const eul = (w) => { const c = String(w || '').trim().slice(-1).charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '을' : '를'; };
const ro = (w) => { const c = String(w || '').trim().slice(-1).charCodeAt(0); const f = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : 0; return f && f !== 8 ? '으로' : '로'; };
const eun = (w) => { const c = String(w || '').trim().slice(-1).charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '은' : '는'; };
const quote = (w) => `‘${w}’`;
const iga = (w) => { const c = String(w || '').trim().slice(-1).charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '이' : '가'; };

/** 줄에 p(0~1)·weak 를 붙인다. rows 는 그린 차례 그대로(정렬하지 않음 — 박자·모음은 나온 차례가 뜻이 있다) */
export function markWeak(rows, { max = 2 } = {}) {
  const list = rows.filter((r) => r && r.n > 0).map((r) => ({ ...r, p: Math.max(0, Math.min(1, r.p ?? r.ok / r.n)) }));
  if (!list.length) return [];
  const top = Math.max(...list.map((r) => r.p));
  const cand = list.filter((r) => r.p < 1 && r.p < top).sort((a, b) => a.p - b.p);
  let k = Math.min(max, cand.length);
  while (k > 0 && cand[k] && cand[k].p === cand[k - 1].p) k -= 1; // 같은 비율이 경계에 걸리면 그 비율은 모두 빼고
  const weak = new Set(cand.slice(0, k));
  return list.map((r) => ({ ...r, weak: weak.has(r) }));
}
/** 모든 줄이 85% 이상일 때만 칭찬 */
export const allGood = (rows) => rows.length > 0 && rows.every((r) => (r.p ?? r.ok / r.n) >= GOOD);
const weakest = (rows) => rows.filter((r) => r.weak).sort((a, b) => a.p - b.p)[0] || null;

/* ───────── 길이와 박자(p5-rhythm) ─────────
   firsts: 패턴마다 첫 시도 [{ p: 'SL', res: judgePattern() }] — 다시 하기 결과는 넘기지 않는다.
   줄: 짧게 낼 소리 · 길게 낼 소리(소리마다 맞은 수) · 소리 수(패턴마다). 경향: 길게를 짧게 끊었나(빨랐다)·짧게를 길게 끌었나(느렸다) */
export function rhythmReport(firsts) {
  const list = (firsts || []).filter((x) => x && x.p && x.res && Array.isArray(x.res.notes));
  if (!list.length) return null;
  const notes = list.flatMap((x) => x.res.notes);
  const S = notes.filter((n) => n.kind === 'S'); const L = notes.filter((n) => n.kind === 'L');
  const said = (arr) => arr.filter((n) => n.r !== 'miss');
  const countOk = list.filter((x) => x.res.key !== 'count').length;
  const rows = markWeak([
    S.length ? { id: 'S', name: '짧게 낼 소리', ok: S.filter((n) => n.r === 'ok').length, n: S.length } : null,
    L.length ? { id: 'L', name: '길게 낼 소리', ok: L.filter((n) => n.r === 'ok').length, n: L.length } : null,
    { id: 'count', name: '소리 수', ok: countOk, n: list.length },
  ].filter(Boolean));
  const lShort = L.filter((n) => n.r === 'short').length; const sLong = S.filter((n) => n.r === 'long').length;
  const lSaid = said(L); const sSaid = said(S);
  const avg = (arr) => arr.reduce((a, n) => a + n.ms, 0) / Math.max(1, arr.length);
  let tip;
  if (allGood(rows)) tip = '짧게·길게 모두 박자를 잘 맞췄어요(참고).';
  else if (countOk < list.length && countOk / list.length < GOOD && lShort + sLong <= list.length - countOk) {
    tip = `${list.length}번 중 ${list.length - countOk}번은 소리 수가 달랐어요. 소리 사이를 조금 더 또렷하게 끊어 봐요(참고).`;
  } else if (lShort >= sLong && lShort > 0) {
    tip = `길게 낼 소리 ${L.length}번 중 ${lShort}번을 짧게 끊었어요(빨랐어요). 길게는 평균 ${sec(avg(lSaid))}였어요. ${sec(RHY_OK.L[0])} 넘게 ‘아—’ 하고 끌어 봐요(참고).`;
  } else if (sLong > 0) {
    tip = `짧게 낼 소리 ${S.length}번 중 ${sLong}번이 길었어요(느렸어요). 짧게는 평균 ${sec(avg(sSaid))}였어요. ${sec(RHY_OK.S[1])} 안에 ‘아’ 하고 끊어 봐요(참고).`;
  } else tip = '소리 수와 길이를 한 번 더 맞춰 봐요(참고).';
  return { title: '어떤 박자가 어려웠나', rows, tip, unit: '번', mode: 'speak' };
}

/* ───────── 모음 만들기(p5-vowel) ─────────
   firsts: 모음마다 첫 시도 [{ v, key: 'ok'|'near'|'far', voiced: 소리가 잡힌 칸 수, inside: 목표 칸 안 칸 수, drift: {ㅓ: 칸 수, …} }]
   줄: 모음마다 '소리를 낸 동안 목표 칸에 머문 비율'(앱이 포먼트로 잰 값, 참고) */
export const VOWEL_CLUE = {
  ㅏ: '입을 위아래로 크게 벌려요',
  ㅣ: '입꼬리를 옆으로 당기고 혀를 앞으로 올려요',
  ㅜ: '입술을 동그랗게 앞으로 모아요',
  ㅓ: '입을 조금 벌리고 입술은 둥글게 하지 않아요',
  ㅡ: '입술을 평평하게 두고 혀를 뒤로 조금 올려요',
};
export function vowelReport(firsts) {
  const list = (firsts || []).filter((x) => x && x.v);
  if (!list.length) return null;
  const measured = list.filter((x) => x.voiced > 0);
  const rows = markWeak(list.map((x) => (x.voiced > 0
    ? { id: x.v, name: x.v, ok: x.inside, n: x.voiced, p: x.inside / x.voiced, val: `${pctOf(x.inside, x.voiced)}%`, key: x.key }
    : { id: x.v, name: x.v, ok: 0, n: 1, p: 0, val: '–', key: x.key, none: true })));
  let tip;
  if (!measured.length) tip = '소리가 잡히지 않아 잴 수 없었어요. 마이크 가까이에서 길게 내 봐요.';
  else if (allGood(rows)) tip = `${list.map((x) => x.v).join('·')} 모두 목표 칸에 오래 머물렀어요(참고).`;
  else {
    const w = weakest(rows) || [...rows].filter((r) => !r.none).sort((a, b) => a.p - b.p)[0];
    const x = list.find((y) => y.v === w.id);
    const to = Object.entries(x?.drift || {}).filter(([k]) => k !== w.id).sort((a, b) => b[1] - a[1])[0];
    const where = to && to[1] > 0 ? `${w.id}${eul(w.id)} 낼 때 점이 ${to[0]} 쪽에 자주 갔어요.` : `${w.id}${eun(w.id)} 목표 칸에 ${w.val}만 머물렀어요.`;
    tip = `${where} ${w.id}${eun(w.id)} ${VOWEL_CLUE[w.id] || '본보기 입 모양을 보며 내 봐요'}(참고).`;
  }
  return { title: '어느 모음이 어려웠나', rows, tip, mode: 'speak', pct: true };
}

/* ───────── 목소리 공(play-ball) ─────────
   st: { frames: 날아간 칸 수, inGap: 구름 사이에 있던 칸, low: 길보다 아래, high: 길보다 위, mic: 마이크로 했나, voiced: 소리 낸 칸, loudOk: 알맞은 크기 칸, loud: 큰 칸 } */
export const LOUD_BAND = [0.35, 0.75]; // 녹음 중 크기 막대의 '알맞은 띠'(RESULT2 speak-voice 와 같은 값)
export function ballReport(st) {
  if (!st || !(st.frames > 0)) return null;
  const rows = [{ id: 'gap', name: '구름 사이 길', ok: st.inGap, n: st.frames, val: `${pctOf(st.inGap, st.frames)}%` }];
  if (st.mic && st.voiced > 0) rows.push({ id: 'loud', name: '알맞은 목소리 크기', ok: st.loudOk, n: st.voiced, val: `${pctOf(st.loudOk, st.voiced)}%` });
  const marked = markWeak(rows);
  const lowP = st.low / st.frames; const highP = st.high / st.frames;
  let tip;
  if (allGood(marked)) tip = st.mic ? '공을 구름 사이 길에 오래 띄웠어요(참고).' : '공을 구름 사이 길에 오래 띄웠어요.';
  else if (!st.mic) tip = `단추로 날았어요. 공이 길보다 ${lowP >= highP ? '아래' : '위'}에 있던 때가 ${pctOf(lowP >= highP ? st.low : st.high, st.frames)}%예요. 마이크를 켜면 목소리 크기도 볼 수 있어요.`;
  else if (lowP >= highP) tip = `공이 길보다 아래에 있던 때가 ${pctOf(st.low, st.frames)}%예요. ${st.voiced && st.loud / st.voiced < 0.1 ? '목소리를 조금 더 크고 높게' : '소리를 끊지 말고 길게'} 이어서 내 봐요(참고).`;
  else tip = `공이 길보다 위에 있던 때가 ${pctOf(st.high, st.frames)}%예요. 목소리를 조금 작고 낮게 내 봐요(참고).`;
  return { title: '공이 길 안에 있었나', rows: marked, tip, mode: 'speak', pct: true };
}

/* ───────── 상황 대화(p9-done) ─────────
   turns: [{ speaker: 'me'|'other', text }], aids: { [차례]: { again: 다시 듣기 수, text: 글자 봄, lips: 입 모양 봄 } }, heard: { [차례]: 'same'|'differ'|'typed'|'picked'|'skip' }
   줄: 도움 없이 들은 줄(상대 차례), 또렷하게 들린 내 말(마이크로 말한 내 차례). 줄 목록: 도움을 쓴 줄·막힌 줄. 다음엔: 첫 막힌 줄부터 */
const AID_WORD = (a) => [a.again ? `다시 듣기 ${a.again}번` : '', a.text ? '글자 봄' : '', a.lips ? '입 모양 봄' : ''].filter(Boolean).join(' · ');
const HEARD_WORD = { differ: '다르게 들림', typed: '글로 답함', picked: '글자로 고름', skip: '넘김' };
export function talkReport(turns, aids = {}, heard = {}) {
  const list = (turns || []).map((t, i) => ({ ...t, i }));
  if (!list.length) return null;
  const them = list.filter((t) => t.speaker !== 'me'); const me = list.filter((t) => t.speaker === 'me');
  const helped = them.filter((t) => AID_WORD(aids[t.i] || {}));
  const spoke = me.filter((t) => heard[t.i] === 'same' || heard[t.i] === 'differ');
  const rows = markWeak([
    them.length ? { id: 'listen', name: '도움 없이 들은 말', ok: them.length - helped.length, n: them.length } : null,
    spoke.length ? { id: 'say', name: '앱에 그대로 들린 내 말', ok: spoke.filter((t) => heard[t.i] === 'same').length, n: spoke.length } : null,
  ].filter(Boolean));
  const lines = list.map((t) => {
    const chip = t.speaker === 'me' ? HEARD_WORD[heard[t.i]] || '' : AID_WORD(aids[t.i] || {});
    return chip ? { i: t.i, text: t.text, chip, me: t.speaker === 'me' } : null;
  }).filter(Boolean);
  const stuck = lines[0] || null;
  let tip;
  if (!stuck && allGood(rows)) tip = '도움 없이 끝까지 듣고 말했어요.';
  else if (stuck) tip = `다음엔 ${stuck.i + 1}번째 ${stuck.me ? '내 말' : '말'} ${quote(stuck.text)}부터 해 봐요.${stuck.me ? '' : ' 처음엔 글자 없이 들어 봐요.'}`;
  else tip = '한 번 더 하면 더 익숙해져요.';
  return { title: '어느 말에서 막혔나', rows, tip, lines, from: stuck ? stuck.i + 1 : 0 };
}

/* ───────── 스무고개(play-twenty) ─────────
   items: 문제마다 [{ answer, tries: 정답까지 고른 수, picks: [틀리게 고른 것], asked: [물어본 질문 id], clues: [{ id, text, yes, reply }], hint: 틀린 뒤 받은 힌트 }]
   줄: 문제마다 '몇 번 만에'(막대 = 1/고른 수). 한 줄: 첫 번에 못 맞힌 문제의 놓친 단서(묻지 않은 질문, 또는 들었던 대답) */
export function twentyReport(items) {
  const list = (items || []).filter((x) => x && x.answer && x.tries > 0);
  if (!list.length) return null;
  const rows = markWeak(list.map((x, i) => ({ id: `${i}`, name: x.answer, ok: x.tries === 1 ? 1 : 0, n: 1, p: 1 / x.tries, val: `${x.tries}번 만에` })), { max: 2 });
  const miss = list.find((x) => x.tries > 1);
  let tip;
  if (!miss) tip = `${list.length}문제 모두 한 번에 맞혔어요.`;
  else {
    const yesClue = (miss.clues || []).find((c) => c.yes && !(miss.asked || []).includes(c.id));
    const heardClue = (miss.clues || []).find((c) => c.yes && (miss.asked || []).includes(c.id));
    const pick = miss.picks?.[0];
    const first = `${quote(miss.answer)}${eul(miss.answer)} ${miss.tries}번 만에 맞혔어요${pick ? `(처음엔 ${quote(pick)})` : ''}.`;
    tip = yesClue ? `${first} ${quote(yesClue.text)}${eul(yesClue.text)} 물어보면 단서가 나와요.`
      : heardClue ? `${first} 대답 ${quote(heardClue.reply)}에 단서가 있었어요.`
        : `${first} 질문을 하나 더 하고 골라 봐요.`;
  }
  return { title: '몇 번 만에 맞혔나', rows, tip };
}

/* ───────── 수수께끼·속담(play-riddle) ─────────
   trials: [{ kind: '수수께끼'|'속담 잇기', answer, picked, ok, front? }] (한 문제 한 번만 고른다 = 첫 시도) */
export function riddleReport(trials, { textOn = true } = {}) {
  const list = (trials || []).filter((t) => t && t.answer);
  if (!list.length) return null;
  const kinds = [...new Set(list.map((t) => t.kind || '수수께끼'))];
  const rows = markWeak(kinds.map((k) => { const ts = list.filter((t) => (t.kind || '수수께끼') === k); return { id: k, name: k === '속담 잇기' ? '속담 잇기' : '수수께끼', ok: ts.filter((t) => t.ok).length, n: ts.length }; }));
  const miss = list.find((t) => !t.ok);
  let tip;
  if (!miss) tip = allGood(rows) ? `${list.length}문제를 모두 한 번에 맞혔어요.` : '';
  else if (miss.kind === '속담 잇기' && miss.front) tip = `${quote(miss.front)} 뒤에는 ${quote(miss.answer)}${iga(miss.answer)} 와요. ${miss.picked ? `${quote(miss.picked)}${ro(miss.picked)} 골랐어요.` : '고르지 않고 넘겼어요.'}`;
  else tip = `${quote(miss.answer)} 문제에서 ${miss.picked ? `${quote(miss.picked)}${eul(miss.picked)} 골랐어요.` : '고르지 않고 넘겼어요.'}${textOn ? '' : ' 문제 글 보기를 켜고 한 번 더 들어 봐요.'}`;
  return { title: '어떤 문제가 어려웠나', rows, tip };
}

/* ───────── 고르기 놀이(독화 퀴즈·리그·길 찾기·손님 응대·숨은그림) ─────────
   trials: [{ answer, picked, options, correct, group?: 줄 이름(소음 n단계·글 보며 등), retest? }]
   1) 소리 대비가 있는 문항(같은 글자 수 낱말 보기)이면 RESULT3 계열 줄(mode: lips|listen) — '어떤 소리가 어려웠나'
   2) 없으면 group 으로 묶은 줄(그 판에 맞는 분석). group 이 하나뿐이면 null(큰 숫자와 같은 정보라 카드 안 그림)
   act: 계열 카드의 가장 약한 계열이 독화면 그 틀린 낱말 입 모양 견주기 */
export function choiceReport(trials, { mode = 'lips', classes = true, groupTitle = '어디서 어려웠나', groupTip = null, single = false } = {}) {
  const list = (trials || []).filter((t) => t && t.answer && !t.retest);
  if (!list.length) return null;
  const plain = list.map((t) => ({ answer: t.answer, picked: t.picked || t.answer, options: t.options || [t.answer, t.picked].filter(Boolean), correct: !!t.correct }));
  const cls = classes ? classRows(plain, mode) : null;
  if (cls) {
    const rows = cls.rows.map((r) => ({ id: r.id, name: r.name, jamo: jamoLabel(r), ok: r.ok, n: r.n, p: r.ok / r.n, weak: r.weak }));
    let act = null;
    const w = cls.weak?.[0];
    if (w && mode === 'lips') {
      const x = w.wrong.find((m) => usable(m.answer) && usable(m.picked) && m.answer.length <= 6 && m.picked.length <= 6);
      if (x) act = { label: `${jamoLabel(w)} 입 모양 연습`, href: `#/practice/lipread/compare?a=${encodeURIComponent(x.answer)}&b=${encodeURIComponent(x.picked)}` };
    }
    return { title: '어떤 소리가 어려웠나', rows, tip: tipOf(cls, mode), act, cls: true };
  }
  const groups = [...new Set(list.map((t) => t.group).filter(Boolean))];
  if (groups.length < (single ? 1 : 2)) return null; // single: 묶음이 하나여도 그 줄과 놓친 말 한 줄은 보인다(손님 응대: 첫 소음 단계에서 끝난 판)
  const rows = markWeak(groups.map((g) => { const ts = list.filter((t) => t.group === g); return { id: g, name: g, ok: ts.filter((t) => t.correct).length, n: ts.length }; }));
  const miss = list.find((t) => !t.correct && t.picked);
  const tip = groupTip ? groupTip(rows, miss) : allGood(rows) ? '어느 쪽이든 고르게 잘 맞혔어요.' : miss ? `${quote(miss.answer)}${eul(miss.answer)} ${quote(miss.picked)}${ro(miss.picked)} 골랐어요.` : '';
  return { title: groupTitle, rows, tip, act: null };
}

/** 손님 응대: 소음 단계별 — 어느 단계부터 놓치기 시작했나 */
export function orderTip(rows, miss) {
  if (allGood(rows)) return '소음이 커져도 고르게 잘 알아들었어요.';
  const firstBad = rows.find((r) => r.p < GOOD);
  if (rows.length === 1 && firstBad) return `${firstBad.name}에서 ${firstBad.n - firstBad.ok}번 놓쳤어요.${miss ? ` ${quote(miss.answer)}${eul(miss.answer)} ${quote(miss.picked)}${ro(miss.picked)} 들었어요.` : ''}`;
  const ex = miss ? ` ${quote(miss.answer)}${eul(miss.answer)} ${quote(miss.picked)}${ro(miss.picked)} 들었어요.` : '';
  return firstBad ? `${firstBad.name}부터 놓치기 시작했어요.${ex}` : ex.trim();
}
/** 길 찾기: 안내 방향별 — 어느 방향 안내를 잘못 알아들었나 */
export function routeTip(rows, miss) {
  if (allGood(rows)) return '어느 방향 안내든 고르게 잘 찾아갔어요.';
  const w = weakest(rows);
  const ex = miss ? ` ${quote(miss.answer)} 대신 ${quote(miss.picked)}${ro(miss.picked)} 갔어요.` : '';
  return `${w ? `${w.name}${iga(w.name)} 더 어려웠어요.` : ''}${ex}`.trim();
}
/** 소리 숨은그림: 물건마다 몇 번 만에 찾았나. targets: [{ label, cue, tries, picks: [고른 물건 이름] }] (찾을 때까지 누른 수) */
export function hiddenReport(targets) {
  const list = (targets || []).filter((t) => t && t.label && t.tries > 0);
  if (!list.length) return null;
  const rows = markWeak(list.map((t) => ({ id: t.label, name: t.label, ok: t.tries === 1 ? 1 : 0, n: 1, p: 1 / t.tries, val: `${t.tries}번 만에` })));
  const miss = list.find((t) => t.tries > 1);
  const tip = !miss ? '네 가지 소리를 모두 한 번에 찾았어요.'
    : `${quote(miss.cue || miss.label)}${eul(miss.cue || miss.label)} ${miss.picks?.[0] ? `${quote(miss.picks[0])}${ro(miss.picks[0])} 먼저 골랐어요` : `${miss.tries}번 만에 찾았어요`}. 정답은 ${was(miss.label)}.`;
  return { title: '어떤 소리가 어려웠나', rows, tip };
}
