// G1 · 입모양 퀴즈 (피그마 '놀이' 83:1546 시작 · 54:8229 문제 · 85:17612 끝)
// 60초 동안 소리 없이 입 모양만 보고 맞힌다. 세 번 이어서 맞히면 3초가 늘어난다.
import { nButton, appear, nMissRows, nMissTally, missTally, esc } from '../nd.js';
import { faceSpeed, getHint } from '../nd-face.js';
import { haptic } from '../motion.js';
import { SPEED_QUIZ_ITEMS } from './play-gm1-data.js';
import { getBest, setBest, saveWordToCards } from './play-gm1-shared.js';
import { lipHint } from '../lip-hint.js';
import { stageFor, stageTag, quizStageOfBand, logRound } from '../curriculum.js';
import {
  QUIZ_ART, nTicks, nRules, nBest, playStart, playDone, nWords, bindWords, nScoreBars,
  openPlaySettings, runLipQuiz,
} from './nd-play-parts.js';

import { choiceReport } from '../round-report.js';
import { withRoundCard } from './nd-round-card.js';

export const nd = true;

/** 독화 퀴즈·리그 판 끝 분석(RESULT4): 입 모양 계열(같은 글자 수 보기끼리), 없으면 글자 수(리그는 낱말·짧은 문장)로 묶은 줄 */
export const lipRoundReport = (trials) => choiceReport((trials || []).map((t) => ({ ...t, group: t.k || `${t.answer.length}글자 낱말` })), { mode: 'lips', groupTitle: '어떤 말이 어려웠나' });

const EXIT = '#/play';

function shufflePool(items) {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// 단계(docs/app/curriculum-ui.md): 문항 b(1~4)는 말 빠르기와 짝 → 1 천천히 · 2 보통 · 3 빠르게. 얼굴 빠르기도 단계에 맞춘다
const STAGE_RATE = [0.8, 1, 1.2];
const startHtml = (best, stage) => playStart({
  title: '독화 퀴즈', exit: EXIT, art: QUIZ_ART(330), h: 432, ht: 700, under: `<p class="npl-stagetag n-t-body-b">${esc(stageTag('quiz', stage))}</p>`,
  parts: [
    `<div class="npl-clock"><span class="npl-clock__sec">60초</span>${nTicks(60)}</div>`,
    best > 0 ? nBest({ label: '내 최고 기록', value: `${best}개` }) : '',
    `<div class="npl-go">${nRules(['소리 없이 입모양만 보여 줘요', '세 번 이어서 맞히면 3초가 늘어요'])}<div class="npl-acts">${nButton({ label: '60초 퀴즈 시작', kind: 'main', id: 'gq-start' })}</div></div>`,
  ],
});

export const render = (ctx) => `<div id="gq-slot">${startHtml(getBest('quiz', 0), stageFor(ctx, 'quiz'))}</div>`;

export function mount(root, ctx) {
  const slot = root.querySelector('#gq-slot');
  const demoSec = Number(ctx.query.get('sec'));
  const startSec = Number.isFinite(demoSec) && demoSec >= 5 && demoSec <= 60 ? demoSec : 60;
  let stop = null;
  const stage = stageFor(ctx, 'quiz');
  const pool = SPEED_QUIZ_ITEMS.filter((x) => quizStageOfBand(x.b) === stage);

  const showResult = ({ score, missed, hits, wrongs = [], trials = [] }) => {
    const rep = lipRoundReport(trials);
    const prev = getBest('quiz', 0); const isNew = score > 0 && setBest('quiz', score);
    const clean = score > 0 && !missed.length;
    if (score + missed.length > 0) logRound({ k: 'quiz', s: stage, n: score + missed.length, ok: score });
    const title = isNew ? '새 최고 기록이에요!' : clean ? '하나도 안 틀렸어요!' : score >= 10 ? '입모양을 정말 잘 읽었어요!' : score > 0 ? '끝까지 집중했어요!' : '천천히 감을 잡았어요';
    const rows = missed.length ? [] : hits.slice(0, 3).map((w) => ({ text: w }));
    const misses = wrongs.length ? wrongs : missed.map((m) => ({ answer: m.w, picked: m.picked }));
    const tally = missTally(misses);
    // 틀린 것마다 정답 · 내 답과 입 모양 비교, 두 번 넘게 헷갈린 짝 요약, 예전처럼 틀린 낱말을 카드에 담는 단추(한 번에)
    const words = [...new Set(misses.map((m) => m.answer))];
    const saveAll = words.length ? `<div class="nmiss-review">${nButton({ label: `틀린 낱말 ${words.length}개 카드에 담기`, kind: 'white', id: 'gq-save-all', attrs: { 'data-words': JSON.stringify(words) } })}</div>` : '';
    const wrongHtml = misses.length ? `${nMissRows(misses)}${tally.some((t) => t.n > 1) ? nMissTally(tally) : ''}${saveAll}` : '';
    slot.innerHTML = withRoundCard(playDone({
      title, big: score ? `${score}개` : '', unit: score ? '맞혔어요' : '',
      best: prev ? `${isNew ? '지난' : '내'} 최고 기록 ${prev}개` : '', bestShort: prev && isNew ? `지난 최고 ${prev}개` : '',
      art: nScoreBars({ score, best: prev, prev: isNew ? prev : 0 }),
      sideTitle: wrongHtml ? '틀린 낱말' : rows.length ? '이번에 맞힌 낱말' : '',
      side: wrongHtml || (rows.length ? nWords(rows, { kind: '독화 퀴즈' }) : ''),
      // 다음에 할 것 하나: 약한 입 모양 계열이 있으면 그 낱말 입 모양 견주기, 없으면 한 판 더
      actions: rep?.act ? [rep.act, { label: '한 판 더 하기', id: 'gq-retry' }] : [{ label: '한 판 더 하기', id: 'gq-retry' }, { label: '나가기', href: EXIT }],
    }), rep, { place: 'side' });
    window.scrollTo(0, 0);
    appear(slot.firstElementChild);
  };
  const startPlay = () => {
    stop?.();
    stop = runLipQuiz(slot, {
      items: shufflePool(pool.length ? pool : SPEED_QUIZ_ITEMS), calm: true, loop: true, startSec, bonus: true, no3d: ctx.query.get('no3d') === '1', exit: EXIT,
      rate: () => (Number(faceSpeed()) || 1) * STAGE_RATE[stage - 1], hint: { on: getHint, text: lipHint },
      settings: (gear, hooks) => openPlaySettings(gear, { hint: true, ...hooks }), onDone: showResult,
    });
  };
  const onClick = (e) => {
    if (e.target.closest('#gq-start, #gq-retry')) { haptic('select'); startPlay(); return; }
    const all = e.target.closest('#gq-save-all');
    if (all && !all.disabled) {
      let words = []; try { words = JSON.parse(all.dataset.words || '[]'); } catch { /* 없음 */ }
      words.forEach((w) => saveWordToCards(w, '독화 퀴즈'));
      haptic('ok'); all.querySelector('span').textContent = '카드에 담았어요'; all.disabled = true;
    }
  };
  slot.addEventListener('click', onClick);
  const unbind = bindWords(slot);
  return () => { stop?.(); unbind(); slot.removeEventListener('click', onClick); };
}
