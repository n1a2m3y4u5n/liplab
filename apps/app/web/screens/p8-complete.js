// P8 · 연습 완료 (피그마 '연습' 페이지, 가. 헷갈린 소리를 바로 비교해 듣기)
// 왼쪽(위): 맞힌 개수와 문제마다 막대 하나 / 오른쪽(아래): 헷갈린 것 목록 · 한 번 더 하기 · 나가기
// 숫자와 목록은 방금 마친 회차(learn-store)에서 온다. 마친 회차가 없을 때(주소로 바로 열었을 때)만 피그마의 예시를 보여 준다.
import { nDone, nBars, nIcon, nEmpty, nButton, nQuit, nMissRows, nMissTally, missTally, esc } from '../nd.js';
import { currentSession, finishSession } from '../learn-store.js';
import { haptic } from '../motion.js';
import { stop as stopTts, preload } from '../tts-play.js';
import { playSteps, sayStep } from './p7-review.js';
import { severeStep, startHref } from '../learner.js';
import { isExhibit } from '../exhibit.js';
import { mountExtras } from './p8-extras.js';
import { mountDoneFeedback } from '../feedback-ui.js';

export const nd = true;

/** 이번에 말한 문장들. 말하기 화면(p5)이 채우고 여기서 읽는다. {text, url, score, band} */
export const speakLog = [];
export const BAND_LABEL = { low: '조금 달라요', mid: '꽤 비슷해요', high: '아주 가까워요' };

const KINDS = { listen: 'listen', lipread: 'lips', 'lipread-sentence': 'lips', speak: 'speak', situation: 'talk', review: 'review' };
const AGAIN = { 'lipread-sentence': '#/practice/lipread/sentence' }; // 같은 유형 안에서 다른 단계로 왔을 때 '한 번 더 하기' 주소
const COPY = {
  listen: { title: '끝까지 들었어요!', did: '들었어요', side: '헷갈린 소리', none: '헷갈린 소리가 없어요', again: '#/practice/listen' },
  review: { title: '끝까지 들었어요!', did: '들었어요', side: '헷갈린 소리', none: '헷갈린 소리가 없어요', again: '#/practice/review?go=1' },
  lips: { title: '끝까지 봤어요!', did: '봤어요', side: '헷갈린 입 모양', none: '헷갈린 입 모양이 없어요', again: '#/practice/lipread' },
  speak: { title: '끝까지 말했어요!', did: '말했어요', side: '말한 문장', none: '', again: '#/practice/speak' },
  talk: { title: '끝까지 말했어요!', did: '말했어요', side: '', none: '', again: '#/practice/situation' },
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
    .map(({ x }) => ({ text: x.text, score: x.score, band: x.band, re: x.re || '' }));
}
function result(want) {
  const cur = currentSession();
  const live = cur && cur.n > 0 ? { kind: cur.kind, n: cur.n, ok: cur.ok, trials: cur.trials.slice() } : null;
  finishSession(want);
  if (live) {
    const { kind, trials } = live;
    if (kind === 'speak') return keep({ kind, at: Date.now(), oks: bars(speakLog.length || live.n), says: saysOf(speakLog) });
    const oks = trials.length ? trials.map((t) => !!t.correct) : Array.from({ length: live.n }, (_, i) => i < live.ok);
    // 독화는 틀린 문항 목록(정답 · 내 답)과 같은 짝이 몇 번이었는지도 같이 남긴다
    const misses = kind === 'lips' ? trials.filter((t) => !t.correct && t.picked && t.picked !== t.answer).map((t) => ({ answer: t.answer, picked: t.picked })) : undefined;
    return keep({ kind, at: Date.now(), oks, pairs: pairsOf(trials), ...(misses ? { misses } : {}) });
  }
  // 마친 회차가 없을 때: 전시 모드만 예시를 보이고, 실제 모드는 '아직 마친 연습이 없어요'
  return kept(want) ?? (isExhibit() ? { kind: want, example: true, ...EXAMPLE[want] } : { kind: want, empty: true, oks: [] });
}

/* ───────── 목록 한 줄 ───────── */
const playBtn = (label, data) => `<button type="button" class="n-playbtn" aria-label="${esc(label)}" ${data}>${nIcon('start', { cls: 'n-round__go' })}${nIcon('stop', { cls: 'n-round__stop' })}</button>`;
const words = (p) => `<span class="n-playline__text ${p.some((t) => t.length > 6) ? 'n-t-card nfin-words is-long' : 'n-t-title nfin-words'}">${p.map((t) => `<span>${esc(t)}</span>`).join('')}</span>`;
// 입 모양 비교 화면은 6글자까지만 받으므로, 문장 짝(문장 읽기)은 두 문장을 차례로 들려주며 글자를 짚는다
const pairRow = (p, i, lips) => `<li class="n-playline">${words(p)}${lips && p.every((t) => t.length <= 6)
  ? `<a class="n-playbtn" href="#/practice/lipread/compare?a=${encodeURIComponent(p[0])}&b=${encodeURIComponent(p[1])}" aria-label="${esc(`${p[0]}, ${p[1]} 입 모양 비교해 보기`)}">${nIcon('start')}</a>`
  : playBtn(`${p[0]}, ${p[1]} 비교해 듣기`, `data-pair="${i}"`)}</li>`;
/* 독화 결과 옆칸: 틀린 문항 · 헷갈린 짝 · 복습에 넣었다는 한 줄 */
const missesOf = (r) => r.misses ?? (r.pairs ?? []).map((p) => ({ answer: p[0], picked: p[1] }));
function lipsSide(r) {
  const misses = missesOf(r); if (!misses.length) return '';
  const tally = missTally(misses);
  const short = tally.every((t) => t.a.length <= 6 && t.b.length <= 6);
  const wrongItems = new Set(misses.map((m) => m.answer)).size; // 같은 낱말을 두 번 틀려도 복습에는 하나
  const review = r.example ? '' : `<div class="nmiss-review"><p class="n-t-body-b">틀린 ${r.kind === 'lips' && misses.some((m) => m.answer.length > 6) ? '문장' : '낱말'} ${wrongItems}개를 복습에 넣었어요</p>${nButton({ label: '복습 가기', kind: 'white', href: '#/practice/review' })}</div>`;
  // 짝이 모두 한 번씩이면 위 목록과 같은 말이라 요약은 뺀다(두 번 넘게 헷갈린 짝이 있을 때만)
  return `${nMissRows(misses)}${tally.some((t) => t.n > 1) ? nMissTally(tally) : ''}${review}`;
}
const scoreText = (s) => (typeof s.score === 'number' ? `참고 점수 ${s.score}점` : (BAND_LABEL[s.band] ? `참고 점수 · ${BAND_LABEL[s.band]}` : ''));
const sayRow = (s, i) => `<li class="n-playline nfin-say"><span class="nfin-say__text"><span class="n-t-card">${esc(s.text)}</span>${scoreText(s) ? `<span class="n-t-sub n-c-sub n-num">${esc(scoreText(s))}</span>` : ''}${s.re ? `<span class="n-t-sub nfin-say__re">${esc(s.re)}</span>` : ''}</span>${playBtn(`${s.text} 본보기와 내 목소리 듣기`, `data-say="${i}"`)}</li>`;

let shown = null;

export function render(ctx) {
  const from = ctx.query.get('from');
  const r = shown = result(KINDS[from] ?? 'listen');
  const c = COPY[r.kind] ?? COPY.listen;
  if (r.empty) return `<div class="n-page nfin-empty"><div class="n-topbar">${nQuit({ href: '#/today', label: '나가기' })}</div>${nEmpty({ title: '아직 마친 연습이 없어요', subHtml: '연습을 마치면 여기에서 결과를 볼 수 있어요.', action: nButton({ label: '듣기 연습하기', kind: 'main', href: '#/practice/listen' }) })}</div>`;
  const n = r.oks.length; const ok = r.oks.filter(Boolean).length;
  const said = r.kind === 'speak' || r.kind === 'talk';
  let big = `${ok}개`; let unit = ok === n ? '모두 맞혔어요' : r.kind === 'lips' ? `${n}개 중 맞혔어요` : '맞혔어요'; let label = `${n}개 중 ${ok}개 맞혔어요`;
  if (said) { big = `${n}${r.kind === 'speak' ? '문장' : '번'}`; unit = c.did; label = `${big} ${unit}`; }
  else if (!ok) { big = `${n}개`; unit = c.did; label = `${big} ${unit}`; }
  const lips = r.kind === 'lips';
  const rows = said ? (r.says ?? []).map(sayRow) : lips ? [] : (r.pairs ?? []).map((p, i) => pairRow(p, i, false));
  const lipsHtml = lips ? lipsSide(r) : '';
  return nDone({
    exit: '#/today', cls: 'nfin', title: c.title, big, unit, art: nBars(said ? r.oks.map(() => true) : r.oks, label),
    sideTitle: rows.length || lipsHtml ? (lips ? '틀린 문항' : c.side) : c.none, side: `${rows.length ? `<ul class="nfin-list">${rows.join('')}</ul>` : lipsHtml}<div id="nfin-feedback"></div><div id="nfin-extra"></div>`,
    actions: [{ label: '한 번 더 하기', href: r.kind === 'listen' && severeStep() ? startHref() : (AGAIN[from] ?? c.again) }, { label: '나가기', href: '#/today' }], // 고도 경로면 경로의 지금 짝(됐으면 다음 짝)
  });
}

export function mount(root) {
  if (shown && !shown.empty) { try { localStorage.setItem('liplab.week.done', '1'); } catch { /* 못 적어도 계속 */ } }
  const r = shown;
  const list = root.querySelector('.n-done__side');
  const offFeedback = mountDoneFeedback(root.querySelector('#nfin-feedback'), r); // 이번 연습 어땠어요? 그림 3개(첫 3번은 매번, 그다음 하루 한 번)
  const offExtras = mountExtras(root, r); // 알림 허용 묻기 · 리뷰 요청(조건을 채웠을 때만)
  if (!list || !r) return () => { offFeedback?.(); offExtras?.(); };
  preload([...(r.pairs ?? []).flat(), ...(r.misses ?? []).flatMap((m) => [m.answer, m.picked]), ...(r.says ?? []).map((s) => s.text)]);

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
