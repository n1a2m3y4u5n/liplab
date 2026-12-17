// 랭킹전 서버 순위(작업 RANK). 로그인한 사람만 서버로 겨루고, 전시·로그인 안 함은 지금처럼 기기 안 계산을 쓴다.
// - 한 판이 끝나면 결과를 줄에 넣고 바로 보낸다. 인터넷이 없거나 서버가 바쁘면 줄에 두었다가 다시 보낸다(계정마다 따로).
// - 순위표·명예의 전당·별명 설정은 받아서 기기에 적어 둔다: 화면은 적어 둔 값으로 바로 그리고, 새 값이 오면 다시 그린다.
// - 이 파일은 가볍게 둔다(오늘 탭이 바로 가져온다). 놀이 화면 부품은 가져오지 않는다.
import { api } from './api-client.js';
import authClient from './auth-client.js';
import { isExhibit } from './exhibit.js';

const CACHE = 'liplab.rank.srv';
const QUEUE = 'liplab.rank.queue';
const EVENT = 'liplab:rank';
const GAMES = ['lipread', 'twenty', 'riddle', 'route'];
const MAX_QUEUE = 40;
/** 서버가 별명을 거절한 이유: 모양이 안 맞음 · 욕설·비하·성적 표현·사칭 */
export const NICK_REFUSED = new Set(['RANK_NICK_INVALID', 'RANK_NICK_BLOCKED']);
const DAY = 86400000;

const session = () => authClient.getCachedSession();
const owner = () => String(session().user?.id ?? '');
const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 못 적으면 다음에 다시 받는다 */ } };

/** 서버 순위를 쓰는 때: 전시가 아니고 로그인했을 때 */
export function serverRank() {
  if (isExhibit()) return false;
  const s = session();
  return !!(s.loaded && s.authenticated && s.user?.id);
}

/* ───────── 받아 둔 값 ───────── */
function cache() {
  const c = read(CACHE);
  return c && c.owner === owner() ? c : { owner: owner(), boards: {}, hof: {}, profile: null };
}
const saveCache = (c) => write(CACHE, c);
const changed = (detail) => { try { window.dispatchEvent(new CustomEvent(EVENT, { detail })); } catch { /* 시험(node)에는 window 가 없다 */ } };

/** 받아 둔 순위표. 없으면 null. 지난 주 것(주가 바뀐 뒤)은 쓰지 않는다 */
export function cachedBoard(game = 'lipread', period = 'this') {
  if (!serverRank()) return null;
  const b = cache().boards[`${game}:${period}`];
  if (!b) return null;
  return b.savedWeek === weekKey() ? b.data : null;
}
export const cachedHof = (game = 'lipread') => (serverRank() ? cache().hof[game] ?? null : null);
export const cachedProfile = () => (serverRank() ? cache().profile : null);

/** 이번 주 열쇠(월요일 날짜, 한국 시각) — 받아 둔 순위표가 이번 주 것인지 본다 */
export function weekKey(now = Date.now()) {
  const k = new Date(now + 9 * 3600000); // KST 로 옮겨 UTC 함수로 읽는다
  const dow = (k.getUTCDay() + 6) % 7;
  const mon = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() - dow));
  return mon.toISOString().slice(0, 10);
}

/** 순위표 받기. 성공하면 적어 두고 값을, 실패하면 null(화면은 받아 둔 값·기기 값 그대로) */
export async function fetchBoard(game = 'lipread', period = 'this', { top = 30 } = {}) {
  if (!serverRank()) return null;
  const who = owner();
  const r = await api(`/rank/board?game=${encodeURIComponent(game)}&period=${period}&top=${top}`);
  if (!r.ok || !r.data || who !== owner()) return null;
  const c = cache();
  const key = `${game}:${period}`;
  const same = JSON.stringify(c.boards[key]?.data) === JSON.stringify(r.data);
  c.boards[key] = { savedWeek: weekKey(), data: r.data };
  saveCache(c);
  if (!same) changed({ kind: 'board', game, period });
  return r.data;
}

export async function fetchHof(game = 'lipread') {
  if (!serverRank()) return null;
  const who = owner();
  const r = await api(`/rank/hall-of-fame?game=${encodeURIComponent(game)}`);
  if (!r.ok || !r.data || who !== owner()) return null;
  const c = cache();
  const same = JSON.stringify(c.hof[game]) === JSON.stringify(r.data.rows);
  c.hof[game] = r.data.rows;
  saveCache(c);
  if (!same) changed({ kind: 'hof', game });
  return r.data.rows;
}

/* ───────── 별명 ───────── */
/** 서버의 별명·보이기 설정을 받는다. 서버에 아직 없으면 기기 값을 올린다(처음 한 번) */
export async function syncProfile(local) {
  if (!serverRank()) return null;
  const who = owner();
  const r = await api('/rank/me');
  if (!r.ok || !r.data || who !== owner()) return null;
  let p = r.data;
  const blank = !p.nick && !GAMES.some((g) => p.show?.[g]);
  if (blank && local && (local.nick || GAMES.some((g) => local.show?.[g]))) {
    const up = await api('/rank/me', { method: 'PUT', body: { nick: local.nick || undefined, show: local.show } });
    if (up.ok && up.data) p = up.data;
  }
  const c = cache(); c.profile = p; saveCache(c);
  return p;
}

/** 별명이나 보이기를 바꿨을 때. 실패해도 기기 값은 그대로(다음 syncProfile 때 다시 맞춘다) */
export async function pushProfile({ nick, show } = {}) {
  if (!serverRank()) return null;
  const body = {};
  if (nick) body.nick = nick;
  if (show) body.show = show;
  let r = await api('/rank/me', { method: 'PUT', body });
  // 별명이 거절돼도(욕설·사칭 등 422) 같이 보낸 '보이기' 설정은 저장한다
  if (!r.ok && nick && show && NICK_REFUSED.has(r.code)) r = await api('/rank/me', { method: 'PUT', body: { show } });
  if (!r.ok || !r.data) return { ok: false, code: r.code };
  const c = cache(); c.profile = r.data; saveCache(c);
  GAMES.forEach((g) => { delete c.boards[`${g}:this`]; delete c.boards[`${g}:last`]; }); // 이름이 바뀌었으니 다시 받는다
  saveCache(c);
  changed({ kind: 'profile' });
  return { ok: true, data: r.data };
}

/* ───────── 한 판 올리기 ───────── */
const rid = () => {
  try { if (crypto?.randomUUID) return crypto.randomUUID().replace(/-/g, ''); } catch { /* 아래로 */ }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
};
const queue = () => (read(QUEUE) || []).filter((x) => x && typeof x === 'object');

/**
 * 랭킹전 한 판을 줄에 넣고 보낸다. 로그인하지 않았으면(전시 포함) 아무것도 안 한다.
 * round: { game, score, timeSec, items: 문제 id 목록 }
 */
export function queueRound(round) {
  if (!serverRank() || !GAMES.includes(round?.game) || !(round.score > 0)) return null;
  const items = (round.items || []).map(String).filter(Boolean).slice(0, 200);
  if (!items.length) return null;
  const entry = { owner: owner(), body: { game: round.game, roundId: rid(), score: Math.round(round.score), timeSec: Math.round(Number(round.timeSec || 0) * 10) / 10, items, playedAt: Date.now() } };
  write(QUEUE, [...queue(), entry].slice(-MAX_QUEUE));
  return flushRounds();
}

let flushing = null;
/** 줄에 있는 내 판을 보낸다. 받았거나(201) 받을 수 없는 판(409·422·하루 판 수)은 줄에서 뺀다. 나머지는 다음에 다시 */
export function flushRounds() {
  if (flushing) return flushing;
  // 비우기는 만든 뒤에(안에서 바로 끝나는 경우에도 flushing 이 남지 않게)
  const run = (async () => {
    const out = [];
    if (!serverRank()) return out;
    const me = owner();
    for (const entry of queue()) {
      if (entry.owner !== me) continue;
      if (Date.now() - entry.body.playedAt > 8 * DAY) { drop(entry); continue; } // 지난주 판은 서버도 받지 않는다
      const r = await api('/rank/rounds', { method: 'POST', body: entry.body });
      if (r.ok || r.status === 409 || r.status === 422 || r.code === 'RANK_DAILY_LIMIT' || r.code === 'EXHIBIT_LOCKED') {
        drop(entry);
        out.push({ ok: r.ok, code: r.code, data: r.data });
        if (r.ok) await fetchBoard(entry.body.game, 'this');
        continue;
      }
      break; // 인터넷 없음·서버 바쁨·로그인 풀림: 다음에
    }
    return out;
  })();
  flushing = run.finally(() => { if (flushing === wrapped) flushing = null; });
  const wrapped = flushing;
  return wrapped;
}
function drop(entry) { write(QUEUE, queue().filter((x) => x.body?.roundId !== entry.body?.roundId)); }
export const pendingRounds = () => queue().filter((x) => x.owner === owner()).length;

/* 인터넷이 돌아오거나 로그인하면 남은 판을 보낸다 */
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('online', () => { flushRounds(); });
  authClient.subscribe?.((s) => { if (s?.authenticated) setTimeout(() => { flushRounds(); }, 1500); });
}
export const RANK_EVENT = EVENT;
