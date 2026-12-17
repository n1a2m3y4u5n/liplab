// RK2 · 랭킹전 경기 (피그마 '놀이' 118:3191 · 긴 답 120:3529)
// 이번 주에는 모두 같은 문제를 소리 없이 60초 동안 푼다. 같은 조건이 되게 설정에는 보이는 크기만 있다.
import { RANK_SET_ITEMS } from './play-gm1-data.js';
import { openRankSettings, runLipQuiz, keepNickOff, myBest, saveLipRound } from './nd-play-parts.js';

export const nd = true;

export const render = () => { keepNickOff(); return '<div id="rk-slot"></div>'; };

export function mount(root, ctx) {
  const demoSec = Number(ctx.query.get('sec'));
  const startSec = Number.isFinite(demoSec) && demoSec >= 5 && demoSec <= 60 ? demoSec : 60;
  const top = myBest('lipread');
  return runLipQuiz(root.querySelector('#rk-slot'), {
    items: RANK_SET_ITEMS, startSec, no3d: ctx.query.get('no3d') === '1', exit: '#/rank', rate: 1,
    isLong: (it) => it.w.length >= 7 || it.k === '짧은 문장',
    best: top ? (n) => (n > top ? '최고 기록을 넘었어요!' : n === top ? '최고 기록과 같아요' : `최고 기록까지 ${top - n}개`) : undefined,
    settings: openRankSettings,
    onDone: (round) => { saveLipRound(round, { server: startSec === 60 }); ctx.go('#/rank/result'); },
  });
}
