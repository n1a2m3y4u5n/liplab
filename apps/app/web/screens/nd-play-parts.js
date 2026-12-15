// 새 디자인 · 놀이에서 같이 쓰는 부품 (입모양 퀴즈 · 목소리 공 · 손님 응대 · 랭킹전)
// 피그마 '놀이' 페이지(16:392). 모양은 nd-play.css 의 npl- 이름이 정한다.
import { esc, at, nButton, nQuit, nDone, nAnswer, markAnswer, afterAnswer, setNTime, nPick, openPanel, closeNdOverlays } from '../nd.js';
import { FACE_SIZES, faceCam, openFaceSettings, nFacePlayer } from '../nd-face.js';
import { setSavedCam } from '../components.js';
import { mountHead3D, prefetchTrack } from './practice-3d.js';
import { say, stop as stopTts, getKnownDuration, syncSpeed } from '../tts-play.js';
import { haptic } from '../motion.js';
import { RANK_SEASON } from '../data.js';
import { isExhibit } from '../exhibit.js';
import { RANK_LEAGUES, RANK_SET_ITEMS } from './play-gm1-data.js';
import { getSavedCardSet, saveWordToCards, setRankLastScore, setRankHardWords } from './play-gm1-shared.js';
import {
  RANK_GAME_ORDER, RANK_GAMES, normalizeRankGameId, getGameLeague, getGameRankRecord,
  getGameRankJoined, setGameRankJoined, getRankNickname, applyServerProfile, localProfile,
} from './play-rank-data.js';
import { serverRank, cachedBoard, fetchBoard, fetchHof, flushRounds, syncProfile, RANK_EVENT } from '../rank-server.js';

export const isPhone = () => window.matchMedia('(max-width: 599.98px)').matches;
export const isPC = () => window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches;
/** 설정 창이나 물어보는 창이 떠 있으면 단축키를 쓰지 않는다 */
export const overOpen = () => !!document.querySelector('#overlay-root .n-over, #overlay-root .scrim');

/* ───────── 조사 ───────── */
const tail = (w) => { const c = [...String(w || '').replace(/[^가-힣]+$/, '')].pop()?.charCodeAt(0) ?? 0; return c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : -1; };
/** 보관 → 보관으로, 결과 → 결과로, 교실 → 교실로 */
export const withRo = (w) => { const t = tail(w); return `${w}${t > 0 && t !== 8 ? '으로' : '로'}`; };
/** 큰 컵 → 큰 컵을, 우유 → 우유를 */
export const withEul = (w) => `${w}${tail(w) > 0 ? '을' : '를'}`;

/* ───────── 그림 ───────── */
import { SIDE_FACE, QUIZ_ART, svg, NOISE_WORD } from './nd-play-art.js';
export { SIDE_FACE, QUIZ_ART, svg, NOISE_WORD };
/** 사람 한 명(머리와 둥근 몸). 칸을 꽉 채우고 색은 글자색을 따른다 */
export const PERSON = '<svg viewBox="0 0 98 120" preserveAspectRatio="xMidYMax meet" aria-hidden="true" fill="currentColor"><circle cx="49" cy="27.5" r="27.5"/><path d="M0 120V113.5A49 49 0 0 1 98 113.5V120Z"/></svg>';

/* ───────── 눈금 60개 (남은 시간 · 날아간 거리) ───────── */
export const nTicks = (on = 60, label = '') => `<div class="npl-ticks"${at({ role: label ? 'img' : undefined, 'aria-label': label || undefined, 'aria-hidden': label ? undefined : 'true' })} data-ticks>${Array.from({ length: 60 }, (_, i) => `<i${i < on ? ' class="is-on"' : ''}></i>`).join('')}</div>`;
export function setTicks(root, on) {
  root.querySelectorAll('[data-ticks]').forEach((el) => { [...el.children].forEach((x, i) => x.classList.toggle('is-on', i < on)); });
}
/** 같은 값을 여러 자리에(휴대폰과 PC는 놓이는 곳이 달라 두 번 그린다) */
export const setAll = (root, sel, text) => root.querySelectorAll(sel).forEach((el) => { el.textContent = text; });

/* ───────── 남은 기회 ───────── */
export const nLives = (left, total = 3) => `<span class="npl-lives" data-lives><span class="npl-lives__dots" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i${i < left ? ' class="is-on"' : ''}></i>`).join('')}</span><span class="n-t-body-b" data-lives-txt>${left}번 남았어요</span></span>`;
export function setLives(root, left) {
  root.querySelectorAll('[data-lives]').forEach((el) => {
    el.querySelectorAll('i').forEach((x, i) => x.classList.toggle('is-on', i < left));
    el.querySelector('[data-lives-txt]').textContent = `${Math.max(0, left)}번 남았어요`;
  });
}

/* ───────── 시작 화면 틀 ───────── */
/** 규칙 줄. {text, big:true} 는 휴대폰에서 빼고 {text, pc:true} 는 PC에서만 보여 준다 */
export const nRules = (list) => `<ul class="npl-rules">${list.map((r) => `<li class="n-t-body-b${r.pc ? ' npl-big' : r.big === true ? ' npl-notphone' : ''}">${esc(r.text ?? r)}</li>`).join('')}</ul>`;
export const nBest = ({ label, value, id }) => `<div class="npl-best"><span class="npl-best__label n-t-body-b" data-best-label>${esc(label)}</span><strong class="npl-best__num"${at({ id })}>${esc(value)}</strong></div>`;
/** parts: 오른쪽(아래)에 차례로 놓는 묶음. 사이는 남는 만큼 벌어진다 */
export function playStart({ title, exit, art, h, ht, parts, cls = '', topSide = '', under = '' }) {
  return `<div class="n-focus npl npl-start${cls ? ` ${cls}` : ''}" data-phase="start" style="--npl-h:${h};--npl-ht:${ht}">
    <section class="n-stage"><div class="n-topbar">${nQuit({ href: exit })}${topSide}</div><h1 class="n-stage__q n-t-title">${esc(title)}</h1>${under}<div class="npl-start__art">${art}</div></section>
    <section class="n-choose npl-start__side">${parts.filter(Boolean).join('')}</section>
  </div>`;
}

/* ───────── 끝난 화면 틀 ───────── */
/** 카드에 담을 말 목록. rows: [{text, show(여러 줄이면 배열), note}] */
export function nWords(rows, { kind = '놀이', cls = '' } = {}) {
  const saved = getSavedCardSet();
  return `<div class="npl-words${cls ? ` ${cls}` : ''}">${rows.map((r) => {
    const on = saved.has(r.text);
    const show = Array.isArray(r.show) ? r.show.map((s) => `<span>${esc(s)} </span>`).join('') : esc(r.show ?? r.text);
    return `<div class="npl-word"><p class="npl-word__txt"><span class="npl-word__main">${show}</span>${r.note ? `<span class="n-t-sub n-c-sub">${esc(r.note)}</span>` : ''}</p>${nButton({ label: on ? '담았어요' : '카드에 담기', cls: 'npl-save', disabled: on, attrs: { 'data-save': r.text, 'data-kind': kind, 'aria-label': `${r.text} ${on ? '담았어요' : '카드에 담기'}` } })}</div>`;
  }).join('')}</div>`;
}
/** '카드에 담기' 눌림. 치우는 함수를 돌려준다 */
export function bindWords(root) {
  const on = (e) => {
    const b = e.target.closest('[data-save]'); if (!b || b.disabled) return;
    saveWordToCards(b.dataset.save, b.dataset.kind);
    haptic('ok');
    b.querySelector('span').textContent = '담았어요'; b.setAttribute('aria-label', `${b.dataset.save} 담았어요`); b.disabled = true;
  };
  root.addEventListener('click', on);
  return () => root.removeEventListener('click', on);
}
/** 점수 막대. best 까지는 연한 칸, prev 를 주면 그 자리에 검은 줄 */
export function nScoreBars({ score, best = 0, prev = 0, unit = '개' }) {
  const total = Math.max(score, best); if (!total) return '';
  const cells = Array.from({ length: total }, (_, i) => `${prev && i === prev ? '<b></b>' : ''}<i${i < score ? ' class="is-on"' : ''}></i>`).join('');
  return `<div class="npl-bars${prev ? ' has-prev' : ''}${total > 24 ? ' is-many' : ''}" role="img" aria-label="이번 ${score}${unit}${best > score ? `, 최고 ${best}${unit}` : ''}">${cells}</div>`;
}
export function playDone({ title, under = '', big, unit, best = '', bestShort = '', art = '', sideTitle, side, actions, cls = '', exit = '#/play' }) {
  const bestHtml = best ? `<p class="npl-done__best n-t-body-b n-c-sub">${bestShort ? `<span class="npl-notphone">${esc(best)}</span><span class="npl-onlyphone">${esc(bestShort)}</span>` : esc(best)}</p>` : '';
  const html = nDone({ exit, title, big, unit, art: `${bestHtml}${art ? `<div class="npl-done__art">${art}</div>` : ''}`, sideTitle, side, actions, cls: `npl npl-done${cls ? ` ${cls}` : ''}` });
  return under ? html.replace('</h1>', `</h1>${under}`) : html;
}

/* ───────── 답 칸 글자 맞추기 ───────── */
/** 한 줄에 들어가는 가장 큰 글자로. sizes 는 큰 것부터 ['title','card','body'] */
export function fitAnswers(box, sizes) {
  if (!box) return;
  const texts = [...box.querySelectorAll('.n-answer__text')]; if (!texts.length) return;
  const all = ['practice', 'title', 'card', 'body-b'];
  const use = (s) => texts.forEach((t) => { all.forEach((k) => t.classList.remove(`n-t-${k}`)); t.classList.add(`n-t-${s}`); });
  texts.forEach((t) => { t.style.whiteSpace = 'nowrap'; });
  let fit = sizes[sizes.length - 1];
  for (const s of sizes) { use(s); if (texts.every((t) => t.scrollWidth <= t.parentElement.clientWidth - 23)) { fit = s; break; } }
  use(fit);
  texts.forEach((t) => { t.style.whiteSpace = ''; });
}

/* ───────── 말하는 얼굴 (빠르기와 목소리를 놀이가 정한다) ───────── */
/** el: nFacePlayer 한 덩어리. opts: text, rate, sound(함수나 값), speaker, onPlay, onEnd */
export function playFace(el, opts = {}) {
  const val = (v) => (typeof v === 'function' ? v() : v);
  const box = el.querySelector('.n-facebox'); const time = el.querySelector('.n-time'); const btn = el.querySelector('[data-n-play]');
  let ctl = null; let ok = false; let dead = false; let raf = 0; let playing = false; let turn = 0;
  const put = (p, sec = 1) => setNTime(time, { now: p >= 1 ? Math.max(1, sec) : Math.floor(sec * p), total: Math.max(1, sec), p });
  const halt = () => { turn += 1; cancelAnimationFrame(raf); playing = false; btn?.classList.remove('is-playing'); btn?.setAttribute('aria-label', '입 모양 보기'); };
  const stop = () => { halt(); ctl?.stop?.(); stopTts(); put(1); };
  const play = () => {
    const text = val(opts.text); if (!text || dead || val(opts.hold)) return; // hold: 문제 전환 카드가 덮는 동안은 시작하지 않는다
    stopTts(); halt(); playing = true; const my = turn;
    btn?.classList.add('is-playing'); btn?.setAttribute('aria-label', '멈추기');
    const rate = Number(val(opts.rate)) || 1; const sound = !!val(opts.sound);
    const known = getKnownDuration(text); const tr = ctl?.getTrack?.();
    const eff = sound && tr && known > 0 ? syncSpeed(tr.duration, known, rate) : rate;
    const sec = ok && tr ? tr.duration / eff : (known || Math.max(0.8, String(text).length * 0.2)) / rate;
    opts.onPlay?.();
    if (ok) ctl.play(eff);
    if (sound) say(text, { rate, speaker: opts.speaker });
    const t0 = performance.now();
    const end = () => { if (my !== turn) return; halt(); put(1, sec); opts.onEnd?.(); };
    const step = (now) => { if (my !== turn) return; const p = Math.min(1, (now - t0) / 1000 / sec); put(p, sec); if (p < 1) raf = requestAnimationFrame(step); else end(); };
    raf = requestAnimationFrame(step);
    setTimeout(end, sec * 1000 + 400); // 화면이 뒤로 가 그리기가 멈춰도 끝낸다
  };
  if (!opts.no3d) {
    ctl = mountHead3D(box.querySelector('canvas'), {
      text: val(opts.text) || '아', camera: faceCam(), backdrop: false,
      onState(st) {
        if (dead) return;
        if (st === 'ready') { ok = true; box.classList.add('is-ready'); play(); }
        else if (st === 'fail') { ok = false; box.classList.add('is-fail'); box.querySelector('.n-facebox__fail').hidden = false; play(); }
      },
    });
  } else { box.classList.add('is-fail'); play(); }
  const onBtn = () => (playing ? stop() : play());
  btn?.addEventListener('click', onBtn);
  return {
    play, stop, isPlaying: () => playing,
    setText(t) { halt(); ctl?.stop?.(); stopTts(); ctl?.setText?.(t); put(1); },
    /** 지금 재생을 즉시 멈추고(소리 포함) 입을 다문 얼굴로 */
    neutral() { halt(); ctl?.stop?.(); stopTts(); ctl?.neutral?.(); put(1); },
    prefetch(t) { try { prefetchTrack(t); } catch { /* 미리 만들기는 못 해도 된다 */ } },
    setCamera(v) { ctl?.setCamera?.(v); },
    destroy() { dead = true; halt(); stopTts(); ctl?.dispose?.(); ctl = null; btn?.removeEventListener('click', onBtn); },
  };
}
const STOP_NOTE = '<p class="n-t-sub n-c-sub">설정을 여는 동안 시간은 멈춰요</p>';
/** 설정 창은 톱니바퀴 위쪽에. PC는 얼굴 옆, 태블릿은 오른쪽 끝에 맞춘다 */
function placeWin(o, gear) {
  if (isPhone()) return;
  const r = gear.getBoundingClientRect(); const b = o.win.getBoundingClientRect();
  const left = isPC() ? r.right - 22 : innerWidth - 56 - b.width;
  o.win.style.left = `${Math.max(20, Math.min(left, innerWidth - b.width - 20))}px`;
  o.win.style.top = `${Math.max(20, r.top - 12 - o.win.offsetHeight)}px`;
}
/** 놀이의 보기 설정. timed 면 '설정을 여는 동안 시간은 멈춰요'를 함께 보여 준다 */
export function openPlaySettings(gear, { timed = true, hint = false, extra = '', onCam, onHint, onOpen, onClose } = {}) {
  if (gear.getAttribute('aria-expanded') === 'true') return null;
  const o = openFaceSettings({ anchor: gear, hint, extra: `${extra}${timed ? STOP_NOTE : ''}`, onCam, onHint, onOpen, onClose });
  placeWin(o, gear); return o;
}
/** 랭킹전의 보기 설정: 모두 같은 조건이라 보이는 크기만 고른다 */
export function openRankSettings(gear, { onCam, onOpen, onClose } = {}) {
  if (gear.getAttribute('aria-expanded') === 'true') return null;
  onOpen?.();
  const o = openPanel({
    title: '보기 설정', anchor: gear, width: 320, onClose,
    body: `<div class="n-win__group"><span class="n-win__label">보이는 크기</span>${nPick({ id: 'npl-cam', options: FACE_SIZES, value: faceCam(), label: '보이는 크기' })}</div>${STOP_NOTE}`,
  });
  o.win.querySelector('#npl-cam').addEventListener('n-pick', (e) => { setSavedCam(e.detail.value); onCam?.(e.detail.value); });
  placeWin(o, gear); return o;
}

/* ───────── 랭킹전 ───────── */
export const RANK_NAMES = { lipread: '입모양 퀴즈', twenty: '스무고개', riddle: '수수께끼·속담', route: '길 찾기' };
/** 경기마다 다른 말. first 는 처음 온 사람에게 보여 주는 규칙 */
export const RANK_RULES = {
  lipread: { go: '60초 경기 시작', rule: '모두 소리를 끄고 60초 동안 풀어요', first: '소리 없이 입 모양만 보고 60초 동안 풀어요' },
  twenty: { go: '5문제 경기 시작', rule: '모두 소리를 끄고 5문제를 풀어요', first: '소리 없이 입 모양과 글을 보고 5문제를 풀어요' },
  riddle: { go: '90초 경기 시작', rule: '모두 소리를 끄고 90초 동안 풀어요', first: '소리 없이 입 모양과 글을 보고 90초 동안 풀어요' },
  route: { go: '8개 경기 시작', rule: '모두 소리를 끄고 8개를 찾아요', first: '소리 없이 글과 입 모양을 보고 8개를 찾아요' },
};
export const rankScore = (game, n) => `${n}${game === 'twenty' ? '번' : '개'}`;
export const THIS_WEEK = RANK_SEASON.name.replace(/\s*시즌$/, '');
export const tierOf = (leagueName) => RANK_LEAGUES.find((l) => l.name === leagueName)?.tier ?? 1;
export const leagueAt = (tier) => RANK_LEAGUES[Math.max(0, Math.min(RANK_LEAGUES.length - 1, tier - 1))].name;
const joinKey = (g) => (g === 'lipread' ? 'liplab.rank.join' : `liplab.rank.join.${g}`);
/** 별명 보이기는 꺼진 채로 시작하고, 저절로 켜지지 않는다: 고른 적이 없으면 꺼짐으로 적어 둔다 */
export function keepNickOff() {
  try { RANK_GAME_ORDER.forEach((g) => { if (localStorage.getItem(joinKey(g)) === null) localStorage.setItem(joinKey(g), '0'); }); } catch { /* 저장 못 해도 계속 */ }
}
/** 이 경기를 해 본 적이 있는지(앱에 든 예시 점수는 치지 않는다) */
export function hasRecord(game) {
  try {
    if (localStorage.getItem(`liplab.rank.rec.${game}`)) return true;
    return game === 'lipread' && Number(localStorage.getItem('liplab.best.rank') || 0) > 0;
  } catch { return false; }
}
export const myBest = (game) => (hasRecord(game) ? getGameRankRecord(game).bestScore ?? null : null);
const SINCE = 'liplab.rank.since';
/** 처음 한 주를 적어 둔다. 이번 주에 처음 왔다면 지난 주 기록은 보여 주지 않는다 */
export const markSince = () => { try { if (!hasRecord('lipread') && !localStorage.getItem(SINCE)) localStorage.setItem(SINCE, THIS_WEEK); } catch { /* 저장 못 해도 계속 */ } };
/** 로그인했으면 서버 순위표(받아 둔 값). 없으면 null → 기기 계산 */
const srv = (game, period = 'this') => (serverRank() ? cachedBoard(normalizeRankGameId(game), period) : null);
/** 서버 순위표 줄 → 화면 줄. 내 줄이 위 몇 명 밖이면 끝에 붙인다. 내 이름은 별명을 켰으면 별명, 아니면 '나' */
const srvRows = (b) => {
  const rows = b.top.map((r) => ({ nick: r.name, score: r.score, timeSec: r.timeSec, rank: r.rank, isMe: !!r.me }));
  if (b.me && !rows.some((r) => r.isMe)) rows.push({ nick: b.me.name, score: b.me.score, timeSec: b.me.timeSec, rank: b.me.rank, isMe: true });
  return rows;
};
/** 다음 주에 올라가는 사람 수(서버: 리그 인원으로 정함, 기기: 5) */
export const rankPromote = (game, period = 'this') => { const b = srv(game, period); return b ? b.promote : 5; };
/** 남은 날(서버 값이 있으면 그것) */
/** 서버가 준 주 이름('12월 셋째 주'), 없으면 null */
export const rankWeekName = (game, period = 'this') => srv(game, period)?.week?.label ?? null;
export const rankDaysLeft = (game) => srv(game)?.week?.daysLeft ?? RANK_SEASON.daysLeft;
export const pastWeeks = (game) => {
  const b = srv(game);
  if (b) return b.myWeeks.map((w) => ({ week: w.label, league: w.league, score: w.score }));
  try { if (game !== 'lipread' || !hasRecord(game) || localStorage.getItem(SINCE) === THIS_WEEK) return []; } catch { return []; }
  return [...(RANK_SEASON.history || [])].reverse();
};
/** 지난주 구리 리그(예시). 앱에 든 지난주 줄은 이번 주와 같은 은 리그라, 5위 안에서 올라온 이야기에 맞춰 적는다 */
const LAST_COPPER = [['잔잔한 들판 68', 17], ['시원한 이슬 07', 16], ['포근한 달빛 92', 15], ['산뜻한 미소 35', 13], ['포근한 등불 04', 13], ['푸른 모래시계 49', 12], ['따뜻한 편지 62', 12], ['단단한 매듭 17', 11], ['시원한 돋보기 83', 11], ['잔잔한 찻잎 25', 10], ['맑은 지도 59', 10], ['봄날 메모 91', 9], ['고요한 시계탑 38', 9], ['산뜻한 발자국 74', 8], ['은빛 종소리 16', 8], ['푸른 우산 52', 7], ['맑은 연필 27', 7], ['따뜻한 벤치 80', 6], ['포근한 장갑 11', 6], ['잔잔한 돛단배 45', 5], ['시원한 그늘 33', 5], ['봄날 엽서 66', 4], ['고요한 골목 22', 4], ['단단한 조약돌 58', 3]];
/** 순위표 줄. 내 줄은 별명을 켰고 기록이 있을 때만 */
export function rankList(game, period = 'this') {
  const g = normalizeRankGameId(game);
  const b = srv(g, period);
  if (b) return srvRows(b);
  const past = pastWeeks(g); const lastMine = past[past.length - 1];
  const keep = getGameRankJoined(g) && hasRecord(g) && (period === 'this' || !!lastMine);
  let list = getGameLeague(g, period).filter((p) => !p.isMe || keep);
  if (period === 'last' && lastMine) {
    list = (isExhibit() ? LAST_COPPER : []).map(([nick, score]) => ({ nick, score, isMe: false }));
    if (keep) { const i = list.findIndex((p) => p.score < lastMine.score); list.splice(i < 0 ? list.length : i, 0, { nick: getRankNickname(), score: lastMine.score, isMe: true }); }
  }
  return list.map((p, i) => ({ ...p, rank: i + 1 }));
}
export const myRank = (game) => rankList(game).find((p) => p.isMe)?.rank ?? null;
/** 내가 있는 리그. 아직 기록이 없거나 이번 주에 처음 왔으면 새싹 리그부터 */
export const rankLeague = (game, period = 'this') => {
  const b = srv(game, period);
  if (b) return b.league;
  const past = pastWeeks(game);
  if (period === 'last' && past.length) return past[past.length - 1].league;
  if (!hasRecord(game) || (game === 'lipread' && !past.length)) return RANK_LEAGUES[0].name;
  return RANK_GAMES[game].league;
};
/**
 * 랭킹전 화면이 열릴 때: 남은 판 보내기 → 별명 맞추기 → 순위표(이번 주·지난주)·명예의 전당 받기.
 * 새 값이 오면 redraw() 를 부른다. 돌려주는 함수로 멈춘다.
 */
export function watchRank(getGame, redraw, { last = true, hof = true } = {}) {
  if (!serverRank()) return () => {};
  let alive = true; let timer = 0;
  const onChange = () => { if (!alive) return; clearTimeout(timer); timer = setTimeout(() => { if (alive) redraw(); }, 30); };
  window.addEventListener(RANK_EVENT, onChange);
  (async () => {
    await flushRounds();
    const p = await syncProfile(localProfile());
    if (p && alive) { const before = JSON.stringify(localProfile()); applyServerProfile(p); if (JSON.stringify(localProfile()) !== before) onChange(); }
    const g = normalizeRankGameId(getGame());
    await Promise.all([fetchBoard(g, 'this'), last ? fetchBoard(g, 'last') : null, hof ? fetchHof(g) : null]);
  })().catch(() => { /* 받지 못하면 받아 둔 값·기기 값 그대로 */ });
  return () => { alive = false; clearTimeout(timer); window.removeEventListener(RANK_EVENT, onChange); };
}
/** 경기를 바꿨을 때 그 경기 순위표 받기 */
export function fetchRankGame(game) {
  if (!serverRank()) return;
  const g = normalizeRankGameId(game);
  Promise.all([fetchBoard(g, 'this'), fetchBoard(g, 'last'), fetchHof(g)]).catch(() => {});
}
const ROUND = 'liplab.rank.round';
/** 랭킹전 한 판을 적는다. 처음이면 앱에 든 예시 점수(16)가 아니라 이번 점수가 첫 기록이 된다 */
/** server: false 면 서버 순위로 보내지 않는다(시연용 짧은 시간) */
export function saveLipRound({ score, missed, hits }, { server = true } = {}) {
  keepNickOff(); markSince();
  const first = !hasRecord('lipread') || !myBest('lipread'); const prev = first ? 0 : (myBest('lipread') || 0);
  try {
    if (first) localStorage.setItem('liplab.rank.rec.lipread', JSON.stringify({ bestScore: score, bestTime: 60, lastScore: score, lastTime: 60, hasPlayed: true }));
  } catch { /* 저장 못 해도 계속 */ }
  const idOf = new Map(RANK_SET_ITEMS.map((it) => [it.w, it.id]));
  const items = [...hits, ...missed.map((m) => m.w)].map((w) => idOf.get(w)).filter(Boolean);
  setRankLastScore(score, { items, server });
  setRankHardWords(missed.length ? missed.slice(0, 3).map((m) => m.w) : hits.slice(0, 3));
  try { sessionStorage.setItem(ROUND, JSON.stringify({ score, prev, first, missed: missed.slice(0, 3), hits: hits.slice(0, 3) })); } catch { /* 결과 화면은 저장된 점수로 그린다 */ }
}
export const lastRound = () => { try { return JSON.parse(sessionStorage.getItem(ROUND) || 'null'); } catch { return null; } };

/** 계단 위의 옆얼굴. 태블릿 순위표는 위에 글이 가까워 얼굴만 작은 쪽을 쓴다 */
const SHOULDER = SIDE_FACE.match(/<path [^>]*d="M1\.95 330[^>]*\/>/)?.[0] || '';
// 어깨(x 1.95~218.37)만 가로로 늘려 0~228 에 딱 맞춘다: 아래 단상과 옆선이 한 줄로 이어지게
const SH_X = 228 / (218.37 - 1.95);
const SHOULDER_FIT = `<g transform="scale(${SH_X.toFixed(5)} 1) translate(-1.95 0)">${SHOULDER}</g>`;
const ME_HEAD = `${svg(228, 310, `<g transform="translate(0 -20)">${SIDE_FACE.replace(SHOULDER, SHOULDER_FIT)}</g>`, 'xMidYMax meet')}${svg(228, 310, `<g transform="translate(110 310) scale(.745) translate(-110 -330)">${SIDE_FACE.replace(SHOULDER, '')}</g><g transform="translate(0 310) scale(${SH_X.toFixed(5)} .76) translate(-1.95 -330)">${SHOULDER}</g>`, 'xMidYMax meet')}`;
/** 계단. cols: [{top, name, score, me, week}] 왼쪽(낮은 칸)부터. 내 칸은 검은색이고 옆얼굴이 올라간다 */
export function nStairs(cols, { label, cls = '' }) {
  return `<div class="npl-stairs${cls ? ` ${cls}` : ''}" role="img" aria-label="${esc(label)}">${cols.map((c, i) => `<div class="npl-stair${c.me ? ' is-me' : ''}${c.ghost ? ' is-ghost' : ''}" style="--s:${i}"${c.ghost ? ' aria-hidden="true"' : ''}>${c.me ? `<span class="npl-stair__me">${ME_HEAD}</span>` : ''}<span class="npl-stair__body">${c.top ? `<strong class="n-t-title">${esc(c.top)}</strong>` : ''}<span class="npl-stair__foot">${c.name ? `<span class="npl-stair__name">${esc(c.name)}</span>` : ''}${c.low ? `<span class="npl-stair__low">${esc(c.low)}</span>` : ''}</span></span></div>`).join('')}</div>`;
}
/** '11월 셋째 주'는 좁은 화면에서 두 줄로 나뉜다 */
const twoLines = (s) => { const m = s.match(/^(\S+월) (.+)$/); return m ? `<span>${esc(m[1])} </span><span>${esc(m[2])}</span>` : `<span>${esc(s)}</span>`; };
/** 주마다 내 기록. weeks: [{label, score, now}] score 가 없으면 빈칸 */
export function nWeeks(weeks, { tall = 0, unit = '개' } = {}) {
  const top = Math.max(1, ...weeks.map((w) => w.score || 0));
  const say = weeks.filter((w) => w.score).map((w) => `${w.label} ${w.score}${unit}`).join(', ');
  return `<div class="npl-weeks" role="img" aria-label="주마다 내 기록${say ? `. ${esc(say)}` : ''}">${weeks.map((w) => `<div class="npl-week${w.now ? ' is-now' : ''}${w.score ? '' : ' is-empty'}"><span class="npl-week__bar" style="--v:${w.score ? ((w.score / top) * (tall || 1)).toFixed(3) : 0}">${w.score ? `<strong class="npl-week__num">${w.score}${unit}</strong>` : ''}</span><span class="npl-week__name">${twoLines(w.label)}</span></div>`).join('')}</div>`;
}
/** 이번 주 막대가 들어간 네 칸. now 가 없으면 이번 주도 빈칸 */
export function weekSlots(game, now, { nowLabel = '이번 주' } = {}) {
  const past = pastWeeks(game).slice(-3).map((h) => ({ label: h.week, score: h.score }));
  const list = [...past, { label: nowLabel, score: now || 0, now: true }];
  ['다음 주', '2주 뒤', '3주 뒤'].forEach((label) => { if (list.length < 4) list.push({ label, score: 0 }); });
  return list;
}
/** 별명을 켤 때만 로그인이 필요하다. 서버가 꺼진 시연에서는 그대로 켠다 */
export async function needLogin() {
  const auth = window.liplabAuth;
  if (!auth?.requireLogin) return true;
  const snap = await auth.getSession?.().catch(() => null);
  if (snap?.serverDown) return true;
  return auth.requireLogin(location.hash);
}

/* ───────── 입 모양을 보고 낱말 고르기 (입모양 퀴즈 · 랭킹전 경기) ───────── */
/** 시간은 틀린 답을 보는 동안과 설정을 여는 동안 멈춘다. best: 위쪽에 함께 보여 줄 말(점수를 받아 글을 돌려준다)
 *  calm: 놀이(랭킹전 아님) — 맞으면 1.6초 보여 주고, 틀리면 정답을 보여 준 채 '다음 문제'를 누를 때까지 멈춘다(그동안 시간도 멈춤) */
export function runLipQuiz(slot, { items, calm = false, loop = false, startSec = 60, bonus = false, no3d = false, exit, rate = 1, best, isLong = () => false, settings, hint, onDone }) {
  const OK_MS = 700; const MISS_MS = 2400; const QA = /[?&]qa=1/.test(location.search + location.hash);
  let idx = 0; let score = 0; let combo = 0; let sec = startSec; let locked = false; let review = false; let inSettings = false; let over = false;
  let timer = 0; let hold = () => {}; const missed = []; const hits = [];
  let trans = false; let qTok = 0; // trans: 전환 카드가 덮는 중(시간·답 누르기 멈춤). qTok: 문제 번호 토큰(늦게 온 것이 새 문제를 덮지 못하게)
  const TRANS_MS = 500;
  const item = () => items[idx % items.length];
  const answers = () => item().o.map((o) => nAnswer({ label: o, size: 'title' })).join('');
  const bestTxt = () => (best ? best(score) : '');
  slot.innerHTML = `<div class="n-focus npl npl-play" data-phase="play" tabindex="-1">
    <section class="n-stage" aria-label="입 모양 보기">
      <div class="n-topbar">${nQuit({ href: exit })}<p class="npl-count npl-small"><span class="npl-count__num" data-score>0개 맞혔어요</span>${best ? `<span class="n-t-sub n-c-sub" data-best>${esc(bestTxt())}</span>` : ''}</p>${best ? `<span class="npl-big n-t-body-b n-c-sub" data-best>${esc(bestTxt())}</span>` : ''}</div>
      <h1 class="n-stage__q n-t-title npl-q" data-q></h1>
      <div class="npl-clock npl-small"><span class="npl-clock__sec" data-sec>${sec}초</span>${nTicks(sec)}</div>
      ${nFacePlayer({ id: 'npl-face' })}
      ${hint ? '<p class="npl-hint n-t-sub" data-hint hidden></p>' : ''}
    </section>
    <section class="n-choose">
      <div class="npl-clock npl-big"><span class="npl-clock__sec" data-sec>${sec}초</span><span class="npl-clock__score n-t-card" data-score>0개 맞혔어요</span>${nTicks(sec)}</div>
      <div class="n-answers npl-answers" id="npl-opts" role="group" aria-label="답 고르기"></div>
    </section>
    <p class="sr-only" id="npl-say" role="status"></p>
  </div>`;
  window.scrollTo(0, 0);
  const $ = (s) => slot.querySelector(s);
  const box = $('#npl-opts'); const status = $('#npl-say');
  const tiles = () => [...box.querySelectorAll('.n-answer')];
  const paintTime = () => { setAll(slot, '[data-sec]', `${sec}초`); setTicks(slot, Math.min(60, sec)); };
  const paintHint = () => { const h = $('[data-hint]'); if (h) { h.hidden = !hint.on(); h.textContent = hint.text(item().w, item().o); } }; // 보기와 견주어 정답만 가리키는 힌트(lip-hint.js)
  const fit = () => {
    const long = box.classList.contains('is-rows');
    fitAnswers(box, isPhone() ? (long ? ['body-b'] : ['title', 'card', 'body-b']) : (long ? ['card', 'body-b'] : ['title', 'card', 'body-b']));
  };
  const show = () => {
    const long = isLong(item());
    locked = false; review = false;
    box.classList.toggle('is-rows', long);
    box.innerHTML = answers(); fit(); paintHint(); status.textContent = '';
    $('[data-q]').textContent = long ? '무슨 말일까요?' : '어떤 낱말일까요?';
    if (QA) { slot.firstElementChild.dataset.qaN = String(idx + 1); slot.firstElementChild.dataset.qaWord = item().w; } // 시험용(?qa=1 일 때만): 지금 문제 번호와 얼굴이 보여 줘야 할 말
  };
  show();
  slot.firstElementChild.focus({ preventScroll: true });
  const face = playFace($('#npl-face'), { text: () => item().w, rate, no3d, hold: () => trans });
  const facebox = $('#npl-face .n-facebox');
  const card = document.createElement('div'); card.className = 'npl-trans'; card.setAttribute('aria-hidden', 'true');
  facebox.append(card);
  const nextLabel = (n) => `${n}`;
  const finish = () => { if (over) return; over = true; destroy(); onDone({ score, missed, hits }); };
  const next = () => {
    clearTimeout(timer); hold(); if (over) return;
    idx += 1;
    if (!loop && idx >= items.length) { finish(); return; }
    // 문제가 바뀌는 순간: 이전 재생(소리 포함)을 바로 멈추고, 전환 카드로 얼굴 칸을 덮은 채 다음 입 움직임을 미리 준비한다.
    // 카드가 걷히면 새 입 움직임이 처음부터 재생된다. 카드가 덮는 동안은 시간도 멈춘다(전환 시간이 점수에 안 들어간다).
    const mine = ++qTok;
    trans = true; locked = true;
    face.neutral();
    card.innerHTML = `<span class="npl-trans__s n-t-card">다음 문제</span><strong class="npl-trans__n n-t-practice n-num">${nextLabel(idx + 1)}</strong>`;
    card.classList.add('is-on'); facebox.classList.add('is-covered');
    show(); locked = true; // show() 가 풀어 둔 답 누르기를 카드가 걷힐 때까지 다시 잠근다
    status.textContent = `다음 문제 ${idx + 1}번`;
    face.setText(item().w); face.neutral(); // 새 말을 준비한 뒤에도 입은 다문 중립 얼굴(setText 가 대표 입 모양을 잠깐 남기지 않게)
    face.prefetch(items[(idx + 1) % items.length].w);
    timer = setTimeout(() => {
      if (mine !== qTok || over) return;
      trans = false; locked = false; card.classList.remove('is-on'); facebox.classList.remove('is-covered');
      face.play();
    }, TRANS_MS);
  };
  const judge = (el) => {
    if (!el || locked || over || trans) return;
    locked = true;
    const it = item(); const picked = el.dataset.answer; const ok = picked === it.w;
    tiles().forEach((t) => { t.disabled = true; });
    markAnswer(el, ok ? 'right' : 'wrong');
    haptic(ok ? 'ok' : 'err');
    if (ok) {
      score += 1; combo += 1; hits.push(it.w);
      if (bonus && combo % 3 === 0) { sec = Math.min(startSec + 15, sec + 3); paintTime(); }
      setAll(slot, '[data-score]', `${score}개 맞혔어요`); if (best) setAll(slot, '[data-best]', bestTxt());
    } else {
      combo = 0; review = true;
      if (!missed.some((m) => m.w === it.w)) missed.push({ w: it.w, picked });
      markAnswer(tiles().find((t) => t.dataset.answer === it.w), 'reveal');
    }
    if (calm) {
      review = true; // 정답을 보는 동안은 시간이 가지 않는다
      status.textContent = ok ? '맞았어요' : `틀렸어요. 정답은 ${it.w}. 다음 문제 단추를 누르면 넘어가요`;
      hold = afterAnswer({ ok, host: slot.querySelector('.n-choose'), next });
      return;
    }
    status.textContent = ok ? '맞았어요' : `틀렸어요. 정답은 ${it.w}`;
    timer = setTimeout(next, ok ? OK_MS : MISS_MS);
  };
  const tick = setInterval(() => {
    if (over || review || inSettings || trans) return;
    sec = Math.max(0, sec - 1); paintTime();
    if (sec === 0) finish();
  }, 1000);
  const onClick = (e) => {
    const gear = e.target.closest('.n-gear');
    if (gear) { settings(gear, { onCam: (v) => face.setCamera(v), onHint: paintHint, onOpen: () => { inSettings = true; }, onClose: () => { inSettings = false; } }); return; }
    judge(e.target.closest('#npl-opts .n-answer'));
  };
  const onKey = (e) => {
    if (over || overOpen()) return;
    if (e.code === 'Space' && !e.target.closest?.('button, a')) { e.preventDefault(); face.play(); }
    else if (/^[1-4]$/.test(e.key)) judge(tiles()[Number(e.key) - 1]);
    else if (e.key === 'Enter' && locked && !trans) { e.preventDefault(); next(); }
  };
  slot.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', fit);
  function destroy() {
    over = true; qTok += 1; clearInterval(tick); clearTimeout(timer); hold(); face.destroy(); closeNdOverlays();
    slot.removeEventListener('click', onClick); document.removeEventListener('keydown', onKey); window.removeEventListener('resize', fit);
  }
  return destroy;
}
