// GM3 공용 4종 놀이 랭킹 엔진 & 리더보드 데이터
// - 공정성 원칙: 소리 끔 + 같은 주간 세트 + 같은 제한 조건에서만 순위 겨룸
// - 4종: 독화 랭킹전(lipread, 입모양 퀴즈는 여기로 합침 12-10), 스무고개(twenty), 수수께끼·속담(riddle), 길 찾기(route)
// - 안전장치: 선택 참여, 자동/변경 닉네임, 실명·사진·청력·기기·나이 비표시, 강등 없음(승급·유지 구역), 하위 강조 금지, 전역 순위 숨기기

import { isExhibit } from '../exhibit.js';
import { serverRank, queueRound, pushProfile, cachedHof, NICK_REFUSED } from '../rank-server.js';

export const RANK_GAME_ORDER = ['lipread', 'twenty', 'riddle', 'route'];

export const RANK_GAMES = {
  lipread: {
    id: 'lipread',
    chip: '독화 랭킹전',
    title: '독화 랭킹전',
    league: '은 리그',
    ruleLine: '소리 끔 · 이번 주 같은 40낱말 · 60초',
    metricLabel: '문제 수 기준',
    higherIsBetter: true,
    playHref: '#/rank/play',
    boardHref: '#/rank/board?game=lipread',
    type: 'lips',
    defaultJoined: false, // 별명은 사용자가 직접 켤 때만 보인다
    defaultScore: 16,
    defaultTime: 60,
    formatScore(score) {
      return `${score}문제`;
    },
    formatShort(score) {
      return `${score}문제`;
    },
  },
  twenty: {
    id: 'twenty',
    chip: '스무고개',
    title: '스무고개 랭킹전',
    league: '새싹 리그',
    ruleLine: '소리 끔 · 입모양+글 · 주간 5문제 · 적은 질문',
    metricLabel: '적게 물은 질문 수',
    higherIsBetter: false,
    playHref: '#/play/twenty?mode=rank',
    boardHref: '#/rank/board?game=twenty',
    type: 'speak',
    defaultJoined: false,
    defaultScore: 13,
    defaultTime: 68,
    formatScore(score) {
      return `${score}회`;
    },
    formatShort(score) {
      return `${score}회`;
    },
  },
  riddle: {
    id: 'riddle',
    chip: '수수께끼·속담',
    title: '수수께끼·속담 랭킹전',
    league: '구리 리그',
    ruleLine: '소리 끔 · 입모양+글 · 같은 20문항 · 90초',
    metricLabel: '맞힌 수 기준',
    higherIsBetter: true,
    playHref: '#/play/riddle?mode=rank',
    boardHref: '#/rank/board?game=riddle',
    type: 'lips',
    defaultJoined: false,
    defaultScore: 14,
    defaultTime: 78.2,
    formatScore(score) {
      return `${score}문제`;
    },
    formatShort(score) {
      return `${score}문제`;
    },
  },
  route: {
    id: 'route',
    chip: '길 찾기',
    title: '길 찾기 랭킹전',
    league: '구리 리그',
    ruleLine: '소리 끔 · 글+입모양 · 주간 미션 8개',
    metricLabel: '맞힌 미션 · 빠른 시간',
    higherIsBetter: true,
    playHref: '#/play/route?mode=rank',
    boardHref: '#/rank/board?game=route',
    type: 'listen',
    defaultJoined: false,
    defaultScore: 6,
    defaultTime: 52.5,
    formatScore(score, timeSec) {
      const t = Number(timeSec);
      return Number.isFinite(t) && t > 0 ? `${score}미션 · ${t.toFixed(1)}초` : `${score}미션`;
    },
    formatShort(score) {
      return `${score}미션`;
    },
  },
};

export function normalizeRankGameId(raw) {
  const id = String(raw || '').trim().toLowerCase();
  return RANK_GAMES[id] ? id : 'lipread';
}

/* ───────── 닉네임 & 전역 순위 숨기기 ───────── */
const NICK_ADJ = ['은빛', '맑은', '잔잔한', '푸른', '따뜻한', '고요한', '산뜻한', '포근한', '시원한', '단단한'];
const NICK_NOUN = ['물결', '바람', '아침', '파도', '산책', '구름', '햇살', '별빛', '소나무', '기포'];

export function generateNickname() {
  const a = NICK_ADJ[Math.floor(Math.random() * NICK_ADJ.length)];
  const b = NICK_NOUN[Math.floor(Math.random() * NICK_NOUN.length)];
  const n = 10 + Math.floor(Math.random() * 89);
  return `${a} ${b} ${n}`;
}

export function getRankNickname() {
  let nick = localStorage.getItem('liplab.rank.nick');
  if (!nick || !nick.trim()) {
    // 전시판은 그림과 같은 이름, 실제 사용자는 저마다 다른 별명으로 시작(모두 같은 별명이면 순위표에서 헷갈린다)
    nick = isExhibit() ? '은빛 물결 37' : generateNickname();
    localStorage.setItem('liplab.rank.nick', nick);
  }
  return nick;
}

export function setRankNickname(nick) {
  const clean = String(nick || '').trim().slice(0, 14);
  if (clean) localStorage.setItem('liplab.rank.nick', clean);
  if (clean && serverRank()) pushProfile({ nick: clean });
  return getRankNickname();
}

/** 별명 바꾸기 창에서 쓴다. 서버가 거절하면(욕설·비하·사칭 등) 기기에도 저장하지 않고 { ok: false } 를 돌려준다.
 *  인터넷이 없으면 기기에만 저장해 두고 다음에 다시 맞춘다. */
export async function submitRankNickname(nick) {
  const clean = String(nick || '').trim().slice(0, 14);
  if (!clean) return { ok: false, code: 'EMPTY' };
  if (serverRank()) {
    const r = await pushProfile({ nick: clean });
    if (r && !r.ok && NICK_REFUSED.has(r.code)) return { ok: false, code: r.code };
  }
  localStorage.setItem('liplab.rank.nick', clean);
  return { ok: true };
}

export function getRankHideOthers() {
  return localStorage.getItem('liplab.rank.hideOthers') === '1';
}

export function setRankHideOthers(on) {
  localStorage.setItem('liplab.rank.hideOthers', on ? '1' : '0');
}

/* ───────── 닉네임별 기본 2D 도카 색상 해시 ───────── */
export function nickColorIndex(nick) {
  const s = String(nick || '');
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 8;
}

/* ───────── 놀이별 선택 참여 & 주간 기록 저장/조회 ───────── */
function joinKey(gameId) {
  const g = normalizeRankGameId(gameId);
  return g === 'lipread' ? 'liplab.rank.join' : `liplab.rank.join.${g}`;
}

function recordKey(gameId) {
  return `liplab.rank.rec.${normalizeRankGameId(gameId)}`;
}

export function getGameRankJoined(gameId = 'lipread') {
  const g = normalizeRankGameId(gameId);
  const raw = localStorage.getItem(joinKey(g));
  if (raw === '1') return true;
  if (raw === '0') return false;
  return !!RANK_GAMES[g].defaultJoined;
}

export function setGameRankJoined(gameId = 'lipread', on = true) {
  const g = normalizeRankGameId(gameId);
  localStorage.setItem(joinKey(g), on ? '1' : '0');
  if (serverRank()) pushProfile({ nick: getRankNickname(), show: { [g]: !!on } });
}

/** 서버에 적힌 별명·보이기를 기기에 옮긴다(다른 기기에서 바꾼 것). 서버로 다시 보내지는 않는다 */
export function applyServerProfile(p) {
  if (!p) return;
  try {
    if (p.nick) localStorage.setItem('liplab.rank.nick', p.nick);
    Object.entries(p.show || {}).forEach(([g, on]) => { if (RANK_GAMES[g]) localStorage.setItem(joinKey(g), on ? '1' : '0'); });
  } catch { /* 저장 못 해도 화면은 서버 값으로 그린다 */ }
}
/** 서버로 올릴 지금 기기 설정 */
export function localProfile() {
  const show = {};
  RANK_GAME_ORDER.forEach((g) => { show[g] = getGameRankJoined(g); });
  let nick = null;
  try { nick = localStorage.getItem('liplab.rank.nick'); } catch { /* 없음 */ }
  return { nick, show };
}

export function isBetterResult(gameId, aScore, aTime, bScore, bTime) {
  const cfg = RANK_GAMES[normalizeRankGameId(gameId)];
  if (cfg.higherIsBetter) {
    if (aScore !== bScore) return aScore > bScore;
    return (Number(aTime) || 999) < (Number(bTime) || 999);
  }
  if (aScore !== bScore) return aScore < bScore;
  return (Number(aTime) || 999) < (Number(bTime) || 999);
}

export function getGameRankRecord(gameId = 'lipread') {
  const g = normalizeRankGameId(gameId);
  const cfg = RANK_GAMES[g];
  try {
    const raw = localStorage.getItem(recordKey(g));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.bestScore === 'number') return parsed;
    }
  } catch { /* ignore */ }
  if (g === 'lipread') {
    const legacyBest = Number(localStorage.getItem('liplab.best.rank'));
    const legacyLast = Number(localStorage.getItem('liplab.rank.last'));
    const played = legacyBest > 0 || legacyLast > 0;
    if (!played) return { bestScore: null, bestTime: null, lastScore: null, lastTime: null, hasPlayed: false };
    const bestScore = Number.isFinite(legacyBest) && legacyBest > 0 ? legacyBest : cfg.defaultScore;
    const lastScore = Number.isFinite(legacyLast) && legacyLast > 0 ? legacyLast : cfg.defaultScore;
    return {
      bestScore: Math.max(bestScore, lastScore),
      bestTime: 60,
      lastScore,
      lastTime: 60,
      hasPlayed: true,
    };
  }
  if (cfg.defaultJoined) {
    return {
      bestScore: cfg.defaultScore,
      bestTime: cfg.defaultTime,
      lastScore: cfg.defaultScore,
      lastTime: cfg.defaultTime,
      hasPlayed: true,
    };
  }
  return {
    bestScore: null,
    bestTime: null,
    lastScore: null,
    lastTime: null,
    hasPlayed: false,
  };
}

/** meta.items: 이번 판 문제 id 목록(있으면 로그인한 사람은 서버 순위로 보낸다). meta.server === false 면 보내지 않는다(시연용 짧은 시간 등) */
export function saveGameRankResult(gameId, score, timeSec = 0, meta = {}) {
  const g = normalizeRankGameId(gameId);
  const cur = getGameRankRecord(g);
  const cleanScore = Math.max(0, Number(score) || 0);
  const cleanTime = Math.max(0, Number(Number(timeSec || 0).toFixed(1)));
  const isFirst = !cur.hasPlayed || cur.bestScore === null;
  const isNewBest = cleanScore > 0 && (isFirst || isBetterResult(g, cleanScore, cleanTime, cur.bestScore, cur.bestTime));
  const nextBestScore = isNewBest ? cleanScore : (cur.bestScore ?? cleanScore);
  const nextBestTime = isNewBest ? cleanTime : (cur.bestTime ?? cleanTime);
  const next = {
    bestScore: nextBestScore,
    bestTime: nextBestTime,
    lastScore: cleanScore,
    lastTime: cleanTime,
    hasPlayed: true,
  };
  try {
    localStorage.setItem(recordKey(g), JSON.stringify(next));
    if (g === 'lipread') {
      localStorage.setItem('liplab.rank.last', String(cleanScore));
      const prevLegacy = Number(localStorage.getItem('liplab.best.rank') || 0);
      if (cleanScore > prevLegacy) localStorage.setItem('liplab.best.rank', String(cleanScore));
    }
  } catch { /* ignore */ }
  if (meta.items && meta.server !== false) queueRound({ game: g, score: cleanScore, timeSec: cleanTime, items: meta.items });
  return { ...next, isNewBest };
}

/* ───────── 놀이마다 완전히 다른 30명 리그 시드 데이터 (자연스러운 분포) ───────── */
function makeSeedPlayers(nicks, scores, times) {
  return nicks.map((nick, i) => ({
    nick,
    score: scores[i],
    timeSec: times[i],
    pal: nickColorIndex(nick),
  }));
}

const SEED_BY_GAME = {
  lipread: makeSeedPlayers(
    [
      '맑은 파도 12', '봄날 산책 44', '푸른 기포 08', '따뜻한 햇살 52', '고요한 아침 19',
      '시원한 바람 63', '포근한 구름 31', '단단한 소나무 05', '산뜻한 물결 77', '은빛 별빛 28',
      '잔잔한 호수 41', '맑은 풀잎 16', '따뜻한 차 84', '푸른 하늘 23', '고요한 등대 59',
      '시원한 이슬 07', '포근한 달빛 92', '산뜻한 미소 35', '잔잔한 들판 68', '맑은 시냇물 11',
      '은빛 새벽 46', '따뜻한 저녁 73', '푸른 언덕 20', '고요한 숲길 54', '시원한 강물 89',
      '포근한 창가 15', '산뜻한 꽃잎 62', '잔잔한 빗소리 38', '맑은 오솔길 71', '단단한 조약돌 26',
    ],
    [29, 27, 26, 25, 24, 22, 21, 20, 19, 19, 18, 17, 17, 16, 15, 14, 14, 13, 13, 12, 12, 11, 11, 10, 10, 9, 9, 8, 8, 7],
    Array(30).fill(60),
    0,
  ),
  twenty: makeSeedPlayers(
    [
      '슬기로운 달빛 21', '차분한 여우 56', '맑은 책갈피 13', '고요한 서재 88', '산뜻한 열쇠 34',
      '은빛 나침반 70', '포근한 등불 04', '푸른 모래시계 49', '따뜻한 편지 62', '단단한 매듭 17',
      '시원한 돋보기 83', '잔잔한 찻잎 25', '맑은 지도 59', '봄날 메모 91', '고요한 시계탑 38',
      '산뜻한 발자국 74', '은빛 거울 10', '포근한 화분 45', '푸른 연필 67', '따뜻한 수첩 28',
      '단단한 나무결 52', '시원한 바람결 86', '잔잔한 촛불 19', '맑은 유리창 63', '고요한 벤치 40',
      '산뜻한 깃털 77', '은빛 종이배 15', '포근한 장갑 54', '푸른 우체통 81', '따뜻한 골목길 32',
    ],
    // 적게 물은 질문 수 합계 (5문제 기준, 낮을수록 상위!)
    [7, 8, 9, 9, 10, 10, 11, 11, 12, 12, 12, 13, 13, 14, 14, 14, 15, 15, 16, 16, 17, 17, 18, 18, 19, 19, 20, 21, 21, 22],
    [42.5, 48.0, 51.2, 56.8, 49.4, 58.1, 52.6, 61.3, 55.0, 60.4, 65.2, 58.9, 64.0, 61.5, 67.3, 72.1, 66.8, 73.4, 69.2, 75.0, 71.5, 78.2, 74.6, 80.1, 77.3, 83.5, 82.0, 86.4, 91.2, 94.0],
    2,
  ),
  riddle: makeSeedPlayers(
    [
      '재치있는 솔바람 30', '맑은 속담집 76', '푸른 붓글씨 12', '따뜻한 옛이야기 55', '고요한 마루 89',
      '은빛 한지 23', '산뜻한 처마 64', '포근한 장독대 07', '단단한 기와 42', '시원한 대청 81',
      '잔잔한 풍경종 16', '맑은 연꽃 59', '봄빛 까치 93', '고요한 정자 35', '푸른 대나무 72',
      '따뜻한 온돌 18', '은빛 보름달 61', '산뜻한 부채 44', '포근한 찻상 87', '단단한 맷돌 29',
      '시원한 우물가 53', '잔잔한 들녘 11', '맑은 초가 68', '고요한 돌담 37', '푸른 솔잎 74',
      '따뜻한 군밤 20', '은빛 국화 58', '산뜻한 잠자리 95', '포근한 툇마루 41', '단단한 항아리 66',
    ],
    [20, 19, 19, 18, 18, 17, 17, 16, 16, 15, 15, 15, 14, 14, 13, 13, 13, 12, 12, 11, 11, 10, 10, 9, 9, 8, 8, 7, 7, 6],
    [54.2, 58.9, 64.1, 61.0, 68.5, 65.4, 72.3, 67.8, 74.6, 70.2, 76.5, 81.0, 73.9, 82.4, 77.1, 83.6, 87.2, 80.5, 86.1, 82.9, 88.4, 84.0, 89.1, 85.7, 89.5, 86.3, 89.8, 87.5, 89.9, 90.0],
    3,
  ),
  route: makeSeedPlayers(
    [
      '길밝은 산책가 19', '푸른 나들목 62', '맑은 사거리 08', '고요한 강변길 45', '산뜻한 정류장 83',
      '은빛 골목지도 27', '포근한 모퉁이 71', '따뜻한 횡단보도 14', '단단한 이정표 56', '시원한 공원길 90',
      '잔잔한 다리목 31', '맑은 꽃길 68', '봄빛 가로수 22', '고요한 서쪽문 79', '푸른 산책로 40',
      '따뜻한 빵집앞 85', '은빛 분수대 11', '산뜻한 동네길 53', '포근한 언덕길 94', '단단한 돌계단 36',
      '시원한 지하도 73', '잔잔한 광장 17', '맑은 은행앞 60', '고요한 도서관길 48', '푸른 약국앞 82',
      '따뜻한 우체통 25', '은빛 시장입구 64', '산뜻한 덱길 09', '포근한 정문앞 51', '단단한 오르막 77',
    ],
    [8, 8, 8, 8, 7, 7, 7, 7, 7, 6, 6, 6, 6, 6, 6, 5, 5, 5, 5, 5, 4, 4, 4, 4, 4, 3, 3, 3, 2, 2],
    [32.4, 36.8, 41.5, 45.2, 39.1, 43.7, 47.9, 51.4, 56.0, 44.2, 48.6, 52.3, 57.1, 61.8, 66.4, 50.5, 55.2, 60.9, 65.4, 71.0, 56.8, 62.1, 68.5, 74.2, 79.6, 67.3, 73.8, 81.4, 78.2, 85.9],
    4,
  ),
};

const HOF_BY_GAME = {
  lipread: [
    { season: '12월 첫째 주', league: '별빛 리그 1위', nick: '맑은 파도 12', score: 34, timeSec: 60, acc: 'crown', pal: 0 },
    { season: '11월 넷째 주', league: '별빛 리그 1위', nick: '고요한 아침 19', score: 32, timeSec: 60, acc: 'beret', pal: 4 },
    { season: '11월 셋째 주', league: '별빛 리그 1위', nick: '따뜻한 햇살 52', score: 31, timeSec: 60, acc: 'glasses', pal: 3 },
    { season: '11월 둘째 주', league: '금 리그 1위', nick: '봄날 산책 44', score: 30, timeSec: 60, acc: 'cap', pal: 1 },
    { season: '11월 첫째 주', league: '금 리그 1위', nick: '푸른 기포 08', score: 29, timeSec: 60, acc: 'leaf', pal: 2 },
    { season: '10월 넷째 주', league: '은 리그 1위', nick: '시원한 바람 63', score: 28, timeSec: 60, acc: 'scarf', pal: 5 },
  ],
  twenty: [
    { season: '12월 첫째 주', league: '별빛 리그 1위', nick: '슬기로운 달빛 21', score: 6, timeSec: 39.2, acc: 'crown', pal: 2 },
    { season: '11월 넷째 주', league: '별빛 리그 1위', nick: '차분한 여우 56', score: 7, timeSec: 44.0, acc: 'glasses', pal: 3 },
    { season: '11월 셋째 주', league: '금 리그 1위', nick: '맑은 책갈피 13', score: 7, timeSec: 47.6, acc: 'beret', pal: 4 },
    { season: '11월 둘째 주', league: '금 리그 1위', nick: '고요한 서재 88', score: 8, timeSec: 49.1, acc: 'scarf', pal: 5 },
    { season: '11월 첫째 주', league: '은 리그 1위', nick: '산뜻한 열쇠 34', score: 8, timeSec: 53.4, acc: 'cap', pal: 0 },
  ],
  riddle: [
    { season: '12월 첫째 주', league: '별빛 리그 1위', nick: '재치있는 솔바람 30', score: 20, timeSec: 46.5, acc: 'crown', pal: 3 },
    { season: '11월 넷째 주', league: '별빛 리그 1위', nick: '맑은 속담집 76', score: 20, timeSec: 50.1, acc: 'leaf', pal: 4 },
    { season: '11월 셋째 주', league: '금 리그 1위', nick: '푸른 붓글씨 12', score: 19, timeSec: 53.8, acc: 'beret', pal: 5 },
    { season: '11월 둘째 주', league: '금 리그 1위', nick: '따뜻한 옛이야기 55', score: 19, timeSec: 57.2, acc: 'cap', pal: 0 },
    { season: '11월 첫째 주', league: '은 리그 1위', nick: '고요한 마루 89', score: 18, timeSec: 59.0, acc: 'glasses', pal: 1 },
  ],
  route: [
    { season: '12월 첫째 주', league: '별빛 리그 1위', nick: '길밝은 산책가 19', score: 8, timeSec: 28.9, acc: 'crown', pal: 4 },
    { season: '11월 넷째 주', league: '별빛 리그 1위', nick: '푸른 나들목 62', score: 8, timeSec: 31.4, acc: 'cap', pal: 5 },
    { season: '11월 셋째 주', league: '금 리그 1위', nick: '맑은 사거리 08', score: 8, timeSec: 34.7, acc: 'scarf', pal: 0 },
    { season: '11월 둘째 주', league: '금 리그 1위', nick: '고요한 강변길 45', score: 8, timeSec: 38.2, acc: 'leaf', pal: 1 },
    { season: '11월 첫째 주', league: '은 리그 1위', nick: '산뜻한 정류장 83', score: 7, timeSec: 36.5, acc: 'beret', pal: 2 },
  ],
};

function compareEntries(gameId, a, b) {
  const cfg = RANK_GAMES[normalizeRankGameId(gameId)];
  if (a.score !== b.score) {
    return cfg.higherIsBetter ? (b.score - a.score) : (a.score - b.score);
  }
  const ta = Number(a.timeSec) || 999;
  const tb = Number(b.timeSec) || 999;
  if (ta !== tb) return ta - tb;
  return a.isMe ? -1 : b.isMe ? 1 : 0;
}

export function getGameLeague(gameId = 'lipread', period = 'this') {
  const g = normalizeRankGameId(gameId);
  const cfg = RANK_GAMES[g];
  const joined = getGameRankJoined(g);
  const rec = getGameRankRecord(g);
  const myNick = getRankNickname();
  // 서버 순위가 생기기 전에는 다른 사람 줄을 지어내지 않는다(전시 모드만 예시 사람들)
  const seeds = isExhibit() ? (SEED_BY_GAME[g] || SEED_BY_GAME.lipread) : [];

  const includeMe = joined && rec.hasPlayed && rec.bestScore !== null;
  const base = seeds.slice(0, includeMe ? 29 : 30).map((p, i) => {
    if (period === 'last') {
      const delta = (i % 3) - 1;
      const adjScore = cfg.higherIsBetter
        ? Math.max(1, p.score + delta)
        : Math.max(5, p.score + delta);
      return {
        ...p,
        score: adjScore,
        timeSec: Number(Math.max(20, (p.timeSec || 55) + delta * 1.4).toFixed(1)),
        pal: nickColorIndex(p.nick),
        isMe: false,
      };
    }
    return { ...p, isMe: false };
  });

  if (includeMe) {
    const myScore = period === 'last'
      ? (cfg.higherIsBetter ? Math.max(1, rec.bestScore - 1) : rec.bestScore + 1)
      : rec.bestScore;
    const myTime = period === 'last'
      ? Number(((rec.bestTime || cfg.defaultTime) + 2.3).toFixed(1))
      : (rec.bestTime || cfg.defaultTime);
    base.push({
      nick: myNick,
      score: myScore,
      timeSec: myTime,
      pal: nickColorIndex(myNick),
      isMe: true,
    });
  }

  base.sort((a, b) => compareEntries(g, a, b));
  return base.map((item, idx) => ({
    ...item,
    rank: idx + 1,
    zone: idx < 5 ? 'up' : idx >= base.length - 5 ? 'keep' : 'mid',
  }));
}

export function getGameHallOfFame(gameId = 'lipread') {
  const g = normalizeRankGameId(gameId);
  if (isExhibit()) return HOF_BY_GAME[g] || HOF_BY_GAME.lipread;
  // 로그인했으면 서버가 정한 지난 주들의 1위(이름 규칙은 순위표와 같음)
  const rows = serverRank() ? cachedHof(g) : null;
  return (rows || []).map((r) => ({ season: r.week, league: r.league, nick: r.me && r.name !== '나' ? `${r.name} (나)` : r.name, score: r.score, timeSec: r.timeSec, pal: nickColorIndex(r.name) }));
}

export function getMyRankSummary(gameId = 'lipread') {
  const g = normalizeRankGameId(gameId);
  const cfg = RANK_GAMES[g];
  const joined = getGameRankJoined(g);
  const hideOthers = getRankHideOthers();
  const rec = getGameRankRecord(g);
  if (!joined || !rec.hasPlayed || rec.bestScore === null) {
    return {
      game: cfg,
      participated: false,
      rank: null,
      scoreText: '참여하기',
      zone: null,
      neighbors: [],
      inKeepZone: false,
      hideOthers,
    };
  }
  const league = getGameLeague(g, 'this');
  const meIdx = league.findIndex((p) => p.isMe);
  const inKeepZone = meIdx >= league.length - 5;
  const start = meIdx >= 0 ? Math.max(0, Math.min(league.length - 3, meIdx - 1)) : 0;
  const neighbors = meIdx >= 0 ? league.slice(start, start + 3) : [];
  return {
    game: cfg,
    participated: true,
    rank: meIdx >= 0 ? meIdx + 1 : null,
    scoreText: cfg.formatScore(rec.bestScore, rec.bestTime),
    shortScore: cfg.formatShort(rec.bestScore),
    zone: meIdx >= 0 ? league[meIdx].zone : 'mid',
    neighbors,
    inKeepZone,
    hideOthers,
    rec,
  };
}
