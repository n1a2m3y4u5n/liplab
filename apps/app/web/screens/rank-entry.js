// RK1 · 이번 주 랭킹전 입구 (피그마 '놀이' 112:20158 · 처음 왔을 때 167:6846)
// 왼쪽 계단은 리그 다섯 단계, 검은 칸이 내 자리. 별명 보이기는 꺼진 채로 시작하고 저절로 켜지지 않는다.
import { nButton, nPick, nSwitch, esc } from '../nd.js';
import { haptic } from '../motion.js';
import { RANK_LEAGUES } from './play-gm1-data.js';
import { RANK_GAME_ORDER, RANK_GAMES, normalizeRankGameId, getRankNickname, getGameRankJoined, setGameRankJoined } from './play-rank-data.js';
import { playStart, nRules, nBest, nStairs, RANK_NAMES, RANK_RULES, THIS_WEEK, rankScore, rankLeague, rankDaysLeft, watchRank, fetchRankGame, tierOf, keepNickOff, myBest, needLogin } from './nd-play-parts.js';

export const nd = true;
export const layout = 'focus';

const html = (game) => {
  const best = myBest(game); const rule = RANK_RULES[game]; const tier = tierOf(rankLeague(game));
  const left = `${rankDaysLeft(game)}일 남았어요`; const names = RANK_LEAGUES.map((l) => l.name.replace(' 리그', ''));
  return playStart({
    title: '이번 주 랭킹전', exit: '#/play', h: 374, ht: 660, cls: 'npl-rankin',
    topSide: `<span class="npl-onlyphone n-t-body-b">${left}</span>`,
    under: `<p class="npl-days npl-notphone n-t-body">${esc(THIS_WEEK)}, ${left}</p>`,
    art: nStairs(names.map((name, i) => ({ name, me: i === tier - 1 })), { cls: 'is-league', label: `리그 다섯 단계 가운데 지금 ${names[tier - 1]} 리그` }),
    parts: [
      best ? nBest({ label: '내 최고 기록', value: rankScore(game, best) }) : '<p class="npl-first n-t-title"><span>첫 기록에 </span><span>도전해요</span></p>',
      `<div><h2 class="npl-label">경기 고르기</h2>${nPick({ id: 'rk-game', cls: 'npl-games', label: '경기 고르기', value: game, options: RANK_GAME_ORDER.map((g) => ({ value: g, label: RANK_NAMES[g] })) })}</div>`,
      `<div class="npl-nick"><span class="npl-nick__txt"><span class="n-t-body-b">순위표에 내 별명 보이기</span><span class="n-t-sub n-c-sub">${esc(getRankNickname())}</span></span>${nSwitch({ id: 'rk-nick', label: '순위표에 내 별명 보이기', on: getGameRankJoined(game) })}</div>`,
      `<div class="npl-go">${nRules([best ? rule.rule : rule.first, { text: '순위가 낮아도 리그는 내려가지 않아요', big: true }])}<div class="npl-acts is-lean">${nButton({ label: rule.go, kind: 'main', href: RANK_GAMES[game].playHref })}<a class="n-btn" href="${RANK_GAMES[game].boardHref}"><span class="npl-notphone">순위표 보기</span><span class="npl-onlyphone">순위표</span></a></div></div>`,
    ],
  });
};
const pickGame = (ctx) => normalizeRankGameId(ctx?.query?.get('game') || 'lipread');

export const render = (ctx) => { keepNickOff(); return `<div id="rk-slot">${html(pickGame(ctx))}</div>`; };

export function mount(root, ctx) {
  const slot = root.querySelector('#rk-slot'); let game = pickGame(ctx);
  slot.addEventListener('n-pick', (e) => {
    if (!e.target.closest('#rk-game')) return;
    game = normalizeRankGameId(e.detail.value); haptic('select');
    slot.innerHTML = html(game); fetchRankGame(game);
    slot.querySelector(`#rk-game [data-value="${game}"]`)?.focus({ preventScroll: true });
    history.replaceState(history.state, '', game === 'lipread' ? '#/rank' : `#/rank?game=${game}`);
  });
  slot.addEventListener('n-switch', async (e) => {
    const sw = e.target.closest('#rk-nick'); if (!sw) return;
    const on = e.detail.on; const g = game; haptic('select');
    if (on && !(await needLogin())) { sw.setAttribute('aria-checked', 'false'); return; }
    setGameRankJoined(g, on);
  });
  // 로그인했으면 서버의 내 리그·별명으로 다시 그린다(누르던 곳은 그대로)
  return watchRank(() => game, () => {
    const at = document.activeElement?.closest?.('[data-value]')?.dataset.value;
    slot.innerHTML = html(game);
    if (at) slot.querySelector(`#rk-game [data-value="${at}"]`)?.focus({ preventScroll: true });
  }, { last: false, hof: false });
}
