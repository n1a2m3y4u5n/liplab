// RK3 · 랭킹전 결과 (피그마 '놀이' 121:3635 · 처음 123:3763 · 못 맞혔을 때 123:3879)
// 주마다 내 기록을 막대로 견준다. 순위는 별명을 켰을 때만, 아래쪽 순위는 숫자 대신 리그만 보여 준다.
import { nButton, esc } from '../nd.js';
import { getRankLastScore, getRankHardWords } from './play-gm1-shared.js';
import { getGameRankJoined } from './play-rank-data.js';
import { serverRank, RANK_EVENT } from '../rank-server.js';
import { playDone, nWords, bindWords, nWeeks, weekSlots, keepNickOff, hasRecord, myBest, myRank, rankList, rankLeague, pastWeeks, lastRound, withEul } from './nd-play-parts.js';

import { lipRoundReport } from './play-quiz.js';
import { withRoundCard, bindRoundCard } from './nd-round-card.js';

export const nd = true;

export const render = () => {
  keepNickOff();
  const saved = lastRound(); const played = hasRecord('lipread');
  const score = saved?.score ?? (played ? getRankLastScore() : 0);
  const week = Math.max(score, myBest('lipread') || 0); const past = pastWeeks('lipread');
  const first = score > 0 && (saved ? saved.first : false);
  const isNew = saved && score > 0 && score > saved.prev;
  const title = !score ? '몸풀기를 마쳤어요!' : first ? '첫 기록이에요!' : isNew ? '새 최고 기록이에요!' : '멋지게 마쳤어요!';
  const rows = saved
    ? (saved.missed.length ? saved.missed.map((m) => ({ text: m.w, note: `“${m.picked}”${withEul(m.picked).slice(m.picked.length)} 골랐어요`, say: [m.w, m.picked] })) : saved.hits.map((w) => ({ text: w })))
    : (played ? getRankHardWords().map((w) => ({ text: w })) : []);
  // 로그인했으면 서버 순위(올린 판이 들어간 뒤 다시 그림), 아니면 별명을 켰을 때만 기기 순위
  const rank = getGameRankJoined('lipread') || serverRank() ? myRank('lipread') : null;
  const low = rank && rank > rankList('lipread').length - 5;
  const mine = rank ? `<div class="npl-mine"><p class="npl-mine__txt"><strong class="n-t-card">${low ? esc(rankLeague('lipread')) : `${rank}위`}</strong><span class="n-t-sub n-c-sub">${low ? '리그는 내려가지 않아요' : '이번 주 내 순위'}</span></p>${nButton({ label: '순위표 보기', href: '#/rank/board?game=lipread', cls: 'npl-btn48' })}</div>` : '';
  const rep = saved?.trials?.length ? lipRoundReport(saved.trials) : null; // 판 끝 분석(RESULT4): 방금 한 판일 때만
  return withRoundCard(playDone({
    title, under: score ? '' : '<p class="npl-done__under n-t-body-b">아직 맞힌 낱말은 없어요</p>',
    big: score ? `${score}개` : '', unit: score ? '맞혔어요' : '',
    art: nWeeks(weekSlots('lipread', week, { nowLabel: score && score < week ? '이번 주 최고' : '이번 주' }), { tall: past.length ? 1 : 0.553 }),
    sideTitle: rows.length ? (saved && !saved.missed.length ? '이번에 맞힌 낱말' : '어려웠던 낱말') : '',
    side: `${rows.length ? nWords(rows, { kind: '랭킹전' }) : ''}${mine}`,
    actions: rep?.act ? [rep.act, { label: '한 판 더 하기', href: '#/rank/play' }] : [{ label: '한 판 더 하기', href: '#/rank/play' }, { label: '나가기', href: '#/play' }],
    cls: `npl-res${score ? '' : ' is-zero'}`,
  }), rep, { place: 'side' });
};

export function mount(root) {
  bindWords(root);
  const offCard = bindRoundCard(root); // 어려웠던 낱말 다시 듣기(RESULT4)
  if (!serverRank()) return offCard;
  // 방금 판이 서버에 들어가 순위가 새로 오면 '이번 주 내 순위'만 바꾼다(나머지는 그대로)
  const onRank = (e) => {
    if (e.detail?.game && e.detail.game !== 'lipread') return;
    const t = document.createElement('div'); t.innerHTML = render();
    const next = t.querySelector('.npl-mine'); const cur = root.querySelector('.npl-mine');
    if (next && cur) cur.replaceWith(next); else if (next && !cur) root.innerHTML = t.innerHTML;
    if (!cur && next) bindWords(root);
  };
  window.addEventListener(RANK_EVENT, onRank);
  return () => { offCard(); window.removeEventListener(RANK_EVENT, onRank); };
}
