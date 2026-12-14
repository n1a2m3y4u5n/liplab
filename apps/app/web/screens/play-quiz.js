// G1 · 입모양 퀴즈 (피그마 '놀이' 83:1546 시작 · 54:8229 문제 · 85:17612 끝)
// 60초 동안 소리 없이 입 모양만 보고 맞힌다. 세 번 이어서 맞히면 3초가 늘어난다.
import { nButton, appear } from '../nd.js';
import { faceSpeed, getHint } from '../nd-face.js';
import { haptic } from '../motion.js';
import { SPEED_QUIZ_ITEMS } from './play-gm1-data.js';
import { getBest, setBest, getLipShapeHint } from './play-gm1-shared.js';
import {
  QUIZ_ART, nTicks, nRules, nBest, playStart, playDone, nWords, bindWords, nScoreBars,
  openPlaySettings, runLipQuiz, withRo,
} from './nd-play-parts.js';

export const nd = true;

const EXIT = '#/play';

function shufflePool(items) {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const startHtml = (best) => playStart({
  title: '입모양 퀴즈', exit: EXIT, art: QUIZ_ART(330), h: 432, ht: 700,
  parts: [
    `<div class="npl-clock"><span class="npl-clock__sec">60초</span>${nTicks(60)}</div>`,
    best > 0 ? nBest({ label: '내 최고 기록', value: `${best}개` }) : '',
    `<div class="npl-go">${nRules(['소리 없이 입모양만 보여 줘요', '세 번 이어서 맞히면 3초가 늘어요'])}<div class="npl-acts">${nButton({ label: '60초 퀴즈 시작', kind: 'main', id: 'gq-start' })}</div></div>`,
  ],
});

export const render = () => `<div id="gq-slot">${startHtml(getBest('quiz', 0))}</div>`;

export function mount(root, ctx) {
  const slot = root.querySelector('#gq-slot');
  const demoSec = Number(ctx.query.get('sec'));
  const startSec = Number.isFinite(demoSec) && demoSec >= 5 && demoSec <= 60 ? demoSec : 60;
  let stop = null;

  const showResult = ({ score, missed, hits }) => {
    const prev = getBest('quiz', 0); const isNew = score > 0 && setBest('quiz', score);
    const clean = score > 0 && !missed.length;
    const title = isNew ? '새 최고 기록이에요!' : clean ? '하나도 안 틀렸어요!' : score >= 10 ? '입모양을 정말 잘 읽었어요!' : score > 0 ? '끝까지 집중했어요!' : '천천히 감을 잡았어요';
    const rows = missed.length ? missed.slice(0, 3).map((m) => ({ text: m.w, note: `${withRo(m.picked)} 골랐어요` })) : hits.slice(0, 3).map((w) => ({ text: w }));
    slot.innerHTML = playDone({
      title, big: score ? `${score}개` : '', unit: score ? '맞혔어요' : '',
      best: prev ? `${isNew ? '지난' : '내'} 최고 기록 ${prev}개` : '', bestShort: prev && isNew ? `지난 최고 ${prev}개` : '',
      art: nScoreBars({ score, best: prev, prev: isNew ? prev : 0 }),
      sideTitle: rows.length ? (missed.length ? '어려웠던 낱말' : '이번에 맞힌 낱말') : '',
      side: rows.length ? nWords(rows, { kind: '입모양 퀴즈' }) : '',
      actions: [{ label: '한 판 더 하기', id: 'gq-retry' }, { label: '나가기', href: EXIT }],
    });
    window.scrollTo(0, 0);
    appear(slot.firstElementChild);
  };
  const startPlay = () => {
    stop?.();
    stop = runLipQuiz(slot, {
      items: shufflePool(SPEED_QUIZ_ITEMS), loop: true, startSec, bonus: true, no3d: ctx.query.get('no3d') === '1', exit: EXIT,
      rate: faceSpeed, hint: { on: getHint, text: getLipShapeHint },
      settings: (gear, hooks) => openPlaySettings(gear, { hint: true, ...hooks }), onDone: showResult,
    });
  };
  const onClick = (e) => { if (e.target.closest('#gq-start, #gq-retry')) { haptic('select'); startPlay(); } };
  slot.addEventListener('click', onClick);
  const unbind = bindWords(slot);
  return () => { stop?.(); unbind(); slot.removeEventListener('click', onClick); };
}
