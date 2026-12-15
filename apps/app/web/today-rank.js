// 오늘 탭 '랭킹전 한 줄 칸'의 값. 새 API·새 저장소 없이 기존 순위표 계산(play-rank-data.js)을 그대로 쓴다.
// 무거운 놀이 부품(nd-play-parts.js·play-gm1-data.js)은 오늘 탭에 끌어오지 않는다.
import { RANK_SEASON } from './data.js';
import { RANK_GAMES, getGameLeague, getGameRankRecord, getGameRankJoined, getRankNickname } from './screens/play-rank-data.js';
import { serverRank, cachedBoard } from './rank-server.js';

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

/**
 * 오늘 카드 아래 작은 순위판(이번 주). 순위표 화면(rank-board.js)과 같은 줄·같은 이름 규칙:
 * 다른 사람은 별명만, 내 별명은 '순위표에 내 별명 보이기'를 켰을 때만 '별명 (나)', 아니면 '나'.
 * kind: 'board' 다른 사람이 있음 → 위 3명 + (3위 밖이면) 내 줄
 *       'alone' 같이 겨루는 사람이 아직 없음 → 내 최고 기록 한 줄(순위를 지어내지 않는다)
 *       'ready' 이번 주에 아직 안 함 → 내 리그 위 3명(없으면 빈 판) + '나 · 아직 안 했어요' 줄, 누르면 랭킹전
 *       'none'  계산 실패
 * 줄: { rank: 숫자|null, name, score: 숫자, me }
 */
export function todayBoard(game = 'lipread') {
  try {
    // 로그인했고 이번 주 서버 순위표를 받아 두었으면 그것(이번 주에 아직 안 했으면 none). 없으면 아래 기기 계산
    const b = serverRank() ? cachedBoard(game, 'this') : null;
    if (b) return boardFromServer(b);
    const rec = getGameRankRecord(game);
    if (!rec.hasPlayed || rec.bestScore == null) return { kind: 'ready', league: LEAGUE_NAMES[0], rows: [] }; // 기기 계산엔 남의 순위가 없다: 빈 판
    const league = leagueOf(game);
    const joined = getGameRankJoined(game);
    const nick = joined ? `${getRankNickname()} (나)` : '나';
    const list = getGameLeague(game, 'this').filter((p) => !p.isMe || joined).map((p, i) => ({ rank: i + 1, name: p.isMe ? nick : p.nick, score: p.score, me: !!p.isMe }));
    const mine = { rank: null, name: nick, score: rec.bestScore, me: true };
    if (!list.some((p) => !p.me)) return { kind: 'alone', league, rows: [mine] };
    const rows = list.slice(0, 6);
    if (!rows.some((p) => p.me)) rows.push(list.find((p) => p.me) || mine);
    return { kind: 'board', league, rows };
  } catch {
    return { kind: 'none', rows: [] };
  }
}

/** 서버 순위표 → 오늘 탭 순위판. 내 줄 이름: 별명을 켰으면 '별명 (나)', 아니면 '나' */
export function boardFromServer(b) {
  // 이번 주에 아직 안 했어도 내 리그 순위(위 3명)는 보여 준다. 내 줄은 '아직 안 했어요'로(순위를 지어내지 않는다)
  if (!b?.me) return { kind: 'ready', league: b?.league || LEAGUE_NAMES[0], rows: (b?.top || []).slice(0, 6).map((r) => ({ rank: r.rank, name: r.name, score: r.score, me: false })) };
  const nameOf = (r) => (r.me ? (r.name === '나' ? '나' : `${r.name} (나)`) : r.name);
  const mine = { rank: b.me.rank, name: nameOf(b.me), score: b.me.score, me: true };
  if (!(b.size > 1)) return { kind: 'alone', league: b.league, rows: [{ ...mine, rank: null }] };
  const rows = b.top.slice(0, 6).map((r) => ({ rank: r.rank, name: nameOf(r), score: r.score, me: !!r.me }));
  if (!rows.some((r) => r.me)) rows.push(mine);
  return { kind: 'board', league: b.league, rows };
}
