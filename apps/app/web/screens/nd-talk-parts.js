// 새 디자인 · 대화 화면이 같이 쓰는 것 (상황 대화 · 내 상황)
// - 소리 물결: 들려준 곳은 파랑(--n-blue), 나머지는 --n-line-input.
// - 화면 틀: 위쪽 줄(nkTop) + 상대 칸(.nk-them) + 내 칸(.nk-me). 모양은 nd-talk.css 의 nk- 이름.
import { esc, at, nIcon, nButton, nQuit, nProgress, openPanel } from '../nd.js';
import { listenSpeed } from '../nd-listen.js';
import { say, stop as stopTts, getKnownDuration } from '../tts-play.js';
import { reducedMotion } from '../motion.js';

/* ───────── 소리 물결 ───────── */
const letters = (s) => [...String(s ?? '').replace(/[^가-힣0-9A-Za-z\s]/g, ' ').replace(/\s+/g, ' ').trim()];
/** 말 한 줄의 물결 점. turns: 한 글자에 몇 번 흔들리는지. 같은 말은 늘 같은 모양 */
function talkShape(text, turns) {
  const cs = letters(text); const list = cs.length ? cs : ['아'];
  const amp = list.map((c) => (c === ' ' ? 0.1 : 0.5 + ((c.charCodeAt(0) * 7919) % 100) / 200));
  const n = Math.min(2600, Math.round(list.length * turns * 30)); const pts = [];
  for (let i = 0; i <= n; i += 1) {
    const x = i / n; const t = x * list.length; const k = Math.min(list.length - 1, Math.floor(t)); const u = t - k;
    const a = turns >= 3
      ? amp[k] * (0.1 + 0.9 * Math.sin(Math.PI * u) ** 0.8)
      : (u < 0.5 ? amp[Math.max(0, k - 1)] * (0.5 - u) + amp[k] * (0.5 + u) : amp[k] * (1.5 - u) + amp[Math.min(list.length - 1, k + 1)] * (u - 0.5));
    pts.push([x, a * Math.sin(t * turns * Math.PI * 2) * Math.min(1, x * 40, (1 - x) * 40)]);
  }
  return pts;
}
const W = 1000; const H = 200;
const path = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * W).toFixed(1)} ${(H / 2 - y * (H / 2 - 4)).toFixed(1)}`).join('');
const waveSvg = (d, cls) => `<svg class="${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
function wave(text, { turns = 5, from = 0, to = 1, style = '', cls = '', noise = false } = {}) {
  const d = path(talkShape(text, turns));
  return `<span class="nk-wave${cls ? ` ${cls}` : ''}" data-from="${from}" data-to="${to}" style="--p:0;${style}">${noise ? waveSvg(path(talkShape(`${text}${text}`, turns).map(([x, y]) => [x, Math.max(-1, Math.min(1, y * 1.25 + 0.12 * Math.sin(x * 160)))])), 'nk-wave__noise') : ''}${waveSvg(d, 'nk-wave__rest')}${waveSvg(d, 'nk-wave__played')}</span>`;
}
/** 낱말마다 한 줄. 글자 수만큼 길게. 낱말이 많으면 짧은 이웃끼리 묶어 다섯 줄까지만 */
export function nkWordWaves(text) {
  let words = letters(text).join('').split(' ').filter(Boolean);
  if (!words.length) words = ['아'];
  while (words.length > 5) {
    let best = 0;
    for (let i = 1; i < words.length - 1; i += 1) if (words[i].length + words[i + 1].length < words[best].length + words[best + 1].length) best = i;
    words.splice(best, 2, `${words[best]} ${words[best + 1]}`);
  }
  const most = Math.max(4, ...words.map((w) => w.length)); const all = words.reduce((s, w) => s + w.length, 0);
  let done = 0;
  return `<div class="nk-waves" data-wave role="img" aria-label="소리 물결">${words.map((w) => {
    const from = done / all; done += w.length;
    return wave(w, { turns: w.length > 6 ? 4 : 5, from, to: done / all, style: `width:${((w.length / most) * 100).toFixed(1)}%` });
  }).join('')}</div>`;
}
/** 한 줄로 길게. noise: 둘레 소리를 연하게 깔기 */
export function nkLineWave(text, { noise = false, cls = '' } = {}) {
  const len = letters(text).length || 1;
  return `<div class="nk-linewave${cls ? ` ${cls}` : ''}" data-wave role="img" aria-label="소리 물결">${wave(text, { turns: Math.max(0.9, Math.min(4, 28 / len)), noise })}</div>`;
}
/** 물결에 들려준 만큼 파랑 칠하기. p 0~1 */
export function paintWave(root, p) {
  root?.querySelectorAll('.nk-wave').forEach((w) => {
    const a = Number(w.dataset.from); const b = Number(w.dataset.to);
    w.style.setProperty('--p', Math.max(0, Math.min(1, (p - a) / (b - a))).toFixed(4));
  });
}
/** 나눈 말 한 줄의 물결(마침 화면). 누가 한 말인지 색으로 */
export const nkSaidWave = (text, me, share) => `<span class="nk-said${me ? ' is-me' : ''}" style="flex-grow:${share}">${waveSvg(path(talkShape(text, Math.min(1, 13 / (letters(text).length || 1)))), 'nk-said__line')}</span>`;

/* ───────── 들려주기 ───────── */
/** 한 마디를 들려주며 p(0~1)를 알려 준다. 브라우저가 소리를 막으면 onEnd(false) */
export function nkVoice() {
  let raf = 0; let timer = 0; let on = false; let seq = 0;
  const halt = () => { seq += 1; on = false; cancelAnimationFrame(raf); clearTimeout(timer); };
  return {
    isPlaying: () => on,
    stop() { const was = on; halt(); if (was) stopTts(); },
    play(text, { rate = Number(listenSpeed()) || 1, onP, onEnd } = {}) {
      stopTts(); halt(); on = true; const me = seq;
      let dur = (getKnownDuration(text) || Math.max(0.7, String(text).length * 0.17)) / rate;
      const t0 = performance.now();
      const finish = (ok) => { if (me !== seq || !on) return; halt(); onP?.(ok ? 1 : 0); onEnd?.(ok); };
      const arm = () => { clearTimeout(timer); timer = setTimeout(() => finish(true), Math.max(0, dur * 1000 - (performance.now() - t0)) + 60); };
      const step = (now) => { if (me !== seq || !on) return; const p = Math.min(1, (now - t0) / 1000 / dur); onP?.(reducedMotion() ? 1 : p); if (p < 1) raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step); arm();
      say(text, { rate, onDuration: (d) => { if (me === seq && on && d > 0) { dur = d / rate; arm(); } } }).then((r) => { if (r?.blocked) finish(false); });
    },
  };
}

/* ───────── 틀 ───────── */
/** 위쪽 줄: X · 제목 · 진행 */
export const nkTop = ({ title, href, value, max }) => `<header class="nk-top">${nQuit({ href })}<h1 class="nk-top__title n-t-card">${esc(title)}</h1>${nProgress({ value, max, id: 'nk-progress' })}</header>`;
/** 들을 차례예요 · 말할 차례예요 */
export const nkTurn = (icon, text) => `<h2 class="nk-turn n-t-title" tabindex="-1">${nIcon(icon)}<span>${esc(text)}</span></h2>`;
/** 소리 이름표 */
export const NK_TAG = '<span class="nk-tag n-t-sub n-c-sub">기계 생성 음성</span>';
/** 고르면 켜져 있는 단추 (입 모양 · 글자) */
export const nkToggle = ({ id, label, on }) => `<button type="button" class="n-btn nk-toggle"${at({ id, 'aria-pressed': String(!!on) })}><span>${esc(label)}</span></button>`;

/** 옆에서(휴대폰은 아래에서) 나오는 창. 닫기는 X */
export function nkSide({ title, body, anchor, cls = '', onClose }) {
  const o = openPanel({ title, body, width: 520, dim: true, onClose: () => { anchor?.setAttribute('aria-expanded', 'false'); onClose?.(); } });
  anchor?.setAttribute('aria-expanded', 'true');
  o.over.classList.add('nk-side'); if (cls) o.over.classList.add(cls);
  nkCloseX(o);
  return o;
}
/** 창의 '닫기' 글자를 X 단추로 */
export function nkCloseX(o) {
  const b = o.win.querySelector('.n-win__close');
  if (b) { b.className = 'n-sq is-quit'; b.setAttribute('aria-label', '닫기'); b.innerHTML = nIcon('corner-quit'); }
}
/* ───────── 말하기: 말한 것을 확인하고 나서 넘어간다 (점수 없음) ───────── */
/**
 * 말하기 단추. 누르면 듣기 시작(빨강, 멈추기), 다시 누르면 끝. 끝나면 onResult({ text, confidence, error, supported })
 * - 우리 서버 인식기가 켜져 있으면 서버로, 아니면 기기 안 인식(processLocally)이 되는 브라우저에서만 들린 글자를 돌려준다.
 *   둘 다 안 되면 마이크로 듣기만 하고 text 는 비어 있다(supported:false). 브라우저 기본 인식(소리가 밖으로 감)은 쓰지 않는다.
 * - expected: 서버 인식에 알려 줄 기대 문장(문장·목록·그것을 돌려주는 함수). 받아 적은 글은 기대 문장에 끌려가지 않는다.
 * - 마이크를 못 쓰면 단추가 '다음'이 되고, 누를 때만 onSkip 을 부른다. 자동으로 넘어가지 않는다.
 */
export function bindSay(btn, note, { onResult, onSkip, onStart, expected }) {
  let ctl = null; let rec = null; let busy = false; let dead = false; let open = true; let waitTimer = 0; let waiting = false;
  // 말을 마치면 단추는 바로 회색 비활성 '듣고 있어요'가 되고(누를 수 없음), 0.5초가 넘도록 답이 없으면 작은 점 세 개(움직임 줄이기면 고정)로 기다림이 보인다.
  // 답이 오면 단추를 원래대로 되돌린다.
  const hold = () => {
    btn.disabled = true; btn.classList.remove('is-recording'); btn.classList.add('is-waiting');
    btn.querySelector('span').textContent = '듣고 있어요';
  };
  const release = () => {
    if (!btn.classList.contains('is-waiting')) return;
    btn.disabled = false; btn.classList.remove('is-waiting'); btn.classList.add('is-recording');
    btn.querySelector('span').textContent = '멈추기';
  };
  const startWait = () => {
    hold(); clearTimeout(waitTimer);
    waitTimer = setTimeout(() => {
      waiting = true; note.hidden = false; note.textContent = '';
      const sr = document.createElement('span'); sr.className = 'sr-only'; sr.textContent = '듣고 있어요';
      const dots = document.createElement('span'); dots.className = 'nk-dots'; dots.setAttribute('aria-hidden', 'true'); dots.innerHTML = '<i></i><i></i><i></i>';
      note.append(sr, dots);
    }, 500);
  };
  const clearWait = () => { clearTimeout(waitTimer); release(); if (waiting) { waiting = false; note.hidden = true; note.textContent = ''; } };
  const label = (t) => { btn.querySelector('span').textContent = t; };
  const closed = (error) => {
    clearWait(); open = false; busy = false; ctl = null; rec?.cancel(); rec = null;
    btn.classList.remove('is-recording'); btn.querySelector('.n-ico')?.remove(); label('다음');
    btn.parentElement.querySelector('.nk-skip')?.setAttribute('hidden', '');
    note.hidden = false; note.textContent = error === 'denied' ? '마이크를 허용하지 않아서 말하기는 쉬어요' : '마이크를 쓸 수 없어서 말하기는 쉬어요';
  };
  const arrive = (res) => { clearWait(); if (dead) return; ctl = null; rec?.cancel(); rec = null; busy = false; onResult({ supported: true, ...res }); };
  const click = async () => {
    if (dead) return;
    if (ctl) { ctl.stop(); if (ctl?.expectsWait) startWait(); return; }
    if (rec) { rec.cancel(); rec = null; onResult({ supported: false, text: '' }); return; }
    if (busy) return;
    if (!open) { onSkip(); return; }
    busy = true; onStart?.();
    const heard = await import('../speak-heard.js');
    const mode = await heard.heardMode();
    if (dead) return;
    if (mode !== 'none') {
      ctl = heard.listen({ mode, expected: typeof expected === 'function' ? expected() : expected, onEnd: (res) => { if (res.error === 'denied' || res.error === 'nomic') { if (!dead) closed(res.error); return; } arrive(res); } });
      busy = false;
    } else {
      const m = await import('../speak-rec.js').catch(() => null);
      const r = m ? await m.openMic() : { error: 'error' };
      busy = false;
      if (dead) { r.stream?.getTracks().forEach((t) => t.stop()); return; }
      if (!r.error) { try { rec = m.startRecording(r.stream, { onAutoStop: () => { rec?.cancel(); rec = null; onResult({ supported: false, text: '' }); } }); } catch { r.stream.getTracks().forEach((t) => t.stop()); r.error = 'error'; } }
      if (r.error) { closed(r.error); return; }
    }
    btn.classList.remove('is-main'); btn.classList.add('is-recording'); label('멈추기');
  };
  btn.addEventListener('click', click);
  return () => { dead = true; clearTimeout(waitTimer); ctl?.cancel(); rec?.cancel(); ctl = null; rec = null; btn.removeEventListener('click', click); };
}
export const nkSayButton = (cls = '') => `${nButton({ label: '말하기 시작', kind: 'main', icon: 'mic', id: 'nk-say', cls })}`;

/** 적힌 문장을 낱말마다 보여 준다. 다르게 들린 낱말은 굵게 + 밑줄(색만으로 구분하지 않는다) */
export const nkMarked = (words) => `<p class="n-t-practice nk-marked" id="nk-line">${words.map((w) => (w.ok ? `<span>${esc(w.text)}</span>` : `<mark class="nk-diff"><span class="sr-only">다른 낱말 </span>${esc(w.text)}</mark>`)).join(' ')}</p>`;

/**
 * 말한 뒤 화면 아래쪽: '이렇게 들렸어요' + 견준 결과 + 다음·다시 말하기. kind:
 *  - 'heard': { heard, cmp:{words,missed,same} }
 *  - 'low'  : 잘 안 들렸어요 → 다시 말하기 · 글자로 고르기
 *  - 'quiet': 서버 인식이 안 와서 글자 없이 다음·다시 말하기만
 *  - 'none' : 이 기기에서는 들린 글자를 보여 줄 수 없어요 → 글자로 고르기 · 다음
 */
export function nkHeardPanel(kind, { heard = '', cmp = null, last = false, manual = false, typed = false } = {}) {
  const next = nButton({ label: last ? '마치기' : '다음', kind: 'main', id: 'nk-ok' });
  const again = nButton({ label: typed ? '말로 해 보기' : '다시 말하기', kind: 'white', id: 'nk-retry' });
  const pick = nButton({ label: '글자로 고르기', kind: 'white', id: 'nk-pick' });
  if (kind === 'heard') {
    const verdict = manual
      ? `<p class="nk-verdict n-t-body-b" role="status" tabindex="-1">${nIcon('check')}<span>${typed ? '글로 답했어요' : '고른 문장으로 기록했어요'}</span></p>`
      : cmp.same
      ? `<p class="nk-verdict n-t-body-b" role="status" tabindex="-1">${nIcon('check')}<span>적힌 말과 같게 들렸어요</span></p>`
      : `<p class="nk-verdict n-t-body-b" role="status" tabindex="-1">${nIcon('again')}<span>다르게 들린 낱말이 ${cmp.missed.length}개 있어요</span></p>`;
    return `<div class="nk-heardbox" data-heardbox>
      <div><p class="n-t-body n-c-sub">${typed ? '내 답' : manual ? '내가 고른 문장' : '이렇게 들렸어요'}</p><p class="n-t-card nk-heardtext">‘${esc(heard)}’</p></div>
      ${verdict}
      ${manual ? '' : '<p class="n-t-sub n-c-sub nk-refnote">참고로 보여 드려요. 점수는 아니에요</p>'}
      <div class="nk-acts">${next}${again}</div></div>`;
  }
  if (kind === 'quiet') { // 서버 인식을 못 받았을 때: 말없이 이어간다(알림·경고 없음)
    return `<div class="nk-heardbox" data-heardbox><div class="nk-acts">${next}${again}</div></div>`;
  }
  if (kind === 'low') {
    return `<div class="nk-heardbox" data-heardbox><p class="nk-verdict n-t-title" role="status" tabindex="-1">${nIcon('again')}<span>잘 안 들렸어요. 다시 말해 볼까요?</span></p>
      <div class="nk-acts">${nButton({ label: '다시 말하기', kind: 'main', id: 'nk-retry' })}${pick}</div></div>`;
  }
  return `<div class="nk-heardbox" data-heardbox><p class="nk-verdict n-t-body-b" role="status" tabindex="-1">${nIcon('alert')}<span>이 기기에서는 들린 글자를 보여 드릴 수 없어요</span></p>
    <div class="nk-acts">${next}${pick}</div></div>`;
}
/** 글자로 고르기: 내가 말한 문장을 골라 주세요. typed: 말하지 않고 글로 답하기(말하기 어려운 사람, 페르소나 평가 12-15) */
export const nkChoices = (options, { typed = false } = {}) => `<div class="nk-heardbox" data-heardbox><p class="n-t-body-b">${typed ? '글로 답할 문장을 골라요' : '내가 말한 문장을 골라 주세요'}</p>
  <div class="nk-turns">${options.map((o, i) => nButton({ label: o, block: true, attrs: { 'data-choice': i } })).join('')}${nButton({ label: typed ? '말로 해 보기' : '다시 말하기', id: 'nk-retry' })}</div></div>`;
/** 말할 차례 아래 '글로 답하기' 단추 */
export const nkWriteButton = () => nButton({ label: '글로 답하기', kind: 'white', id: 'nk-write', cls: 'nk-write' });
