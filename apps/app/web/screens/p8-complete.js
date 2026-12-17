// P8 · 연습 완료 (피그마 '연습' 페이지, 가. 헷갈린 소리를 바로 비교해 듣기)
// 왼쪽(위): 맞힌 개수와 문제마다 막대 하나 / 오른쪽(아래): 헷갈린 것 목록 · 한 번 더 하기 · 나가기
// 듣기·복습·독화는 판 끝 분석(RESULT2): '9 / 12 지난번 7개' · 헷갈린 짝(방향) · 소리 자리별 % · 코치 한 줄 · [나가기][다음 추천 하나]
// 숫자와 목록은 방금 마친 회차(learn-store)에서 온다. 마친 회차가 없을 때(주소로 바로 열었을 때)만 피그마의 예시를 보여 준다.
import { nDone, nBars, nIcon, nEmpty, nButton, nQuit, nMissRows, esc } from '../nd.js';
import { currentSession, finishSession, pastSessions, attemptsSince } from '../learn-store.js';
import { AXES, classRows, tally, tipOf, trendLine, pickPair, pickedJamo, jamoLabel, usable } from '../sound-classes.js';
import { confusions, slotStats, sessionKey, lastOk, coachOf, eulo, firstTries } from '../result-stats.js';
import { stageOfUnit, stageHref } from '../curriculum.js';
import STAGES from '../data/listen-stages.json' with { type: 'json' };
import { haptic, countUp } from '../motion.js';
import { stop as stopTts, preload } from '../tts-play.js';
import { playSteps, sayStep } from './p7-review.js';
import { severeStep, startHref } from '../learner.js';
import { isExhibit } from '../exhibit.js';
import { mountExtras } from './p8-extras.js';
import { mountDoneFeedback } from '../feedback-ui.js';
import { roundSummary, lastAvg, deltaText, weakPractice, hitsLine } from '../speak-quant.js';
import { BOARDS } from '../speak-words.js';

export const nd = true;

/** 이번에 말한 문장들. 말하기 화면(p5)이 채우고 여기서 읽는다. {text, url, score, band, tok, alt, voice} */
export const speakLog = [];
/** 이번 말하기 판의 열쇠(SPEAKQ '지난번 같은 판 대비'): 'speak:sent'(문장 읽기) | 'speak:<낱말 판 id>'. p5 가 채운다 */
export const speakRound = { key: '' };
export const BAND_LABEL = { low: '조금 달라요', mid: '꽤 비슷해요', high: '아주 가까워요' };

const KINDS = { listen: 'listen', lipread: 'lips', 'lipread-sentence': 'lips', speak: 'speak', situation: 'talk', review: 'review' };
const AGAIN = { 'lipread-sentence': '#/practice/lipread/sentence' }; // 같은 유형 안에서 다른 단계로 왔을 때 '한 번 더 하기' 주소
const COPY = {
  listen: { title: '끝까지 들었어요!', did: '들었어요', side: '헷갈린 소리', none: '헷갈린 소리가 없어요', again: '#/practice/listen' },
  review: { title: '끝까지 들었어요!', did: '들었어요', side: '헷갈린 소리', none: '헷갈린 소리가 없어요', again: '#/practice/review?go=1' },
  lips: { title: '끝까지 봤어요!', did: '봤어요', side: '헷갈린 입 모양', none: '헷갈린 입 모양이 없어요', again: '#/practice/lipread' },
  speak: { title: '끝까지 말했어요!', did: '말했어요', side: '말한 문장', none: '', again: '#/practice/speak' },
  talk: { title: '끝까지 말했어요!', did: '말했어요', side: '', none: '', again: '#/practice/stages?t=talk' },
};
const bars = (n, miss = []) => Array.from({ length: n }, (_, i) => !miss.includes(i));
// 피그마 화면에 있는 예시
const EXAMPLE = {
  listen: { oks: bars(10, [1, 7]), pairs: [['소', '조'], ['시', '지']] },
  review: { oks: bars(10, [1, 7]), pairs: [['소', '조'], ['시', '지']] },
  lips: { oks: bars(8, [2]), pairs: [['우유', '오이']], misses: [{ answer: '우유', picked: '오이' }] },
  speak: { oks: bars(6), says: [{ text: '다시 한번 말해 주시겠어요?', score: 79 }, { text: '천천히 말씀해 주세요', score: 82 }] },
  talk: { oks: bars(6) },
};
const MAX_ROWS = 3;

/* 방금 마친 회차를 화면에서 쓸 모양으로. 새로고침해도 같은 결과가 보이게 이 탭에만 잠깐 적어 둔다 */
const KEEP = 'liplab.nd.done';
function keep(v) { try { sessionStorage.setItem(KEEP, JSON.stringify(v)); } catch { /* 못 적어도 이번 화면은 그대로 */ } return v; }
function kept(kind) {
  try { const v = JSON.parse(sessionStorage.getItem(KEEP) || 'null'); return v && v.kind === kind && Date.now() - v.at < 600000 ? v : null; } catch { return null; }
}
function pairsOf(trials) {
  const seen = new Set(); const out = [];
  trials.filter((t) => !t.correct && t.picked && t.picked !== t.answer).forEach((t) => {
    const pair = t.options.filter((o) => o === t.answer || o === t.picked);
    const key = [...pair].sort().join('|');
    if (pair.length === 2 && !seen.has(key)) { seen.add(key); out.push(pair); }
  });
  return out.slice(0, MAX_ROWS);
}
const RANK = { low: 0, mid: 1, high: 2 };
/** 말한 문장 모두(한 판 4문장): 앱이 글자를 짚은 문장, 참고 점수가 낮은 문장 먼저. 점수가 없으면 말한 차례대로.
    re: 말하기 화면이 남긴 '앱에는 ‘천’의 첫소리 ㅊ이 ㅈ처럼 들렸어요' 한 줄(FEEDAUD) */
function saysOf(log) {
  const v = (x) => (x.re ? -1 : typeof x.score === 'number' ? x.score / 50 : RANK[x.band] ?? 9);
  return log.map((x, i) => ({ x, i })).sort((a, b) => v(a.x) - v(b.x) || a.i - b.i).slice(0, 6)
    .map(({ x }) => ({ text: x.text, score: x.score, band: x.band, re: x.re || '', tok: x.tok || '', alt: x.alt || '' }));
}
function result(want, from = '') {
  const cur = currentSession();
  // 듣기 ③ 소리만 다시(LISTENHINT logRetest)는 cur.trials 에 retest:true 로 한 줄 더 쌓인다(서버 연습 기록용).
  // 판 끝 숫자·헷갈린 짝·자리별 비율은 첫 시도만 세야 문항 수(n)와 맞으므로 여기서 뺀다
  const live = cur && cur.n > 0 ? { kind: cur.kind, n: cur.n, ok: cur.ok, trials: firstTries(cur.trials), sid: cur.sid } : null;
  if (live && live.kind !== 'speak') cur.key = keyOf(live.trials, from); // 회차 기록에 같은 판 열쇠를 같이 남긴다(다음 판의 '지난번')
  // 말하기 정량 요약(SPEAKQ): 회차 기록에 같은 판 열쇠와 평균 점수를 남긴다(다음 판의 '지난번보다 +N점')
  const q = live?.kind === 'speak' ? roundSummary(speakLog.map((x) => ({ text: x.text, score: typeof x.score === 'number' ? x.score : null, tok: x.tok || '', alt: x.alt || '', hold: !!x.hold, voice: x.voice || {} }))) : null;
  if (q && speakRound.key) { cur.key = speakRound.key; if (q.avg != null) cur.avg = q.avg; }
  finishSession(want);
  if (live) {
    const { kind } = live;
    const trials = live.trials.filter((t) => !t.retest); // 첫 시도만(LISTENHINT ③ 다시 retest:true 는 빼고, QADATA)
    if (kind === 'speak') {
      const prev = q.avg != null ? lastAvg(pastSessions(), { key: speakRound.key, exceptId: live.sid }) : null;
      const altOf = q.weak ? (speakLog.find((x) => x.tok === q.weak.tok && x.alt)?.alt || '').split(':')[1] || '' : '';
      const act = weakPractice(q.weak, BOARDS[3], altOf);
      return keep({ kind, at: Date.now(), oks: bars(speakLog.length || live.n), says: saysOf(speakLog), q: { ...q, prev, delta: deltaText(q.avg, prev), act } });
    }
    const oks = trials.length ? trials.map((t) => !!t.correct) : Array.from({ length: live.n }, (_, i) => i < live.ok);
    // 독화는 틀린 문항 목록(정답 · 내 답)과 같은 짝이 몇 번이었는지도 같이 남긴다
    const misses = kind === 'lips' ? trials.filter((t) => !t.correct && t.picked && t.picked !== t.answer).map((t) => ({ answer: t.answer, picked: t.picked })) : undefined;
    // 판 끝 분석(RESULT2): 지난번 같은 판, 헷갈린 짝(방향), 소리 자리별. 지난번은 이번 판을 적기 전에 찾는다
    const key = keyOf(trials, from);
    const prev = lastOk(pastSessions(), { kind, key, exceptId: live.sid }); // 방금 적은 이번 판은 빼고
    const plain = trials.map((t) => ({ answer: t.answer, picked: t.picked, options: t.options, correct: !!t.correct, ...(t.pid ? { pid: t.pid } : {}) }));
    const cls = classesOf(kind, from, plain, live.sid);
    return keep({ kind, at: Date.now(), oks, pairs: pairsOf(trials), ...(misses ? { misses } : {}), trials: plain, key, prev, ...(cls ? { cls } : {}) });
  }
  // 마친 회차가 없을 때: 전시 모드만 예시를 보이고, 실제 모드는 '아직 마친 연습이 없어요'
  return kept(want) ?? (isExhibit() ? { kind: want, example: true, ...EXAMPLE[want] } : { kind: want, empty: true, oks: [] });
}

/* ───────── 목록 한 줄 ───────── */
const playBtn = (label, data) => `<button type="button" class="n-playbtn" aria-label="${esc(label)}" ${data}>${nIcon('start', { cls: 'n-round__go' })}${nIcon('stop', { cls: 'n-round__stop' })}</button>`;
const missesOf = (r) => r.misses ?? (r.pairs ?? []).map((p) => ({ answer: p[0], picked: p[1] }));
/** 띠 이름은 문장 오른쪽 칩 하나(FIXB, QADESIGN 12: 굵은 문장 + 작은 회색 줄 금지). 글은 띠 이름만(숫자 점수가 없는데 '점수'라 하지 않게, FIXA·SPEAKSHOT). 화면 읽기에는 '참고'를 붙인다 */
const bandChip = (s) => {
  if (typeof s.score === 'number') return `<span class="nfin-say__chip n-num"><span class="sr-only">참고 </span>${s.score}점</span>`; // SPEAKQ: 점수가 있으면 숫자
  const t = BAND_LABEL[s.band] || ''; return t ? `<span class="nfin-say__chip n-num"><span class="sr-only">참고 </span>${esc(t)}</span>` : '';
};
/* 짚은 소리 칩(메인 다듬기 12-17): 굵은 문장 아래 작은 설명 줄 대신 문장 오른쪽 칩 하나 'ㅊ→ㅈ'(대신 들린 소리를 모르면 'ㅊ').
   긴 설명('앱에는 ‘천’의 첫소리 ㅊ이 ㅈ처럼 들렸어요')은 한 문장 뒤 화면에만, 여기서는 화면 읽기용으로만 둔다 */
const hitChip = (s) => { const j = s.re && typeof s.tok === 'string' && s.tok.includes(':') ? s.tok.split(':')[1] : ''; const alt = String(s.alt || '').split(':').pop(); return j ? `<span class="nfin-say__hit n-num" aria-hidden="true">${esc(alt && alt !== j ? `${j}→${alt}` : j)}</span>` : ''; }; // alt 는 'o:ㅌ' 꼴로도 온다
const sayRow = (s, i) => `<li class="n-playline nfin-say"><span class="nfin-say__text"><span class="nfin-say__top"><span class="n-t-card">${esc(s.text)}</span>${bandChip(s)}${hitChip(s)}</span>${s.re ? `<span class="sr-only">${esc(s.re)}</span>` : ''}</span>${playBtn(`${s.text} 본보기와 내 목소리 듣기`, `data-say="${i}"`)}</li>`;

/* ───────── 판 끝 분석(RESULT2 12-17, 피그마 '12 AI 코치·분석 안' result-*) ─────────
   큰 숫자 9 / 12 + 지난번 · 문제별 막대 / 헷갈린 짝(ㅅ → ㅈ으로 들음 n번) · 소리 자리별 % · 코치 한 줄 · [나가기][다음 추천 하나]
   근거가 되는 기록이 없는 카드는 그리지 않는다(빈 카드 금지). 코치의 '물어보기 ›'는 COACH 탭이 붙일 자리라 지금은 그리지 않는다 */
const PAIRS = new Map((STAGES.pairs || []).map((p) => [p.id, p]));
function stageOfPid(pid) { const p = PAIRS.get(pid); return p ? stageOfUnit(p.unit) : 0; }
/** 같은 판 열쇠: 짝 id·섞기 단계, 짝이 없으면 어디서 왔는지(낱말 독화·문장 읽기를 섞어 견주지 않게) */
const keyOf = (trials, from) => sessionKey(trials, stageOfPid) || (from ? `from:${from}` : '');
const pidsOf = (r) => [...new Set((r.trials || []).map((t) => t.pid).filter(Boolean))];
function titleOf(r, c) {
  const pids = pidsOf(r);
  if (r.kind === 'listen' && pids.length === 1 && PAIRS.get(pids[0])) {
    const p = PAIRS.get(pids[0]); const st = stageOfUnit(p.unit);
    const what = (p.set || []).length >= 2 ? p.set.slice(0, 3).join('·') : p.step;
    return `${st ? `${st}단계 ` : ''}${what} 구별을 마쳤어요!`;
  }
  if (r.kind === 'listen' && pids.length > 1) {
    const st = stageOfPid(pids[0]); const name = (STAGES.steps || []).find((x) => x.n === st)?.title;
    if (st && name) return `${st}단계 ${name} 섞어 듣기를 마쳤어요!`;
  }
  if (r.kind === 'review') return '복습을 마쳤어요!';
  if (r.kind === 'lips') return '독화 연습을 마쳤어요!';
  return c.title;
}
/** 같은 연습 다시 하기 주소: 한 짝이면 그 짝, 섞기면 그 단계 섞기 */
function againOf(r, from, c) {
  const pids = pidsOf(r);
  if (r.kind === 'listen' && pids.length === 1 && PAIRS.get(pids[0])) return `#/practice/listen?unit=${PAIRS.get(pids[0]).unit}&pair=${pids[0]}`;
  if (r.kind === 'listen' && pids.length > 1 && stageOfPid(pids[0])) return `#/practice/listen?mix=${stageOfPid(pids[0])}`;
  return r.kind === 'listen' && severeStep() ? startHref() : (AGAIN[from] ?? c.again); // 고도 경로면 경로의 지금 짝(됐으면 다음 짝)
}
/** 잘 들었을 때 갈 곳: 그 단계에서 학습자 모델이 고른 다음 짝(지금 짝과 다를 때만) */
function nextOf(r) {
  const pids = pidsOf(r); if (r.kind !== 'listen' || pids.length !== 1) return null;
  const st = stageOfPid(pids[0]); if (!st) return null;
  let href = ''; try { href = stageHref('listen', st); } catch { href = ''; }
  return href && !href.includes(`pair=${pids[0]}`) ? { label: '다음 짝 하기', href } : null;
}
function analysisOf(r, from, c) {
  const trials = r.trials || [];
  const conf = trials.length ? confusions(trials) : (r.pairs || []).map((p) => ({ a: p[0], b: p[1], n: 1, slot: null, wa: p[0], wb: p[1] }));
  const slots = slotStats(trials);
  const again = againOf(r, from, c);
  const coach = r.empty ? null : coachOf({ oks: r.oks, conf, slots, prev: r.prev, again, next: nextOf(r) });
  return { conf, slots, coach, again };
}
const TTS_TAG = '<p class="nspk-tts"><span class="nk-tag n-t-sub n-c-sub">기계 생성 음성</span></p>'; // 번갈아 듣기 소리 표기(QAA11Y 17)
const confRow = (x, i) => `<li class="nr-conf__row"><strong class="nr-conf__a n-t-card">${esc(x.a)}</strong><span class="nr-conf__b n-t-body-b">${esc(x.b)}${eulo(x.b)} 들음</span><span class="nr-conf__n n-t-body-b n-num">${x.n}번</span>${
  x.wa && x.wb ? playBtn(`${x.wa}, ${x.wb} 번갈아 듣기`, `data-conf="${i}"`) : ''}</li>`;
function analysisSide(r, a) {
  const cards = [];
  const confCard = () => `<section class="nr-card" aria-label="헷갈린 짝"><h2 class="n-t-card">헷갈린 짝</h2><ul class="nr-conf">${a.conf.map(confRow).join('')}</ul>${a.conf.some((x) => x.wa && x.wb) ? TTS_TAG : ''}</section>`;
  if (r.kind === 'lips') {
    // 독화: 틀린 문항(정답 · 내 답 · 입 모양 다시 보기)과 복습에 넣었다는 줄(FEEDAUD)을 한 카드에. 같은 짝을 두 번 넘게 틀렸을 때만 헷갈린 짝 카드를 따로
    const misses = missesOf(r);
    if (misses.length) {
      const wrongItems = new Set(misses.map((m) => m.answer)).size;
      const review = r.example ? '' : `<div class="nmiss-review"><p class="n-t-body-b">틀린 ${misses.some((m) => m.answer.length > 6) ? '문장' : '낱말'} ${wrongItems}개를 복습에 넣었어요</p>${nButton({ label: '복습 가기', kind: 'white', href: '#/practice/review' })}</div>`;
      cards.push(`<section class="nr-card" aria-label="틀린 문항"><h2 class="n-t-card">틀린 문항</h2>${nMissRows(misses)}${review}</section>`);
    }
    if (a.conf.some((x) => x.n > 1) && !r.cls) cards.push(confCard()); // 계열 카드가 있으면 틀린 문항 목록과 겹쳐 뺀다(RESULT3)
  } else if (a.conf.length) cards.push(`<section class="nr-card" aria-label="헷갈린 짝"><h2 class="n-t-card">헷갈린 짝</h2><ul class="nr-conf">${a.conf.map(confRow).join('')}</ul>${a.conf.some((x) => x.wa && x.wb) ? TTS_TAG : ''}</section>`);
  if (a.slots.length && !r.cls) {
    cards.push(`<section class="nr-card" aria-label="소리 자리별 맞힌 비율"><h2 class="n-t-card">소리 자리별</h2><ul class="nr-meter">${a.slots.map((s) => `<li><span class="n-t-body-b">${s.name}</span><span class="nr-meter__bar" role="img" aria-label="${s.name} ${s.n}문제 중 ${s.ok}개, ${s.pct}%"><i style="width:${s.pct}%"></i></span><span class="n-t-body-b n-num">${s.pct}%</span></li>`).join('')}</ul></section>`);
  }
  if (a.coach && !r.cls) cards.push(`<section class="nr-card is-coach" aria-label="코치"><p class="nr-coach__h n-t-body-b">코치</p><p class="n-t-body-b nr-coach__line">${esc(a.coach.line)}</p></section>`);
  return cards.join('');
}

/* ───────── 소리 계열별(RESULT3 12-17, 피그마 '12 AI 코치·분석 안' 35:2·35:91) ─────────
   '어떤 소리가 어려웠나': 계열별 맞힘/전체 막대(약한 계열 최대 2개 빨강) + 한 줄 풀이(실제 틀린 예 + 단서 + 지난 7일).
   PC 는 왼쪽 판 막대 아래, 휴대폰은 위 판 바로 아래(오른쪽·아래 판 맨 위). 같은 카드를 두 곳에 두고 화면 폭으로 하나만 보인다.
   이 카드가 나오면 RESULT2 의 소리 자리별·코치 카드는 그리지 않는다(같은 정보 두 번 금지). 주 단추는 가장 약한 계열 연습 */
const SKIP_UNITS = new Set(['L0', 'L1', 'L6', 'L7']); // 생활 소리·소리 알아차리기·실생활 소음·숫자 듣기: 자모 계열로 말할 수 없는 판
const optKey = (o) => [...(o || [])].sort().join('|');
const SKIP_OPTS = new Set((STAGES.pairs || []).filter((p) => SKIP_UNITS.has(p.unit)).flatMap((p) => (p.items || []).map((it) => optKey(it.options))));
const skipTrial = (t) => (t.pid && SKIP_UNITS.has(PAIRS.get(t.pid)?.unit)) || SKIP_OPTS.has(optKey(t.options));
const DAY7 = 7 * 86400000;
const CLS_MODE = { listen: 'listen', review: 'review', lips: 'lips' };
/** 판 끝에 한 번 셈(지난 7일 기록은 이번 판을 빼고). 문장 읽기는 글자 자리로 견줄 수 없어 뺀다 */
function classesOf(kind, from, trials, sid) {
  const mode = from === 'lipread-sentence' ? null : CLS_MODE[kind];
  if (!mode) return null;
  const res = classRows(trials, mode, { exclude: skipTrial });
  if (!res) return null;
  let hist = [];
  // 문항 기록(attempts)은 늘 첫 시도 한 줄이다. retest 는 그 문항의 ③ 결과(true/false)라서 걸러 내면 ③에서 맞힌 문항의 첫 시도가 빠진다(MERGE 12-17)
  try {
    hist = attemptsSince(Date.now() - DAY7).filter((a) => a.kind === kind && a.session !== sid && a.options?.length >= 2)
      .map((a) => ({ answer: a.answer, picked: a.picked || a.answer, options: a.options, correct: !!a.ok }));
  } catch { hist = []; }
  const histRows = hist.length ? tally(hist, AXES[mode][res.axis], { exclude: skipTrial }) : [];
  return { ...res, mode, trend: trendLine(res, histRows, mode) };
}
/** 가장 약한 계열을 연습할 곳. 없으면 null(부르는 쪽이 '한 번 더 하기') */
function clsAct(cls) {
  const w = cls?.weak?.[0]; if (!w) return null;
  const jl = jamoLabel(w);
  if (cls.mode === 'lips') {
    const x = w.wrong.find((m) => usable(m.answer) && usable(m.picked) && m.answer.length <= 6 && m.picked.length <= 6);
    return x ? { label: `${jl} 입 모양 연습`, href: `#/practice/lipread/compare?a=${encodeURIComponent(x.answer)}&b=${encodeURIComponent(x.picked)}` } : null;
  }
  if (cls.mode === 'speak' && w.slot === 1) return { label: `${jl} 말하기 연습`, href: '#/practice/speak/vowel' };
  const picked = cls.mode === 'speak' ? w.wrong.map((x) => (x.alt || '').split(':')[1]).filter(Boolean) : pickedJamo(w);
  const p = pickPair(STAGES.pairs, w, { picked, axis: AXES.listen[cls.axis] });
  return p ? { label: `${p.set.join('·')} 구별 연습`, href: `#/practice/listen?unit=${p.unit}&pair=${p.id}` } : null;
}
const CLS_TITLE = { speak: '앱이 짚은 소리', lips: '어떤 소리가 어려웠나', listen: '어떤 소리가 어려웠나', review: '어떤 소리가 어려웠나' };
function clsCard(cls, where) {
  if (!cls?.rows?.length) return '';
  const unit = cls.mode === 'speak' ? '문장' : '문제';
  const rows = cls.rows.map((r, i) => {
    const jl = jamoLabel(r);
    return `<li class="nr-cls__row${r.weak ? ' is-weak' : ''}" style="--i:${i}"><span class="nr-cls__name n-t-body-b">${esc(r.name)}${jl ? ` <span class="nr-cls__jamo">${esc(jl)}</span>` : ''}</span><span class="nr-cls__bar" role="img" aria-label="${esc(`${r.name} ${r.n}${unit} 중 ${r.ok}${unit === '문장' ? '문장 짚힘 없음' : '개 맞힘'}${r.weak ? ', 약한 소리' : ''}`)}"><i style="--p:${(r.ok / r.n).toFixed(3)}"></i></span><span class="nr-cls__n n-t-body-b n-num"><b>${r.ok}</b> / ${r.n}</span></li>`;
  }).join('');
  const tip = tipOf(cls, cls.mode, cls.trend || '');
  return `<section class="nr-cls nr-cls--${where}" aria-label="${CLS_TITLE[cls.mode]}"><h2 class="n-t-card">${CLS_TITLE[cls.mode]}</h2><ul class="nr-cls__rows">${rows}</ul>${tip ? `<p class="nr-cls__tip n-t-body-b">${esc(tip)}</p>` : ''}</section>`;
}

/* ───────── 말하기 판 끝 정량 요약(SPEAKQ 12-17) ─────────
   큰 숫자 = 문장 평균 참고 점수 + '지난번보다 +N점'(같은 판, 처음이면 없음) · 문장별 점수 막대 ·
   카드(RESULT3 .nr-cls 모양): 소리별 정확도(초성·중성·종성 맞음/전체 %) · 목소리 평균(크기 dB·높낮이 반음·빠르기 자/초, 범위 안 n/m) · 가장 약한 소리 한 줄.
   주 단추 = 그 소리 연습. 숫자는 모두 speak-quant.js 계산, 셀 수 없으면 '–' */
function scoreBars(scores) {
  const aria = `문장별 참고 점수 ${scores.map((v, i) => `${i + 1}번 ${v == null ? '점수 없음' : `${v}점`}`).join(', ')}`;
  return `<div class="nq-bars" role="img" aria-label="${esc(aria)}">${scores.map((v, i) => `<span class="nq-bar${v == null ? ' is-none' : ''}" style="--p:${v == null ? 0 : (v / 100).toFixed(2)};--i:${i}"><b class="n-num">${v == null ? '–' : v}</b><span class="nq-bar__col"><i></i></span><small class="n-num">${i + 1}</small></span>`).join('')}</div>`;
}
const qRow = (name, p, val, { weak = false, aria = '', i = 0 } = {}) => `<li class="nr-cls__row${weak ? ' is-weak' : ''}" style="--i:${i}"><span class="nr-cls__name n-t-body-b">${esc(name)}</span><span class="nr-cls__bar" role="img" aria-label="${esc(aria)}"><i style="--p:${p == null ? 0 : p.toFixed(3)}"></i></span><span class="nr-cls__n n-t-body-b n-num">${val}</span></li>`;
function quantCard(q, where) {
  // 짚힌 소리: %는 빼고 횟수만(메인 검수 12-17 — 채점기가 문장마다 최대 1개만 짚어 %가 늘 90%대라 오해를 준다)
  // 짚힌 소리: 머리글 없이 한 줄(메인 운영 검수 — '짚힌 소리' 머리글 + '짚힌 소리 없어요' 가 겹쳐 보였다). %는 없음
  const hits = q.scored ? `<p class="nq-hits n-t-card n-num">${esc(q.hits?.length ? `짚힌 소리 ${hitsLine(q.hits)}` : hitsLine(q.hits))}</p>` : '<p class="n-t-body-b nq-none">점수가 나온 문장이 없어 짚힌 소리를 셀 수 없어요</p>';
  // 목소리 평균: 값 + 판정 말만(범위 안 문장 수 'N/4'는 뺌). 크기는 dB 대신 기준과의 차이 말. 범위 밖이면 글자·막대 모두 빨강(is-weak)
  const v = [
    ['크기', q.loud, q.loud && q.loud.word],
    ['높낮이', q.pitch, q.pitch && `반음 ${q.pitch.value.toFixed(1)} · ${q.pitch.word}`],
    ['빠르기', q.pace, q.pace && `${q.pace.value.toFixed(1)}자/초 · ${q.pace.word}`],
  ].map(([name, x, val], i) => (x
    ? qRow(name, x.fill, esc(val), { i, weak: x.key !== 'ok', aria: `${name} 평균 ${val}` })
    : qRow(name, null, '–', { i, aria: `${name} 잴 수 없었어요` }))).join('');
  return `<section class="nr-cls nq-card nr-cls--${where}" aria-label="말하기 정량 분석">${hits}<h2 class="n-t-card">목소리 평균</h2><ul class="nr-cls__rows">${v}</ul></section>`;
}
function speakDone(r, rows, from, c) {
  const q = r.q;
  const has = q.avg != null;
  const big = has ? `${q.avg}점` : `${r.oks.length}문장`;
  const unit = has ? '평균 참고' : c.did;
  const delta = has && q.delta ? `<p class="nq-delta n-t-body-b n-num">${esc(q.delta)}</p>` : ''; // 처음이면 없음
  const list = rows.length ? `<h2 class="n-t-card nfin-list__h">${esc(c.side)}</h2><ul class="nfin-list">${rows.join('')}</ul>` : '';
  return nDone({
    exit: '#/today', cls: 'nfin has-cls nq', title: c.title, big, unit, art: delta + scoreBars(q.scores) + quantCard(q, 'stage'),
    side: `${quantCard(q, 'side')}${list}<div id="nfin-extra"></div>`, after: FEEDBACK_SLOT,
    actions: [q.act ?? { label: '한 번 더 하기', href: AGAIN[from] ?? c.again }, { label: '나가기', href: '#/today' }],
  });
}

let shown = null; let shownA = null;
/** 이번 연습 어땠어요? 칸은 주 단추 아래(FIXB, QADESIGN 8: 폰 첫 화면에서 주 단추를 밀어내지 않게) */
const FEEDBACK_SLOT = '<div id="nfin-feedback" class="nfin-fb"></div>';

export function render(ctx) {
  const from = ctx.query.get('from');
  const r = shown = result(KINDS[from] ?? 'listen', from || '');
  const c = COPY[r.kind] ?? COPY.listen;
  if (r.empty) return `<div class="n-page nfin-empty"><div class="n-topbar">${nQuit({ href: '#/today', label: '나가기' })}</div>${nEmpty({ title: '아직 마친 연습이 없어요', subHtml: '연습을 마치면 여기에서 결과를 볼 수 있어요.', action: nButton({ label: '듣기 연습하기', kind: 'main', href: '#/practice/listen' }) })}</div>`;
  const n = r.oks.length; const ok = r.oks.filter(Boolean).length;
  const said = r.kind === 'speak' || r.kind === 'talk';
  let big = `${ok}개`; let unit = ok === n ? '모두 맞혔어요' : r.kind === 'lips' ? `${n}개 중 맞혔어요` : '맞혔어요'; let label = `${n}개 중 ${ok}개 맞혔어요`;
  if (said) { big = `${n}${r.kind === 'speak' ? '문장' : '번'}`; unit = c.did; label = `${big} ${unit}`; }
  else if (!ok) { big = `${n}개`; unit = c.did; label = `${big} ${unit}`; }
  if (!said) {
    // 듣기·복습·독화: 판 끝 분석(RESULT2)
    const a = shownA = analysisOf(r, from, c);
    const prev = r.prev && Number.isFinite(r.prev.ok) && r.prev.n === n ? `지난번 ${r.prev.ok}개` : ''; // 문제 수가 같은 판끼리만
    const act = clsAct(r.cls) ?? (a.coach?.act?.href ? a.coach.act : { label: '한 번 더 하기', href: a.again });
    return nDone({
      exit: '#/today', cls: `nfin nr${r.cls ? ' has-cls' : ''}`, title: titleOf(r, c), big: `${ok} / ${n}`, unit: prev, art: nBars(r.oks, label) + clsCard(r.cls, 'stage'),
      side: `${clsCard(r.cls, 'side')}${analysisSide(r, a)}<div id="nfin-extra"></div>`, after: FEEDBACK_SLOT,
      actions: [act, { label: '나가기', href: '#/today' }],
    });
  }
  const rows = (r.says ?? []).map(sayRow);
  if (r.kind === 'speak' && r.q) return speakDone(r, rows, from, c);
  const sc = r.kind === 'speak' && r.cls ? { ...r.cls, mode: 'speak' } : null; // 말하기 판 끝 계열(RESULT3): 채점기가 짚은 소리
  const list = rows.length ? `${sc ? `<h2 class="n-t-card nfin-list__h">${esc(c.side)}</h2>` : ''}<ul class="nfin-list">${rows.join('')}</ul>` : '';
  return nDone({
    exit: '#/today', cls: `nfin${sc ? ' has-cls' : ''}`, title: c.title, big, unit, art: nBars(r.oks.map(() => true), label) + clsCard(sc, 'stage'),
    sideTitle: sc ? '' : (rows.length ? c.side : c.none), side: `${clsCard(sc, 'side')}${list}<div id="nfin-extra"></div>`, after: FEEDBACK_SLOT,
    actions: [clsAct(sc) ?? { label: '한 번 더 하기', href: AGAIN[from] ?? c.again }, { label: '나가기', href: '#/today' }],
  });
}

export function mount(root) {
  if (shown && !shown.empty) { try { localStorage.setItem('liplab.week.done', '1'); } catch { /* 못 적어도 계속 */ } }
  const r = shown;
  const list = root.querySelector('.n-done__side');
  // 모션(RESULT2): 큰 숫자 0→맞힌 개수 세기(600ms), 문제별 막대는 왼쪽부터 차례로(CSS, --i). 움직임 줄이기면 countUp 이 바로 끝 값
  if (r && !r.empty && root.querySelector('.nr')) {
    root.querySelectorAll('.nr .n-bars > i').forEach((el, i) => el.style.setProperty('--i', String(i)));
    const big = root.querySelector('.nr .n-done__big strong'); const n = r.oks.length;
    if (big) countUp(big, r.oks.filter(Boolean).length, { duration: 600, suffix: ` / ${n}` });
  }
  // SPEAKQ: 평균 점수 0→값 세기 300ms(움직임 줄이기면 바로 끝 값). 막대 차오르기는 CSS
  if (r?.q?.avg != null) { const big = root.querySelector('.nq .n-done__big strong'); if (big) countUp(big, r.q.avg, { duration: 300, suffix: '점' }); }
  const offFeedback = mountDoneFeedback(root.querySelector('#nfin-feedback'), r); // 이번 연습 어땠어요? 그림 3개(첫 3번은 매번, 그다음 하루 한 번)
  const offExtras = mountExtras(root, r); // 알림 허용 묻기 · 리뷰 요청(조건을 채웠을 때만)
  if (!list || !r) return () => { offFeedback?.(); offExtras?.(); };
  preload([...(r.pairs ?? []).flat(), ...(shownA?.conf ?? []).flatMap((x) => [x.wa, x.wb]).filter(Boolean), ...(r.misses ?? []).flatMap((m) => [m.answer, m.picked]), ...(r.says ?? []).map((s) => s.text)]);

  let halt = null; let now = null; let audio = null;
  const stop = () => { halt?.(); halt = null; now = null; if (audio) { audio.pause(); audio = null; } };
  const mine = (url) => () => new Promise((done) => {
    audio = new Audio(url);
    audio.onended = done; audio.onerror = done; audio.onpause = done;
    audio.play().catch(done);
  });
  const onClick = (e) => {
    const btn = e.target.closest('button.n-playbtn');
    if (!btn) return;
    const same = now === btn;
    stop();
    haptic('select');
    if (same) return;
    now = btn;
    let steps; let marks = [];
    if (btn.dataset.miss != null) {
      const m = r.misses[Number(btn.dataset.miss)];
      steps = [m.answer, m.picked].map(sayStep);
    } else if (btn.dataset.conf != null) {
      const x = shownA?.conf?.[Number(btn.dataset.conf)];
      if (!x) return;
      steps = [x.wa, x.wb].map(sayStep);
    } else if (btn.dataset.pair != null) {
      steps = r.pairs[Number(btn.dataset.pair)].map(sayStep);
      marks = [...btn.closest('.n-playline').querySelectorAll('.nfin-words > span')];
    } else {
      const s = r.says[Number(btn.dataset.say)];
      const url = speakLog.find((x) => x.text === s.text)?.url;
      steps = [sayStep(s.text), ...(url && !r.example ? [mine(url)] : [])];
    }
    const label = btn.getAttribute('aria-label');
    btn.classList.add('is-playing'); btn.setAttribute('aria-label', '멈추기');
    halt = playSteps(steps, {
      onStep: (i) => marks.forEach((m, k) => m.classList.toggle('is-now', k === i)),
      onEnd: () => { btn.classList.remove('is-playing'); btn.setAttribute('aria-label', label); if (now === btn) now = null; },
    });
  };
  list.addEventListener('click', onClick);
  return () => { stop(); stopTts(); offFeedback?.(); offExtras?.(); list.removeEventListener('click', onClick); };
}
