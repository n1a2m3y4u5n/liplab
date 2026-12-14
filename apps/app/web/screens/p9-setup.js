// P9-1 · 내 상황 만들기: 상황을 자유롭게 적는 큰 칸이 주인공. 그 아래 '선택해서 더하기'는 모두 선택 사항이다.
// 길이와 어렵기는 '대화 설정', 전에 만든 것은 '전에 만든 상황' 창에 있다.
import { nHead, nRow, nButton, nIcon, nPick, openPanel, esc } from '../nd.js';
import { get } from './dc1-extra.js';
import { p9State, getSavedSituations } from './p9-data.js';
import { nkSide, nkCloseX } from './nd-talk-parts.js';
import {
  MAX_TEXT, MAX_ITEMS, PLACE_CHIPS, WHO_CHIPS, TONES, ENVS, HEARINGS, GOALS, EXAMPLES,
  emptySetup, canMake, piiNotice, fromSaved, hearingFromProfile,
} from './situation-input.js';

export const nd = true;

const LENGTHS = [{ value: '4', label: '짧게' }, { value: '8', label: '보통' }, { value: '12', label: '길게' }];
const LEVELS = [{ value: 'auto', label: '내 수준' }, { value: 'easy', label: '쉽게' }, { value: 'normal', label: '보통' }, { value: 'hard', label: '어렵게' }];

/** 입력 상태. 처음 열 때 내 정보의 쓰는 기기로 '내 청취 방식'을 채운다 */
export const setupOf = () => {
  if (!p9State.setup) {
    p9State.setup = emptySetup();
    p9State.setup.hearing = hearingFromProfile(get('lv0', ''));
  }
  return p9State.setup;
};
export const readyToMake = () => canMake(setupOf());

const turnsNow = () => { const n = Number(p9State.turns) || 8; return n <= 4 ? '4' : n >= 12 ? '12' : '8'; };
const lengthLabel = () => LENGTHS.find((l) => l.value === turnsNow()).label;

/* ───────── 칩 ───────── */
const chip = (label, on, attrs = '') => `<button type="button" class="nk-chip n-t-body-b" aria-pressed="${on}"${attrs}>${esc(label)}</button>`;
const chips = (key, list, value) => list.map((l) => chip(l, Array.isArray(value) ? value.includes(l) : value === l, ` data-chip="${key}" data-v="${esc(l)}"`)).join('');
/** 직접 적어 더하는 칸(여러 개): 적은 말은 칩으로 쌓이고 × 로 뺀다 */
const adder = (key, label, ph, max, items) => `<div class="nk-adder" data-adder="${key}">
  <div class="nk-adder__row"><input class="n-input nk-adder__in" type="text" maxlength="${max}" enterkeyhint="done" placeholder="${esc(ph)}" aria-label="${esc(label)}" data-adder-in="${key}">${nButton({ label: '더하기', attrs: { 'data-adder-add': key } })}</div>
  <div class="nk-chips" data-adder-list="${key}">${items.map((v, i) => addedChip(key, v, i)).join('')}</div></div>`;
const addedChip = (key, v, i) => `<span class="nk-chip is-added n-t-body-b"><span>${esc(v)}</span><button type="button" class="nk-chip__x" data-adder-del="${key}" data-i="${i}" aria-label="${esc(`${v} 빼기`)}">${nIcon('close')}</button></span>`;
const group = (id, title, body) => `<div class="nk-group" role="group" aria-labelledby="nk-g-${id}"><h3 class="n-t-body-b" id="nk-g-${id}">${esc(title)}</h3>${body}</div>`;
const shortIn = (key, ph, v) => `<input class="n-input nk-short" type="text" maxlength="20" placeholder="${esc(ph)}" aria-label="${esc(ph)}" data-short="${key}" value="${esc(PLACE_CHIPS.includes(v) || WHO_CHIPS.includes(v) ? '' : v)}">`;

export function render() {
  const n = getSavedSituations().length;
  const s = setupOf();
  return `<div class="n-page nk-make nk-free">
    ${nHead({ title: '내 상황 만들기', back: '#/practice/situation', side: n ? `<button type="button" class="nk-past n-t-sub-b" data-saved aria-haspopup="dialog">${nIcon('talk')}<span>전에 만든 상황</span></button>` : '' })}
    <section class="nk-free__main">
      <label class="n-t-title nk-free__label" for="nk-text">어떤 상황인지 편하게 적어 주세요</label>
      <div class="nk-free__box">
        <textarea class="nk-free__area n-t-card" id="nk-text" rows="5" maxlength="${MAX_TEXT}" placeholder="${esc(EXAMPLES[0])}" aria-describedby="nk-pii">${esc(s.text)}</textarea>
        <div class="nk-free__foot"><button type="button" class="n-btn nk-free__mic" id="nk-dict" aria-pressed="false" hidden>${nIcon('mic')}<span>말해서 적기</span></button><span class="nk-free__count n-t-sub n-c-sub" id="nk-count" aria-hidden="true">${s.text.length}/${MAX_TEXT}</span></div>
      </div>
      <p class="nk-pii n-t-body-b" id="nk-pii" role="status" hidden></p>
    </section>
    <section class="nk-more" aria-labelledby="nk-more-t">
      <h2 class="n-t-card" id="nk-more-t">선택해서 더하기</h2>
      ${group('place', '장소', `<div class="nk-chips">${chips('place', PLACE_CHIPS, s.place)}</div>${shortIn('place', '직접 쓰기', s.place)}`)}
      ${group('who', '상대', `<div class="nk-chips">${chips('who', WHO_CHIPS, s.who)}</div>${shortIn('who', '직접 쓰기', s.who)}`)}
      ${group('wants', '내가 하고 싶은 말', adder('wants', '내가 하고 싶은 말', '예: 약 먹는 법을 글로 받고 싶어요', 40, s.wants))}
      ${group('goal', '대화 목표', `<div class="nk-chips">${chips('goal', GOALS, s.goal)}</div>`)}
      ${group('tone', '상대 말투', `<div class="nk-chips">${chips('tone', TONES, s.tone)}</div>`)}
      ${group('env', '듣기 환경', `<div class="nk-chips">${chips('env', ENVS, s.env)}</div>`)}
      ${group('hearing', '내 청취 방식', `<div class="nk-chips">${chips('hearing', HEARINGS, s.hearing)}</div>`)}
      ${group('words', '꼭 들어갈 낱말', adder('words', '꼭 들어갈 낱말', '예: 처방전', 12, s.words))}
    </section>
    <div class="nk-make__rows">${nRow({ icon: 'gear', label: '대화 설정', note: `${lengthLabel()} 길이`, attrs: { 'data-set': true, 'aria-haspopup': 'dialog' } })}${n ? nRow({ icon: 'talk', label: '전에 만든 상황', note: `${n}개`, attrs: { 'data-saved': true, 'aria-haspopup': 'dialog' } }) : ''}</div>
    <div class="nk-make__acts">${nButton({ label: '대화 만들기', kind: 'main', id: 'nk-make', attrs: { 'aria-disabled': String(!canMake(s)) } })}${nButton({ label: '대화 설정', icon: 'gear', cls: 'nk-make__set', attrs: { 'data-set': true, 'aria-haspopup': 'dialog' } })}</div>
  </div>`;
}

export function mount(root, ctx) {
  const s = setupOf();
  const make = root.querySelector('#nk-make');
  const area = root.querySelector('#nk-text');
  const count = root.querySelector('#nk-count');
  const pii = root.querySelector('#nk-pii');
  const sync = () => {
    make.setAttribute('aria-disabled', String(!canMake(s)));
    count.textContent = `${s.text.length}/${MAX_TEXT}`;
    const note = piiNotice(s); pii.hidden = !note; pii.textContent = note;
  };
  const fit = () => { area.style.height = 'auto'; area.style.height = `${Math.min(area.scrollHeight + 2, window.innerHeight * 0.5)}px`; };

  /* 예시 문구가 몇 초마다 바뀐다(적기 시작하거나 칸에 들어가면 멈춘다). 움직임이 아니라 글만 바뀐다 */
  let ex = 0; let timer = 0;
  const rotate = () => { ex = (ex + 1) % EXAMPLES.length; area.placeholder = EXAMPLES[ex]; };
  const play = () => { stop(); if (!area.value && document.activeElement !== area) timer = window.setInterval(rotate, 4500); };
  const stop = () => { window.clearInterval(timer); timer = 0; };
  area.addEventListener('focus', stop);
  area.addEventListener('blur', play);
  area.addEventListener('input', () => { s.text = area.value; sync(); fit(); if (area.value) stop(); });
  play();

  /* 말해서 적기: 우리 서버 인식기나 기기 안 인식이 될 때만 보인다 */
  const dict = root.querySelector('#nk-dict'); let ctl = null;
  import('../speak-heard.js').then(async (m) => {
    if (!(await m.heardPossible())) return; // available() 는 화면을 열 때 부르지 않는다(헤드리스 Chromium 렌더러가 죽음)
    dict.hidden = false; let asking = false;
    dict.addEventListener('click', async () => {
      if (ctl) { ctl.stop(); return; }
      if (asking) return;
      asking = true; const mode = await m.heardMode(); asking = false;
      if (mode === 'none') { dict.hidden = true; pii.hidden = false; pii.textContent = '이 기기에서는 말해서 적기를 쓸 수 없어요. 글로 써 주세요'; return; }
      dict.setAttribute('aria-pressed', 'true'); dict.querySelector('span').textContent = '다 말했어요';
      ctl = m.listen({
        mode,
        onEnd: (res) => {
          ctl = null; dict.setAttribute('aria-pressed', 'false'); dict.querySelector('span').textContent = '말해서 적기';
          if (res.error === 'denied' || res.error === 'nomic') { pii.hidden = false; pii.textContent = '마이크를 쓸 수 없어서 말해서 적기는 쉬어요'; return; }
          if (!res.text) return;
          area.value = `${area.value}${area.value && !/\s$/.test(area.value) ? ' ' : ''}${res.text}`.slice(0, MAX_TEXT);
          s.text = area.value; stop(); sync(); fit(); area.focus();
        },
      });
    });
  }).catch(() => {});

  /* 칩 고르기: 한 가지만 고르는 곳은 다시 누르면 풀린다. 듣기 환경은 여러 개 */
  const paint = (key) => root.querySelectorAll(`[data-chip="${key}"]`).forEach((b) => {
    const v = b.dataset.v; const cur = s[key === 'env' ? 'env' : key];
    b.setAttribute('aria-pressed', String(Array.isArray(cur) ? cur.includes(v) : cur === v));
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-chip]'); if (!b) return;
    const key = b.dataset.chip; const v = b.dataset.v;
    if (key === 'env') s.env = s.env.includes(v) ? s.env.filter((x) => x !== v) : [...s.env, v];
    else { s[key] = s[key] === v ? '' : v; const inp = root.querySelector(`[data-short="${key}"]`); if (inp) inp.value = ''; }
    paint(key); sync();
  });
  root.querySelectorAll('[data-short]').forEach((inp) => inp.addEventListener('input', () => {
    const key = inp.dataset.short; s[key] = inp.value.trim(); paint(key); sync();
  }));

  /* 여러 개 더하기(내가 하고 싶은 말 · 꼭 들어갈 낱말) */
  const redraw = (key) => {
    root.querySelector(`[data-adder-list="${key}"]`).innerHTML = s[key].map((v, i) => addedChip(key, v, i)).join('');
    sync();
  };
  const add = (key) => {
    const inp = root.querySelector(`[data-adder-in="${key}"]`); const v = inp.value.trim().replace(/\s+/g, ' ');
    if (!v || s[key].includes(v) || s[key].length >= MAX_ITEMS) { inp.focus(); return; }
    s[key] = [...s[key], v]; inp.value = ''; redraw(key); inp.focus();
  };
  root.querySelectorAll('[data-adder-add]').forEach((b) => b.addEventListener('click', () => add(b.dataset.adderAdd)));
  root.querySelectorAll('[data-adder-in]').forEach((inp) => inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(inp.dataset.adderIn); } }));
  root.addEventListener('click', (e) => {
    const x = e.target.closest('[data-adder-del]'); if (!x) return;
    const key = x.dataset.adderDel; s[key] = s[key].filter((_, i) => i !== Number(x.dataset.i)); redraw(key);
    root.querySelector(`[data-adder-in="${key}"]`).focus();
  });

  make.addEventListener('click', () => {
    if (!canMake(s)) { area.focus(); return; }
    p9State.otherRole = s.who; p9State.myRole = '';
    p9State.swapped = {}; p9State.completedOnce = false; p9State.customTurns = null; p9State.genPromise = null;
    ctx.go('#/practice/my-situation/loading');
  });

  const openSet = (anchor) => {
    const phone = window.matchMedia('(max-width: 599.98px)').matches;
    const o = openPanel({
      title: '대화 설정', anchor, width: 480,
      body: `<div class="n-win__group"><span class="n-win__label">길이</span>${nPick({ id: 'nk-len', options: LENGTHS, value: turnsNow(), label: '길이' })}</div><div class="n-win__group"><span class="n-win__label">어렵기</span>${nPick({ id: 'nk-lev', options: LEVELS, value: p9State.level || 'auto', label: '어렵기' })}</div>`,
    });
    o.over.classList.add('nk-set'); nkCloseX(o);
    if (!phone) { // 단추 바로 위, 왼쪽을 맞춘다
      const r = anchor.getBoundingClientRect(); const w = o.win.getBoundingClientRect();
      o.win.style.left = `${Math.max(20, Math.min(r.left, innerWidth - w.width - 20))}px`;
      o.win.style.top = `${Math.max(20, r.top - 12 - w.height)}px`;
    }
    o.win.querySelector('#nk-len').addEventListener('n-pick', (e) => {
      p9State.turns = Number(e.detail.value); p9State.length = p9State.turns <= 4 ? 'short' : 'long';
      const note = root.querySelector('.nk-make__rows [data-set] .n-row__note'); if (note) note.textContent = `${lengthLabel()} 길이`;
    });
    o.win.querySelector('#nk-lev').addEventListener('n-pick', (e) => { p9State.level = e.detail.value; });
  };
  root.querySelectorAll('[data-set]').forEach((x) => x.addEventListener('click', () => openSet(x)));

  /** 저장된 입력을 칸마다 다시 채운다 */
  const loadInto = () => {
    area.value = s.text; stop();
    ['place', 'who'].forEach((k) => { const inp = root.querySelector(`[data-short="${k}"]`); inp.value = PLACE_CHIPS.includes(s[k]) || WHO_CHIPS.includes(s[k]) ? '' : s[k]; });
    ['place', 'who', 'goal', 'tone', 'env', 'hearing'].forEach(paint);
    ['wants', 'words'].forEach(redraw);
    const note = root.querySelector('.nk-make__rows [data-set] .n-row__note'); if (note) note.textContent = `${lengthLabel()} 길이`;
    sync(); fit();
  };
  const openSaved = (anchor) => {
    const list = getSavedSituations();
    const o = nkSide({ title: '전에 만든 상황', anchor, body: `<div class="n-rows nk-saved">${list.map((it, i) => nRow({ icon: 'talk', label: it.title, attrs: { 'data-i': i } })).join('')}</div>` });
    o.win.querySelector('.nk-saved').addEventListener('click', (e) => {
      const row = e.target.closest('[data-i]'); if (!row) return;
      const it = list[Number(row.dataset.i)];
      Object.assign(s, fromSaved(it)); if (!s.hearing) s.hearing = hearingFromProfile(get('lv0', ''));
      if (it.turns) p9State.turns = it.turns;
      loadInto();
      o.close();
    });
  };
  root.querySelectorAll('[data-saved]').forEach((x) => x.addEventListener('click', () => openSaved(x)));

  sync(); fit();
  document.fonts?.ready.then(() => { if (root.isConnected) fit(); });
  const onResize = () => fit();
  window.addEventListener('resize', onResize);
  return () => { stop(); ctl?.cancel(); window.removeEventListener('resize', onResize); };
}
