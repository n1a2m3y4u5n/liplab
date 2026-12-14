// 오늘 탭 '랭킹전 한 줄 칸'의 값. 새 API·새 저장소 없이 기존 순위표 계산(play-rank-data.js)을 그대로 쓴다.
// 무거운 놀이 부품(nd-play-parts.js·play-gm1-data.js)은 오늘 탭에 끌어오지 않는다.
import { RANK_SEASON } from './data.js';
import { RANK_GAMES, getGameLeague, getGameRankRecord } from './screens/play-rank-data.js';

/** 리그 다섯 단계(앱의 랭킹전 입구와 같은 순서). 계단 세 칸으로 줄여 보여 준다: 새싹·구리 / 은 / 금·별빛 */
export const LEAGUE_NAMES = ['새싹 리그', '구리 리그', '은 리그', '금 리그', '별빛 리그'];
export const stepOfLeague = (name) => {
  const tier = LEAGUE_NAMES.indexOf(name) + 1;
  return tier <= 0 ? 0 : tier <= 2 ? 0 : tier === 3 ? 1 : 2;
};
const THIS_WEEK = RANK_SEASON.name.replace(/\s*시즌$/, '');
const SINCE = 'liplab.rank.since';

/** 처음 온 주가 이번 주면 지난 주 기록이 없어 새싹 리그부터(nd-play-parts.js rankLeague 와 같은 규칙) */
function leagueOf(game) {
  let since = null;
  try { since = localStorage.getItem(SINCE); } catch { /* 못 읽으면 지난 주가 있는 것으로 */ }
  return since === THIS_WEEK ? LEAGUE_NAMES[0] : RANK_GAMES[game].league;
}

/**
 * kind: 'rank'   같이 겨루는 사람이 있고 내 줄이 순위표에 있음 → rank·size·league·delta(지난주보다 오른 칸, 없으면 0)
 *       'played' 기록은 있는데 순위는 없음(별명을 안 켰거나 아직 혼자) → best·league
 *       'none'   아직 안 함
 * 없는 순위를 지어내지 않는다: 순위표에 나만 있으면 1위라고 하지 않고 'played'.
 */
export function todayRank(game = 'lipread') {
  try {
    const rec = getGameRankRecord(game);
    if (!rec.hasPlayed || rec.bestScore == null) return { kind: 'none', step: -1 };
    const league = leagueOf(game);
    const base = { best: rec.bestScore, league, step: stepOfLeague(league) };
    const rows = getGameLeague(game, 'this');
    const me = rows.find((p) => p.isMe);
    if (!me || rows.length < 2) return { kind: 'played', ...base };
    const lastMe = getGameLeague(game, 'last').find((p) => p.isMe);
    const delta = lastMe && lastMe.rank > me.rank ? lastMe.rank - me.rank : 0;
    return { kind: 'rank', ...base, rank: me.rank, size: rows.length, delta };
  } catch {
    return { kind: 'none', step: -1 };
  }
}
