// C3 · 마주 보고 글로 (피그마 확정 · 한 마디씩 크게)
// 휴대폰·태블릿: 위 절반이 상대 쪽(거꾸로)이라 내가 쓴 말이 크게 보이고, 아래 절반에는 상대가 한 말이 크게 보인다.
// PC: 왼쪽은 상대가 한 말, 오른쪽은 내가 쓴 말. 나눈 말은 쌓지 않고, 닫으면 지워진다.
// 상황: 처음 · 나누는 중(?state=talk 로 예시를 볼 수 있다) · 상대가 말하는 중 · 상대가 글로 쓰는 중 · 자주 쓰는 말 고르기 · 닫기 전에
import { nButton, nCorner, openAsk, appear, esc } from '../nd.js';
import { toast } from '../components.js';
import { HOSPITAL_PHRASES, QUICK_CARDS } from '../data.js';
import { haptic, reducedMotion } from '../motion.js';
import { ensureCards, cardsAt, bigText, oneLine, followKeyboard } from './nd-cards.js';

export const nd = true;

// 받아 적기: 브라우저의 '기기 안' 음성 인식(SpeechRecognition + processLocally)으로 상대 말을 글로 바꾼다(결정 0021). 립랩에는 저장하지 않는다.
// 상대 목소리는 그 사람의 개인 정보라 우리 서버로도 보내지 않는다. 기기 안 인식이 안 되는 브라우저에서는 상대에게 글로 쓰기를 권한다.
const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
const LOCAL_ONLY = !!SR && typeof SR.available === 'function' && 'processLocally' in SR.prototype;
const askLocal = async () => {
  try { return await Promise.race([SR.available({ langs: ['ko-KR'], processLocally: true }), new Promise((r) => setTimeout(() => r('timeout'), 1500))]); } catch { return 'unavailable'; }
};

const compose = (side, label) => `<form class="nc-x__compose" data-form="${side}" novalidate><label class="sr-only" for="nc-in-${side}">${label}</label><input class="n-input" id="nc-in-${side}" type="text" autocomplete="off" enterkeyhint="send" maxlength="120" placeholder="여기에 쓰세요"><button type="submit" class="n-btn is-main"><span>보내기</span></button></form>`;
const textBox = (side) => `<div class="nc-x__text" data-box="${side}"><p class="nc-x__label n-t-sub n-c-sub" data-label="${side}" hidden></p><p class="nc-big" data-big="${side}"></p><p class="nc-x__hint n-t-title n-c-sub" data-hint="${side}"></p></div>`;

export function render() {
  return `<div class="nc-x" data-mode="idle">
    <h1 class="sr-only">마주 보고 글로</h1>
    <div class="nc-corner is-abs">${nCorner({ kind: 'quit', attrs: { 'data-leave': true } })}</div>
    <section class="nc-x__half is-other" aria-label="상대 쪽">
      <p class="nc-pc n-t-card" data-who>상대</p>
      ${textBox('other')}
      <div class="nc-x__acts" data-acts="other">
        ${nButton({ label: '말하기', kind: 'white', attrs: { 'data-speak': true } })}${nButton({ label: '글로 쓰기', kind: 'white', attrs: { 'data-owrite': true } })}${nButton({ label: '말하기 끝', kind: 'recording', icon: 'stop', attrs: { 'data-speak-end': true } })}
      </div>
      ${compose('other', '상대가 보낼 글')}
    </section>
    <section class="nc-x__half is-me" aria-label="내 쪽">
      <p class="nc-pc n-t-card">나</p>
      ${textBox('me')}
      <div class="nc-x__quick" data-quick><p class="n-t-sub n-c-sub">누르면 바로 상대에게 보여요</p><div class="nc-list" data-qlist></div>${nButton({ label: '목록 닫기', block: true, attrs: { 'data-quick-close': true } })}</div>
      ${compose('me', '내가 보낼 글')}
      <div class="nc-x__acts" data-acts="me">
        ${nButton({ label: '닫기', kind: 'white', attrs: { 'data-leave': true } })}${nButton({ label: '자주 쓰는 말', cls: 'nc-x__often', attrs: { 'data-quick-open': true } })}${nButton({ label: '돌리기', cls: 'nc-mob', attrs: { 'data-turn': true, 'aria-label': '상대 쪽 돌리기' } })}
      </div>
    </section>
  </div>`;
}

/** 말하는 동안 움직이는 물결 */
function waveLine(host) {
  host.insertAdjacentHTML('beforeend', '<svg class="nc-x__wave" viewBox="0 0 344 68" preserveAspectRatio="none" aria-hidden="true"><path fill="none"/></svg>');
  const path = host.querySelector('.nc-x__wave path'); let raf = 0;
  const draw = (t) => {
    let d = '';
    for (let x = 0; x <= 344; x += 3) {
      const u = x / 344; const env = Math.min(1, u * 9, (1 - u) * 9) * (0.62 + 0.3 * Math.sin(u * 11 + t * 1.7) * Math.cos(u * 5 - t));
      d += `${x ? 'L' : 'M'}${x} ${(34 - 31 * env * Math.sin(u * Math.PI * 2 * 12.5 - t * 4)).toFixed(1)}`;
    }
    path.setAttribute('d', d);
  };
  draw(0);
  if (!reducedMotion()) { const go = (ms) => { draw(ms / 1000); raf = requestAnimationFrame(go); }; raf = requestAnimationFrame(go); }
  return () => { cancelAnimationFrame(raf); host.querySelector('.nc-x__wave')?.remove(); };
}

export function mount(root, ctx) {
  ensureCards();
  const wrap = root.querySelector('.nc-x'); const $ = (s) => root.querySelector(s);
  const pcMq = window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)');
  const msgs = { me: '', other: '' };
  if (ctx.query.get('state') === 'talk') { msgs.other = HOSPITAL_PHRASES[0].text; msgs.me = QUICK_CARDS[5]; }
  let mode = 'idle'; let turned = true; let kb = false; let heard = ''; let sample = ctx.query.get('state') === 'talk'; let timers = []; let stopWave = () => {};
  let gone = false; let rec = null; let want = false; let said = ''; // said: 확정된 말, heard: 확정된 말 + 듣는 중인 말

  const bigs = {};
  ['other', 'me'].forEach((side) => {
    const label = $(`[data-label="${side}"]`);
    bigs[side] = bigText($(`[data-box="${side}"]`), $(`[data-big="${side}"]`), {
      size: '--n-fs-practice',
      room: () => (label.hidden ? 0 : label.offsetHeight + 8) + (root.querySelector(`[data-box="${side}"] .nc-x__wave`) ? 100 : 0),
    });
  });
  /** 한쪽 칸에 글을 넣는다. text 가 없으면 hint 를 보여 준다 */
  const put = (side, { text = '', label = '', hint = '', small = false }) => {
    const l = $(`[data-label="${side}"]`); const b = $(`[data-big="${side}"]`); const h = $(`[data-hint="${side}"]`);
    l.hidden = !label; l.textContent = label;
    b.hidden = !text; h.hidden = !!text; h.innerHTML = hint;
    if (text) { const was = b.textContent; bigs[side].set(text, { size: small ? '--n-fs-card' : '--n-fs-practice' }); if (was.replace(/\s/g, '') !== text.replace(/\s/g, '')) appear(b); } else bigs[side].clear();
  };
  const two = (a, b) => `<span class="nc-br">${a}</span> <span class="nc-br">${b}</span>`;
  const draw = () => {
    const pc = pcMq.matches;
    wrap.dataset.mode = mode;
    wrap.classList.toggle('is-turned', turned && !pc);
    const askOther = two('말하기를 누르고', '말해 주세요'); const askMe = two('하고 싶은 말을', '글로 써 보세요');
    $('[data-who]').textContent = mode === 'speak' ? '상대가 말하고 있어요' : sample ? '상대 (예시)' : '상대';
    stopWave(); stopWave = () => {};
    if (pc) {
      put('other', mode === 'speak' ? { text: heard, hint: '듣고 있어요' } : { text: msgs.other, hint: askOther });
      put('me', { text: msgs.me, hint: askMe });
    } else {
      put('other', mode === 'speak' ? { hint: '<span class="nc-x__ear">듣고 있어요</span>' } : { text: msgs.me, hint: mode === 'owrite' ? '' : askOther, small: mode === 'owrite' });
      if (mode === 'owrite') put('me', { hint: '상대가 쓰고 있어요' });
      else if (mode === 'speak') put('me', { text: heard, label: '상대가 말하고 있어요', small: kb });
      else put('me', { text: msgs.other, label: msgs.other ? (sample ? '상대가 한 말 (예시)' : '상대가 한 말') : '', hint: kb ? '' : askMe, small: kb });
    }
    if (mode === 'speak') stopWave = waveLine($('[data-box="other"]'));
    bigs.other.fit(); bigs.me.fit();
  };
  const setMode = (m) => { mode = m; draw(); };

  const say = (from, text) => {
    const v = oneLine(text); if (!v) return false;
    msgs[from] = v; if (from === 'other') sample = false; haptic('ok'); return true;
  };
  const stopRec = () => { want = false; try { rec?.stop(); } catch { /* 이미 멈춤 */ } rec = null; };
  const endSpeak = () => {
    timers.forEach(clearTimeout); timers = [];
    stopRec();
    const v = oneLine(heard);
    if (v) { msgs.other = v; sample = false; }
    heard = ''; said = ''; setMode('idle'); $('[data-speak]').focus({ preventScroll: true });
  };
  const failSpeak = (text) => { stopRec(); heard = ''; said = ''; setMode('idle'); toast(text, { icon: 'info' }); };
  const toWrite = (text) => { toast(text, { icon: 'info' }); setMode('owrite'); $('#nc-in-other').focus({ preventScroll: true }); };
  const speak = async () => {
    if (!LOCAL_ONLY) { toWrite('이 브라우저에서는 기기 안 받아 적기를 쓸 수 없어요. 글로 써 주세요'); return; }
    const av = await askLocal();
    if (gone) return;
    if (av === 'downloadable' || av === 'downloading') {
      openAsk({
        title: '받아 적기 준비', text: '소리가 기기 밖으로 나가지 않게, 한국어 꾸러미(약 60MB)를 한 번만 받아요.',
        actions: [
          { label: '받고 시작', onClick: async () => { try { await SR.install({ langs: ['ko-KR'], processLocally: true }); } catch { if (!gone) toWrite('꾸러미를 받지 못했어요. 글로 써 주세요'); return; } if (!gone) startLocal(); } },
          { label: '글로 쓰기', onClick: () => toWrite('글로 써 주세요') },
        ],
      });
      return;
    }
    if (av !== 'available') { toWrite('이 브라우저에서는 기기 안 받아 적기를 쓸 수 없어요. 글로 써 주세요'); return; }
    startLocal();
  };
  const startLocal = () => {
    heard = ''; said = ''; setMode('speak'); haptic('select'); $('[data-speak-end]').focus({ preventScroll: true });
    want = true;
    rec = new SR();
    rec.lang = 'ko-KR'; rec.continuous = true; rec.interimResults = true;
    rec.processLocally = true; // 소리가 기기 밖으로 나가지 않게
    rec.onresult = (e) => {
      let live = '';
      for (let k = e.resultIndex; k < e.results.length; k += 1) {
        const t = String(e.results[k][0].transcript || '').trim();
        if (!t) continue;
        if (e.results[k].isFinal) said = `${said} ${t}`.trim(); else live = `${live} ${t}`.trim();
      }
      heard = `${said} ${live}`.trim();
      if (mode === 'speak') draw();
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') failSpeak('마이크가 막혀 있어요. 주소창에서 마이크를 허용해 주세요');
      else if (e.error === 'language-not-supported') failSpeak('이 브라우저에서는 기기 안 받아 적기를 쓸 수 없어요. 글로 써 주세요');
      else if (e.error === 'network') failSpeak('받아 적기를 쓸 수 없어요. 글로 써 주세요');
      else if (e.error === 'audio-capture') failSpeak('마이크를 찾지 못했어요');
    };
    rec.onend = () => { if (want && rec) { try { rec.start(); } catch { /* 이미 시작됨 */ } } };
    try { rec.start(); } catch { failSpeak('받아 적기를 시작하지 못했어요'); }
  };

  const close = () => {
    const go = () => (window.liplabBack ? window.liplabBack() : ctx.back());
    if (!msgs.me && !msgs.other) { go(); return; }
    openAsk({ title: '대화를 끝낼까요?', text: '닫으면 나눈 말이 지워져요.', actions: [{ label: '끝내기', onClick: go }, { label: '계속하기' }] });
  };

  root.querySelectorAll('[data-form]').forEach((f) => {
    const side = f.dataset.form; const input = f.querySelector('input');
    f.querySelector('button').addEventListener('pointerdown', (e) => e.preventDefault()); // 보내기를 눌러도 글자판이 먼저 내려가지 않게
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!say(side, input.value)) { input.focus(); return; }
      input.value = '';
      if (side === 'other') { input.blur(); setMode('idle'); } else draw();
    });
    if (side === 'other') input.addEventListener('blur', () => setTimeout(() => { if (mode === 'owrite' && !input.value.trim() && document.activeElement !== input) setMode('idle'); }, 120));
  });

  wrap.addEventListener('click', (e) => {
    const hit = (s) => e.target.closest(s);
    const q = hit('[data-say]');
    if (q) { say('me', q.dataset.say); setMode('idle'); $('[data-quick-open]').focus({ preventScroll: true }); } else if (hit('[data-speak]')) speak();
    else if (hit('[data-speak-end]')) { haptic('ok'); endSpeak(); } else if (hit('[data-owrite]')) { setMode('owrite'); $('#nc-in-other').focus({ preventScroll: true }); haptic('select'); } else if (hit('[data-quick-open]')) {
      if (mode === 'speak') endSpeak();
      const list = cardsAt('often').map((c) => c.text);
      $('[data-qlist]').innerHTML = (list.length ? list : QUICK_CARDS).map((t) => `<button type="button" class="nc-item" data-say="${esc(t)}"><span>${esc(t)}</span></button>`).join('');
      setMode('quick'); $('[data-say]').focus({ preventScroll: true });
    } else if (hit('[data-quick-close]')) { setMode('idle'); $('[data-quick-open]').focus({ preventScroll: true }); } else if (hit('[data-turn]')) { turned = !turned; draw(); haptic('select'); } else if (hit('[data-leave]')) close();
  });
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    if (mode === 'speak') endSpeak(); else if (mode !== 'idle') setMode('idle'); else close();
  };
  document.addEventListener('keydown', onKey);
  pcMq.addEventListener('change', draw);
  const stopKb = followKeyboard(wrap, (on) => { kb = on; draw(); });
  draw();
  return () => {
    gone = true; timers.forEach(clearTimeout); stopRec(); stopWave(); stopKb(); bigs.other.end(); bigs.me.end();
    document.removeEventListener('keydown', onKey); pcMq.removeEventListener('change', draw);
  };
}
