// RK4 · 랭킹전 순위표 (피그마 '놀이' 125:3747 이번 주 · 127:3641 지난주 · 127:3946 명예의 전당)
// 다섯 사람까지는 계단(휴대폰은 막대), 나머지는 목록. 내 줄은 별명을 켠 사람에게만 보인다.
import { nButton, nEmpty, nGear, nIcon, nPick, nQuit, nSwitch, nSwitchRow, nField, openPanel, esc, appear } from '../nd.js';
import { haptic } from '../motion.js';
import { RANK_SEASON } from '../data.js';
import { RANK_GAME_ORDER, RANK_GAMES, normalizeRankGameId, getRankNickname, submitRankNickname, generateNickname, getRankHideOthers, setRankHideOthers, getGameRankJoined, setGameRankJoined, getGameHallOfFame } from './play-rank-data.js';
import { RANK_NAMES, RANK_RULES, rankScore, tierOf, leagueAt, keepNickOff, myBest, hasRecord, pastWeeks, rankList, rankLeague, rankPromote, rankDaysLeft, rankWeekName, watchRank, fetchRankGame, nStairs, nWeeks, weekSlots, needLogin, isPhone, isPC } from './nd-play-parts.js';

export const nd = true;
export const layout = 'focus';

const TABS = [{ value: 'this', label: '이번 주' }, { value: 'last', label: '지난주' }, { value: 'hof', label: '명예의 전당' }];
const nickOf = (p) => `${p.nick}${p.isMe && p.nick !== '나' ? ' (나)' : ''}`;
/** 다섯 칸보다 적으면 왼쪽(낮은 칸)을 빈 칸으로 채운다: 칸 너비·높이가 다섯 사람 판과 같게(두 사람이면 얼굴이 커져 제목을 덮었다) */
const five = (cols) => [...Array(Math.max(0, 5 - cols.length)).fill({ ghost: true }), ...cols];
const line = (a, b, c, me) => `<li class="npl-li${me ? ' is-me' : ''}"><strong class="n-t-body-b">${esc(a)}</strong><span class="n-t-body">${esc(b)}</span><strong class="n-t-body-b">${esc(c)}</strong></li>`;
const bar = (i, a, b, c, me) => `<li class="npl-hbar${me ? ' is-me' : ''}" style="--i:${i}"><strong class="n-t-body-b">${esc(a)}</strong><span class="n-t-sub-b">${esc(b)}</span><strong class="n-t-body-b">${esc(c)}</strong></li>`;

/** 탭마다 다른 글과 줄 */
function boardOf(game, tab) {
  const name = RANK_NAMES[game]; const left = `${rankDaysLeft(game)}일 남았어요`;
  if (tab === 'hof') {
    const all = getGameHallOfFame(game); const week = (h) => h.season.replace(/\s*시즌$/, '');
    const top = all.slice(0, 5); const old = all.slice(5);
    if (!all.length) return { title: '명예의 전당', sub: name, up: '', alone: '아직 명예의 전당에 오른 사람이 없어요.', stairs: '', bars: '', list: '', listName: '', cls: 'is-hof' };
    return {
      title: '명예의 전당', sub: name, up: game === 'twenty' ? '주마다 가장 적게 물어본 사람이에요' : '주마다 가장 많이 맞힌 사람이에요',
      stairs: nStairs(five([...top].reverse().map((h) => ({ top: rankScore(game, h.score), name: h.nick, low: week(h) }))), { cls: 'is-weeks', label: top.map((h) => `${week(h)} ${h.nick} ${rankScore(game, h.score)}`).join(', ') }),
      bars: top.map((h, i) => bar(i, week(h), h.nick, rankScore(game, h.score))).join(''),
      head: old.length ? '<h2 class="npl-list__head npl-notphone n-t-card">그전 주</h2>' : '',
      list: old.map((h) => line(week(h), h.nick, rankScore(game, h.score))).join(''), listName: '그전 주', cls: 'is-hof',
    };
  }
  const last = tab === 'last'; const rows = rankList(game, tab); const league = rankLeague(game, tab); const tier = tierOf(league);
  const alone = rows.every((p) => p.isMe) ? '아직 같이 겨루는 사람이 없어요. 함께 겨루는 사람이 생기면 순위가 여기에 보여요.' : '';
  const top = rows.slice(0, 5); const past = pastWeeks(game); const lastWeek = rankWeekName(game, 'last') || (past[past.length - 1] || RANK_SEASON.history?.[0])?.week || '지난주';
  const k = rankPromote(game, tab);
  const up = tier >= 5 ? '가장 높은 리그예요' : !k ? '함께 겨루는 사람이 늘면 위 리그로 올라갈 수 있어요'
    : last ? `${k}위까지 ${leagueAt(tier + 1)}로 올라갔어요` : `${k}위까지 다음 주에 ${leagueAt(tier + 1)}로 올라가요`;
  const low = !last && rows.findIndex((p) => p.isMe) >= rows.length - 5;
  return {
    alone,
    title: league, sub: last ? lastWeek : left, subPre: `${name}, `, preAll: !last, up,
    stairs: nStairs(five([...top].reverse().map((p) => ({ top: `${p.rank}위`, name: nickOf(p), low: rankScore(game, p.score), me: p.isMe }))), { label: top.map((p) => `${p.rank}위 ${nickOf(p)} ${rankScore(game, p.score)}`).join(', ') }),
    bars: top.map((p, i) => bar(i, `${p.rank}위`, nickOf(p), rankScore(game, p.score), p.isMe)).join(''),
    list: rows.slice(5).map((p) => line(`${p.rank}위`, nickOf(p), rankScore(game, p.score), p.isMe)).join(''), listName: '6위부터', cls: '',
    note: low && !alone ? '<p class="npl-list__note n-t-sub">리그는 내려가지 않아요. 월요일에 새로 시작해요</p>' : '',
  };
}

const html = (game, tab) => {
  const hidden = getRankHideOthers(); const b = boardOf(game, hidden ? 'this' : tab);
  const sub = b.subPre ? `<span${b.preAll ? '' : ' class="npl-notphone"'}>${esc(b.subPre)}</span>${esc(b.sub)}` : esc(b.sub);
  const best = myBest(game);
  return `<div class="n-focus npl npl-board${hidden ? ' is-hidden' : ''}${b.cls ? ` ${b.cls}` : ''}">
    <section class="n-stage"><div class="n-topbar">${nQuit({ href: '#/rank', label: '나가기' })}<p class="npl-topname n-t-title" aria-hidden="true">${esc(b.title)}</p>${nGear({ id: 'rb-gear', label: '순위표 설정' })}</div>
      <div class="npl-board__head"><h1 class="n-t-title">${esc(b.title)}</h1><p class="npl-board__sub n-t-body">${sub}</p>${hidden ? '' : nPick({ id: 'rb-tabs', cls: 'npl-tabs', label: '순위표 고르기', value: tab, options: TABS })}</div>
      ${hidden || b.alone ? '' : `<p class="npl-board__up npl-notphone n-t-body-b">${esc(b.up)}</p>`}
      <div class="npl-board__art">${b.alone ? `${nEmpty({ title: b.alone.split('. ')[0].replace(/\.$/, ''), subHtml: b.alone.includes('. ') ? esc(b.alone.split('. ').slice(1).join('. ')) : '', role: 'status', cls: 'npl-board__empty', small: true })}` : hidden ? nWeeks(weekSlots(game, best || 0), { unit: game === 'twenty' ? '번' : '개' }) : `${b.stairs}<ol class="npl-hbars">${b.bars}</ol>`}</div></section>
    <section class="n-choose">${hidden
    ? `<div class="npl-hid"><p class="npl-hid__txt"><strong class="n-t-body-b">다른 사람 순위를 숨겼어요</strong><span class="n-t-sub n-c-sub">내 기록만 보여요</span></p>${nButton({ label: '다시 보기', cls: 'npl-btn48', id: 'rb-show' })}</div>`
    : `${b.head || ''}<div class="npl-list" id="rb-list"${b.list ? ` tabindex="0" role="region" aria-label="${esc(b.listName)}"` : ''}><ol>${b.list}</ol>${b.note || ''}</div>${getGameRankJoined(game) || tab === 'hof' ? '' : `<div class="npl-nick"><span class="npl-nick__txt"><span class="n-t-body-b">순위표에 내 별명 보이기</span><span class="n-t-sub n-c-sub">${esc(getRankNickname())}</span></span>${nSwitch({ id: 'rb-nick', label: '순위표에 내 별명 보이기', on: false })}</div>`}`}
      <div class="npl-acts is-lean">${nButton({ label: RANK_RULES[game].go, kind: 'main', href: RANK_GAMES[game].playHref })}${nButton({ label: '경기 바꾸기', id: 'rb-game' })}</div></section>
  </div>`;
};
const pickGame = (ctx) => normalizeRankGameId(ctx?.query?.get('game') || 'lipread');
const pickTab = (ctx) => TABS.find((t) => t.value === ctx?.query?.get('tab'))?.value || 'this';

export const render = (ctx) => { keepNickOff(); return `<div id="rb-slot">${html(pickGame(ctx), pickTab(ctx))}</div>`; };

export function mount(root, ctx) {
  const slot = root.querySelector('#rb-slot'); let game = pickGame(ctx); let tab = pickTab(ctx); let win = null; let offView = null;
  /** 내 줄이 보이지 않으면 한 줄 위부터 보이게 내린다 */
  const toMine = () => {
    const list = slot.querySelector('#rb-list'); const me = list?.querySelector('.npl-li.is-me'); if (!me) return;
    const y = me.offsetTop; const h = me.offsetHeight;
    if (y + h > list.clientHeight + 2) list.scrollTop = 2 + (slot.querySelector('.npl-list__note') && !isPC() ? y - (isPhone() ? 0 : 2 * h) : y - (slot.querySelector('.npl-list__note') ? 6 : 1) * h);
  };
  const draw = (move = false) => {
    slot.innerHTML = html(game, tab); toMine();
    const q = new URLSearchParams(); if (game !== 'lipread') q.set('game', game); if (tab !== 'this') q.set('tab', tab);
    history.replaceState(history.state, '', `#/rank/board${q.size ? `?${q}` : ''}`);
    if (move) appear(slot.querySelector('.npl-board__art'));
  };
  const close = () => { offView?.(); offView = null; win?.close(); win = null; };
  const setNick = async (on, sw) => {
    const g = game;
    if (on && !(await needLogin())) { sw?.setAttribute('aria-checked', 'false'); return false; }
    setGameRankJoined(g, on); return true;
  };

  function openNick() {
    close();
    win = openPanel({
      title: '별명 바꾸기', width: 480, dim: true, onClose: () => { slot.querySelector('#rb-gear')?.focus({ preventScroll: true }); },
      body: `<form class="npl-nickform" id="rb-form">${nField({ id: 'rb-name', label: '새 별명', value: getRankNickname(), attrs: { maxlength: 14, autocomplete: 'off', enterkeyhint: 'done' } })}<p class="n-t-sub n-c-sub">진짜 이름은 적지 않는 게 좋아요</p><div class="n-btns">${nButton({ label: '다른 별명 보기', id: 'rb-dice' })}${nButton({ label: '이 별명 쓰기', kind: 'main', attrs: { type: 'submit' } })}</div></form>`,
    });
    const o = win; o.over.classList.add('npl-mid'); const input = o.win.querySelector('#rb-name');
    // 휴대폰에서 글자판이 올라오면 창을 글자판 위로 옮긴다
    const vv = window.visualViewport;
    if (vv && isPhone()) {
      const fit = () => { o.over.style.setProperty('--npl-kb', `${Math.max(0, innerHeight - vv.height - vv.offsetTop)}px`); };
      vv.addEventListener('resize', fit); fit(); offView = () => vv.removeEventListener('resize', fit);
    }
    input.focus({ preventScroll: true }); input.setSelectionRange(input.value.length, input.value.length);
    o.win.querySelector('#rb-dice').addEventListener('click', () => { input.value = generateNickname(); haptic('select'); });
    const form = o.win.querySelector('#rb-form'); let busy = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); const name = input.value.trim(); if (!name) { input.focus(); return; }
      if (busy) return; busy = true;
      const r = await submitRankNickname(name); busy = false;
      if (!r.ok) { // 서버가 거절(욕설·비하·사칭 등): 이유는 밝히지 않고 다른 별명만 부탁한다
        const field = input.closest('.n-field'); field.classList.add('is-error'); input.setAttribute('aria-invalid', 'true');
        let help = form.querySelector('#rb-name-help');
        if (!help) { help = document.createElement('p'); help.id = 'rb-name-help'; help.className = 'n-field__help'; help.setAttribute('role', 'alert'); field.append(help); input.setAttribute('aria-describedby', 'rb-name-help'); }
        help.innerHTML = `${nIcon('alert')}<span>다른 별명을 써 주세요</span>`;
        input.focus(); return;
      }
      close(); draw();
    });
    input.addEventListener('input', () => { input.removeAttribute('aria-invalid'); input.closest('.n-field').classList.remove('is-error'); form.querySelector('#rb-name-help')?.remove(); input.removeAttribute('aria-describedby'); });
  }
  function openSettings(gear) {
    if (gear.getAttribute('aria-expanded') === 'true') return;
    win = openPanel({
      title: '순위표 설정', anchor: gear, width: 376,
      body: `<div class="npl-set"><span class="npl-set__txt"><span class="n-t-body-b">내 별명</span><span class="n-t-sub n-c-sub">${esc(getRankNickname())}</span></span>${nButton({ label: '바꾸기', id: 'rb-rename', cls: 'npl-btn48' })}</div>${nSwitchRow({ id: 'rb-show-me', label: '순위표에 내 별명 보이기', on: getGameRankJoined(game) })}${nSwitchRow({ id: 'rb-others', label: '다른 사람 순위 보이기', on: !getRankHideOthers() })}`,
    });
    win.over.classList.add('npl-boardset');
    const o = win;
    if (!isPhone()) { const r = gear.getBoundingClientRect(); o.win.style.left = `${Math.max(20, r.right - o.win.offsetWidth)}px`; o.win.style.top = `${r.bottom + 12}px`; }
    o.win.querySelector('#rb-rename').addEventListener('click', openNick);
    o.win.addEventListener('n-switch', async (e) => {
      haptic('select');
      if (e.target.closest('#rb-others')) setRankHideOthers(!e.detail.on);
      else if (!(await setNick(e.detail.on, e.target.closest('[data-n-switch]')))) return;
      draw(); slot.querySelector('#rb-gear')?.setAttribute('aria-expanded', String(win === o && o.over.isConnected));
    });
  }
  function openGames(btn) {
    if (btn.getAttribute('aria-expanded') === 'true') return;
    win = openPanel({ title: '경기 바꾸기', anchor: btn, width: 472, body: nPick({ id: 'rb-pick', cls: 'npl-pick4', label: '경기 고르기', value: game, options: RANK_GAME_ORDER.map((g) => ({ value: g, label: RANK_NAMES[g] })) }) });
    const o = win;
    if (!isPhone()) { const r = btn.getBoundingClientRect(); o.win.style.left = `${isPC() ? r.left - 12 : r.left}px`; o.win.style.top = `${Math.max(20, r.top - (isPC() ? 8 : 16) - o.win.offsetHeight)}px`; }
    o.win.addEventListener('n-pick', (e) => { game = normalizeRankGameId(e.detail.value); haptic('select'); close(); draw(true); fetchRankGame(game); slot.querySelector('#rb-game')?.focus({ preventScroll: true }); });
  }

  slot.addEventListener('n-pick', (e) => {
    if (!e.target.closest('#rb-tabs')) return;
    tab = e.detail.value; haptic('select'); draw(true); slot.querySelector(`#rb-tabs [data-value="${tab}"]`)?.focus({ preventScroll: true });
  });
  slot.addEventListener('n-switch', async (e) => {
    const sw = e.target.closest('#rb-nick'); if (!sw) return;
    haptic('select'); if (await setNick(e.detail.on, sw)) { draw(); slot.querySelector('#rb-gear')?.focus({ preventScroll: true }); }
  });
  slot.addEventListener('click', (e) => {
    const gear = e.target.closest('#rb-gear'); if (gear) { openSettings(gear); return; }
    const btn = e.target.closest('#rb-game'); if (btn) { openGames(btn); return; }
    if (e.target.closest('#rb-show')) { setRankHideOthers(false); draw(true); slot.querySelector('#rb-gear')?.focus({ preventScroll: true }); }
  });
  toMine();
  // 로그인했으면 서버 순위를 받아 다시 그린다(설정 창이 열려 있으면 닫힌 뒤 다음 값에서)
  const stop = watchRank(() => game, () => { if (!win?.over?.isConnected) draw(); });
  return () => { stop(); close(); };
}
