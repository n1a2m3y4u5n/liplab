// 새 디자인 · 놀이 네 개가 같이 쓰는 부품 (스무고개 · 수수께끼·속담 · 길 찾기 · 소리 숨은그림)
// 피그마 '놀이' 페이지(16:392). 모양은 nd-play2.css 의 np2- 이름이 정한다.
import { esc, at, nIcon, nButton, nQuit, nTime, setNTime, nRound, nGear, nPick, nDone, nSwitchRow } from '../nd.js';
import { rrPlay } from './nd-round-card.js'; // 틀린 문항 다시 듣기(RESULT4)
import { nFaceBox, bindFace, openFaceSettings, faceSpeed } from '../nd-face.js';
import { getKnownDuration } from '../tts-play.js';
import { getAutoplayEnabled } from '../components.js';
import { haptic } from '../motion.js';
import { isHardWordSaved, toggleSaveHardWord } from './play-gm2-common.js';

export const EXIT = '#/play';
/** 설정 창이나 물어보는 창이 떠 있으면 단축키를 쓰지 않는다 */
export const overOpen = () => !!document.querySelector('#overlay-root .n-over, #overlay-root .scrim');

/* ───────── 조사 ───────── */
import { tail, was } from './play-twenty-core.js';
export { was };
/** 수박 → 수박을, 사과 → 사과를 */
export const eul = (w) => `${w}${tail(w) ? '을' : '를'}`;
/** “연꽃”을, “사과”를 */
export const eulQuote = (w) => `“${w}”${tail(w) ? '을' : '를'}`;

/* ───────── 글을 보일지 (설정 창의 '대답 글 보기' 들) ───────── */
export function textShown(game) { try { return localStorage.getItem(`liplab.play2.text.${game}`) !== '0'; } catch { return true; } }
export function setTextShown(game, on) { try { localStorage.setItem(`liplab.play2.text.${game}`, on ? '1' : '0'); } catch { /* 저장 못 해도 계속 */ } }

/* ───────── 몇 개 했는지: 점(문제)이나 지도 핀(찾은 곳) ───────── */
const PIN = 'M15 40C15 40 0 24 0 15C0 6.7 6.7 0 15 0C23.3 0 30 6.7 30 15C30 24 15 40 15 40ZM15 9C11.7 9 9 11.7 9 15C9 18.3 11.7 21 15 21C18.3 21 21 18.3 21 15C21 11.7 18.3 9 15 9Z';
export const nPin = (state = 'on') => (state === 'miss'
  ? '<svg class="np2-pin is-miss" viewBox="0 0 30 40" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M15 38.6C11.6 34.8 1 22.8 1 15C1 7.3 7.3 1 15 1C22.7 1 29 7.3 29 15C29 22.8 18.4 34.8 15 38.6ZM15 10C12.2 10 10 12.2 10 15C10 17.8 12.2 20 15 20C17.8 20 20 17.8 20 15C20 12.2 17.8 10 15 10Z"/></svg>'
  : `<svg class="np2-pin is-${state}" viewBox="0 0 30 40" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${PIN}"/></svg>`);
/** marks: 'on' 했음 | 'miss' 틀림 | 'now' 지금 | 'rest' 남음 */
export function nMarks(marks, { pin = false } = {}) {
  return `<span class="np2-dots${pin ? ' is-pins' : ''}" aria-hidden="true">${marks.map((m) => {
    if (pin) return nPin(m === 'now' ? 'rest' : m);
    return m === 'now' ? '<b class="n-t-title">?</b>' : `<i class="is-${m}"></i>`;
  }).join('')}</span>`;
}
/** 휴대폰·태블릿은 위쪽 줄 오른쪽에 '2개 ●●?●', PC는 고르는 쪽 위에 '2개 맞혔어요'. side 는 PC 쪽 */
export function nCount({ n, unit = '개', say = '맞혔어요', marks = [], pin = false, note = '' }, side = false) {
  const right = note ? `<span class="np2-note n-t-body-b n-num" data-np2-note>${esc(note)}</span>` : nMarks(marks, { pin });
  return side
    ? `<div class="np2-count is-side"><p class="n-t-title">${n}${unit} ${esc(say)}</p>${right}</div>`
    : `<div class="np2-count is-top"><span class="np2-count__n">${n}${unit}<span class="sr-only"> ${esc(say)}</span></span>${right}</div>`;
}
/** 문제 수와 맞은 기록으로 점을 만든다 */
export const marksOf = (done, total, now = true) => Array.from({ length: total }, (_, i) => (i < done.length ? (done[i] ? 'on' : 'miss') : i === done.length && now ? 'now' : 'rest'));
export const topbar = (right = '', title = '') => `<div class="n-topbar np2-top">${nQuit({ href: EXIT })}${title ? `<h1 class="n-stage__q n-t-title">${esc(title)}</h1>` : ''}${right}</div>`;

/* ───────── 말하는 얼굴 + 아래쪽 글 칸 ───────── */
/** bubble: 글 칸 HTML(없으면 빈 글자). left: 재생 줄 왼쪽에 둘 것, under: 얼굴과 시간 줄 사이 */
export function faceBlock({ id, bubble = '', left = '', under = '', playLabel = '입 모양 보기' }) {
  return `<div class="n-faceplayer np2-face" id="${esc(id)}"><div class="np2-face__box">${nFaceBox()}<div class="np2-bubble" data-np2-bubble role="status"${bubble ? '' : ' hidden'}>${bubble}</div></div>${under}<div class="np2-play">${nTime({ now: '0:01', total: '0:01', p: 1 })}<div class="n-playrow">${left}${nRound({ label: playLabel, attrs: { 'data-n-play': true } })}${nGear({ label: '보기 설정' })}</div></div></div>`;
}
export function setBubble(root, html) {
  const b = root.querySelector('[data-np2-bubble]'); if (!b) return;
  b.innerHTML = html || ''; b.hidden = !html;
}
const guess = (text) => Math.max(0.1, (getKnownDuration(text) || Math.max(0.8, String(text || '').length * 0.22)) / (Number(faceSpeed()) || 1));
/** bindFace 에 놀이가 쓰는 설정 창(글 보기 스위치)을 붙인다. opts.textLabel 이 있으면 스위치 한 줄이 더 있다 */
export function playFace(el, { text, sound, game, textLabel = '', textOn, onText, onSettingsOpen, onSettingsClose, onEnd, autoplay, ownGear = false }) {
  const val = (v) => (typeof v === 'function' ? v() : v);
  const time = el.querySelector('.n-time');
  const rest = () => { const s = guess(val(text)); setNTime(time, { now: s, total: s, p: 1 }); };
  const face = bindFace(el, { text, sound, settings: false, autoplay, onReady: (ok) => { if (!ok && (autoplay ?? getAutoplayEnabled())) face.play(); }, onEnd: () => { rest(); onEnd?.(); } });
  const gear = el.querySelector('.n-gear');
  const onGear = () => {
    if (gear.getAttribute('aria-expanded') === 'true') return;
    const o = openFaceSettings({
      anchor: gear, onCam: (v) => face.setCamera(v), onOpen: onSettingsOpen, onClose: onSettingsClose,
      extra: textLabel ? nSwitchRow({ id: 'np2-text', label: textLabel, on: textOn ? textOn() : textShown(game) }) : '',
    });
    o.win.querySelector('#np2-text')?.addEventListener('n-switch', (e) => { setTextShown(game, e.detail.on); onText?.(e.detail.on); });
  };
  if (!ownGear) gear?.addEventListener('click', onGear);
  rest();
  return {
    ...face,
    stop() { face.stop(); rest(); },
    say(t, { play = true } = {}) { face.setText(t ?? val(text)); rest(); if (play) face.play(); },
    destroy() { gear?.removeEventListener('click', onGear); face.destroy(); },
  };
}

/* ───────── 시작 화면 ───────── */
/** groups: [{label, hideLabel, html}] 고르는 묶음, facts: [{text, pc:true(PC에서만)}] */
export function startFrame({ title, art, record, groups = [], facts = [], start, links = '', cls = '' }) {
  return `<div class="n-focus np2 np2-start${cls ? ` ${cls}` : ''}" data-phase="start">
    <section class="n-stage">${topbar('', title)}<div class="np2-start__art">${art}</div></section>
    <section class="n-choose">
      <p class="np2-record"><span class="n-t-body-b n-c-sub">${esc(record.label)}</span><strong class="np2-record__v n-num">${esc(record.value)}</strong></p>
      <div class="np2-groups">${groups.map((g) => `<div class="np2-group">${g.label ? `<span class="np2-group__label n-t-body-b n-c-sub${g.pcLabel ? ' is-pc' : ''}">${esc(g.label)}</span>` : ''}${g.html}</div>`).join('')}</div>
      <ul class="np2-facts">${facts.map((f) => `<li class="n-t-body-b${f.pc ? ' is-pc' : ''}">${esc(f.text)}</li>`).join('')}</ul>
      <div class="np2-go">${nButton({ label: start.label, kind: 'main', id: start.id, block: true })}${links}</div>
    </section>
  </div>`;
}
export const boardLink = (game) => nButton({ label: '순위표 보기', kind: 'plain', href: `#/rank/board?game=${game}`, block: true });
export const pick = ({ id, label, options, value }) => nPick({ id, label, options, value });

/* ───────── 끝난 화면 ───────── */
/** rows: [{text, show(보일 글, 줄바꿈은 배열), note}] */
export function wordRows(rows, { kind = '놀이' } = {}) {
  return `<div class="np2-words is-plain">${rows.map((r) => {
    const on = isHardWordSaved(r.text);
    const show = Array.isArray(r.show) ? r.show.map((s) => `<span>${esc(s)}</span>`).join(' ') : esc(r.show ?? r.text);
    return `<div class="np2-word${r.long ? ' is-long' : ''}"><p class="np2-word__t${r.note ? ' has-pick' : ''}"><span class="np2-word__main ${r.long ? 'n-t-body-b' : 'n-t-card'}">${show}</span>${r.note ? `<span class="nw-pick">${esc(r.note)}</span>` : ''}</p>${r.say?.length ? rrPlay(`${r.say.join(', ')} 다시 듣기`, r.say) : ''}${nButton({ label: on ? '담았어요' : '카드에 담기', cls: 'np2-save', attrs: { 'data-np2-save': r.text, 'data-kind': kind, 'aria-pressed': String(on), 'aria-label': `${r.text} 카드에 담기` } })}</div>`;
  }).join('')}</div>`;
}
/**
 * marks: 그림 조각들 [{html, ok}] — 한 번에 맞힌 것이 앞에 온다. prev 를 주면 그 개수 뒤에 검은 줄(지난 최고 기록)
 * bestAt: 'title' 휴대폰에서 제목 아래 | 'big' 큰 숫자와 같은 줄
 */
export function doneFrame({ title, big, unit, best = '', marks, prev = 0, sayMarks = '', sideTitle, side, links = '', cls = '', bestAt = 'title', act = null }) {
  const list = [...marks].sort((a, b) => Number(b.ok) - Number(a.ok)).map((m) => m.html);
  if (prev > 0 && prev < list.length) list.splice(prev, 0, '<b class="np2-bar"></b>');
  return nDone({
    exit: EXIT, title, big, unit, sideTitle, cls: `np2 np2-done is-best-${bestAt}${prev ? ' has-prev' : ''}${cls ? ` ${cls}` : ''}`,
    art: `${best ? `<p class="np2-best n-t-body-b n-c-sub n-num">${esc(best)}</p>` : ''}<div class="np2-marks" role="img" aria-label="${esc(sayMarks)}">${list.join('')}</div>`,
    side: `${side}${links}`,
    // act: 판 끝 분석이 고른 다음 할 것 하나(RESULT4). 있으면 주 단추로, '한 판 더 하기'는 둘째로(나가기는 위 X)
    actions: act ? [act, { label: '한 판 더 하기', id: 'np2-again' }] : [{ label: '한 판 더 하기', id: 'np2-again' }, { label: '나가기', href: EXIT }],
  });
}
/** '카드에 담기' 눌림. 한 번 더 누르면 뺀다 */
export function onSaveClick(e) {
  const b = e.target.closest?.('[data-np2-save]'); if (!b) return false;
  const on = toggleSaveHardWord(b.dataset.np2Save, b.dataset.kind);
  b.setAttribute('aria-pressed', String(on)); b.querySelector('span').textContent = on ? '담았어요' : '카드에 담기';
  haptic('select');
  return true;
}
/** 끝난 화면 제목: 모두 맞힘 > 새 최고 기록 > 보통 */
export const doneTitle = ({ all, isNew, plain }) => (all ? '하나도 안 틀렸어요!' : isNew ? '새 최고 기록이에요!' : plain);
export { esc, at, nIcon };
/** 답 글자를 한 줄에 들어가는 가장 큰 크기로. 모든 칸이 같은 크기를 쓴다 */
export function fitLine(box, sel = '.n-answer__text', sizes = ['title', 'card', 'body-b']) {
  const els = [...(box?.querySelectorAll(sel) ?? [])]; if (!els.length) return;
  const use = (s) => els.forEach((t) => { ['title', 'card', 'body-b'].forEach((k) => t.classList.toggle(`n-t-${k}`, k === s)); });
  for (const s of sizes) { use(s); if (els.every((t) => t.scrollWidth <= t.parentElement.clientWidth - 24)) return; }
}
