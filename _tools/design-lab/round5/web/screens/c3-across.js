// C3 · 마주 보고 글로 (전체 화면) — 휴대폰에서는 위 절반 기본 180° 돌림, PC에서는 정방향 분할 + 180° 돌리기 토글.
import { iconButton, button, icon, esc } from '../components.js';
import { HOSPITAL_PHRASES, QUICK_CARDS } from '../data.js';
import { haptic } from '../motion.js';
import './dc3-extra.js';

const LISTEN_ON_TEXT = HOSPITAL_PHRASES[10].text; // '다음 주 수요일에 다시 오세요.'

const START = [
  { from: 'other', text: HOSPITAL_PHRASES[0].text },
  { from: 'me', text: QUICK_CARDS[5] },
];

const QUICK_BY_SIDE = {
  me: QUICK_CARDS.slice(0, 4),
  other: HOSPITAL_PHRASES.slice(3, 7).map((p) => p.text),
};

const isMobileWidth = () => typeof window !== 'undefined' && !window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches;

function half(side, flipped = false) {
  const mine = side === 'me';
  const quick = QUICK_BY_SIDE[side];
  const otherLabel = flipped ? '맞은편 사람 쪽 (180도 돌림)' : '맞은편 사람 쪽';
  return `<section class="dc3-c3__half ${mine ? 'is-me' : `is-other${flipped ? ' is-flipped' : ''}`}" data-side="${side}" aria-label="${mine ? '내 쪽' : otherLabel}">
    <div class="dc3-c3__log" data-log="${side}" role="log" aria-live="polite"></div>
    <div class="dc3-c3__side">
      <p class="dc3-c3__sidelabel">${mine ? '내 쪽 · 자주 쓰는 말' : '맞은편 사람 · 자주 하는 말'}</p>
      <div class="dc3-c3__qbar" data-qbar="${side}">
        ${iconButton({ icon: 'caret-left', label: '이전 빠른 말', cls: 'dc3-c3__qnav', attrs: { 'data-qprev': side } })}
        <button type="button" class="dc3-c3__q dc3-c3__qcur" data-ins="${side}" data-qcur="${side}" data-text="${esc(quick[0])}">${esc(quick[0])}</button>
        ${iconButton({ icon: 'caret-right', label: '다음 빠른 말', cls: 'dc3-c3__qnav', attrs: { 'data-qnext': side } })}
        <button type="button" class="dc3-c3__qtoggle" data-qtoggle="${side}" aria-expanded="false">목록</button>
      </div>
      <div class="dc3-c3__quick" data-qlist="${side}">${quick.map((t) => `<button type="button" class="dc3-c3__q" data-ins="${side}" data-text="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    </div>
    <form class="dc3-c3__compose" data-form="${side}">
      <label class="sr-only" for="c3-in-${side}">${mine ? '내가 보낼 글' : '맞은편 사람이 보낼 글'}</label>
      <input class="field__input" id="c3-in-${side}" autocomplete="off" placeholder="${mine ? '여기에 쓰세요' : '여기에 써 주세요'}">
      ${button({ label: '보내기', variant: mine ? 'primary' : 'secondary', icon: 'arrow-right', cls: 'dc3-c3__send' })}
    </form>
  </section>`;
}

export function render() {
  const flipped = isMobileWidth();
  return `<div class="page dc3-c3">
    ${half('other', flipped)}
    <div class="dc3-c3__mid">
      ${iconButton({ icon: 'x', label: '카드로 돌아가기', href: '#/cards' })}
      <span class="dc3-c3__title only-pc">마주 보고 글로</span>
      <span class="sr-only only-mobile">마주 보고 글로</span>
      <div class="dc3-c3__mid-acts">
        <button type="button" class="btn btn-chip is-line dc3-c3__flip" id="c3-flip" aria-pressed="${flipped}" aria-label="맞은편 화면 180도 돌리기">
          ${icon('flip', { size: 'sm' })}
          <span class="only-pc">180° 돌리기</span>
          <span class="only-mobile">돌리기</span>
        </button>
        <label class="dc3-c3__dict"><span>받아 적기</span><span class="switch"><input type="checkbox" role="switch" id="c3-dict"><span class="switch__track"></span><span class="switch__thumb"></span></span></label>
      </div>
    </div>
    ${half('me', false)}
    <p class="dc3-c3__foot" id="c3-foot">대화는 이 화면에만 있어요. 닫으면 지워져요.</p>
  </div>`;
}

export function mount(root, ctx) {
  const msgs = START.map((m) => ({ ...m }));
  let timer = 0;

  const bubble = (m, side) => `<div class="dc3-msg ${m.from === side ? 'is-mine' : 'is-theirs'}"><span class="dc3-msg__who">${m.from === 'me' ? '나' : '상대'}${m.dictated ? ' · 받아 적음' : ''}</span><p>${esc(m.text)}</p></div>`;
  const draw = () => {
    root.querySelectorAll('[data-log]').forEach((el) => {
      const side = el.dataset.log;
      el.innerHTML = msgs.map((m) => bubble(m, side)).join('');
      el.scrollTop = el.scrollHeight;
    });
  };
  const send = (side, text) => {
    const v = text.trim();
    if (!v) return;
    msgs.push({ from: side, text: v });
    haptic('ok');
    draw();
  };

  root.querySelectorAll('[data-form]').forEach((f) => {
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = f.querySelector('input');
      send(f.dataset.form, input.value);
      input.value = '';
      input.focus();
    });
  });
  root.querySelectorAll('.dc3-c3__send').forEach((b) => b.addEventListener('click', () => b.closest('form').requestSubmit()));
  const qIdx = { me: 0, other: 0 };
  const updateQCur = (side) => {
    const list = QUICK_BY_SIDE[side];
    const text = list[qIdx[side]];
    const btn = root.querySelector(`[data-qcur="${side}"]`);
    if (btn) { btn.textContent = text; btn.dataset.text = text; }
  };

  root.addEventListener('click', (e) => {
    const prev = e.target.closest('[data-qprev]');
    if (prev) {
      const side = prev.dataset.qprev;
      const n = QUICK_BY_SIDE[side].length;
      qIdx[side] = (qIdx[side] - 1 + n) % n;
      haptic('select');
      updateQCur(side);
      return;
    }
    const next = e.target.closest('[data-qnext]');
    if (next) {
      const side = next.dataset.qnext;
      const n = QUICK_BY_SIDE[side].length;
      qIdx[side] = (qIdx[side] + 1) % n;
      haptic('select');
      updateQCur(side);
      return;
    }
    const tog = e.target.closest('[data-qtoggle]');
    if (tog) {
      const side = tog.dataset.qtoggle;
      const listEl = root.querySelector(`[data-qlist="${side}"]`);
      const open = !listEl.classList.contains('is-open');
      listEl.classList.toggle('is-open', open);
      tog.setAttribute('aria-expanded', String(open));
      tog.textContent = open ? '접기' : '목록';
      haptic('select');
      return;
    }
    const q = e.target.closest('[data-ins]');
    if (!q) return;
    const input = root.querySelector(`#c3-in-${q.dataset.ins}`);
    input.value = q.dataset.text;
    input.focus();
  });

  const otherHalf = root.querySelector('.dc3-c3__half.is-other');
  const flipBtn = root.querySelector('#c3-flip');
  let flipped = isMobileWidth();
  const syncFlip = () => {
    otherHalf?.classList.toggle('is-flipped', flipped);
    otherHalf?.setAttribute('aria-label', flipped ? '맞은편 사람 쪽 (180도 돌림)' : '맞은편 사람 쪽');
    flipBtn?.setAttribute('aria-pressed', String(flipped));
  };
  syncFlip();
  flipBtn?.addEventListener('click', () => {
    flipped = !flipped;
    syncFlip();
    haptic('select');
  });

  const dict = root.querySelector('#c3-dict');
  const foot = root.querySelector('#c3-foot');
  const FOOT_IDLE = '대화는 이 화면에만 있어요. 닫으면 지워져요.';
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  let want = false;
  if (!SR) {
    dict.disabled = true;
    foot.textContent = '이 기기에서는 받아 적기를 쓸 수 없어요. 글로 써서 보여 주세요.';
  }
  const stopDict = () => { want = false; try { rec?.stop(); } catch { /* ignore */ } rec = null; };
  const startDict = () => {
    rec = new SR();
    rec.lang = 'ko-KR';
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (e) => {
      for (let k = e.resultIndex; k < e.results.length; k++) {
        if (!e.results[k].isFinal) continue;
        const t = String(e.results[k][0].transcript || '').trim();
        if (t) { msgs.push({ from: 'other', text: t, dictated: true }); haptic('ok'); draw(); }
      }
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        want = false; dict.checked = false;
        foot.textContent = '마이크가 막혀 있어요. 주소창의 자물쇠에서 마이크를 허용한 뒤 다시 켜 주세요.';
      } else if (e.error === 'network') {
        want = false; dict.checked = false;
        foot.textContent = '받아 적기는 인터넷이 필요해요. 연결을 확인한 뒤 다시 켜 주세요.';
      } else if (e.error === 'audio-capture') {
        want = false; dict.checked = false;
        foot.textContent = '마이크를 찾지 못했어요.';
      }
    };
    rec.onend = () => { if (want) { try { rec.start(); } catch { /* 이미 시작됨 */ } } };
    try { rec.start(); } catch { /* ignore */ }
  };
  dict?.addEventListener('change', () => {
    clearTimeout(timer);
    if (dict.checked) {
      want = true;
      foot.textContent = '듣고 받아 적는 중이에요. 브라우저의 음성 인식을 쓰고, 기기에 따라 음성이 인식 서비스로 보내질 수 있어요. 립랩에는 저장하지 않아요.';
      startDict();
    } else { stopDict(); foot.textContent = FOOT_IDLE; }
  });

  const onKey = (e) => { if (e.key === 'Escape') (window.liplabBack ? window.liplabBack() : ctx.back()); };
  document.addEventListener('keydown', onKey);
  draw();
  return () => { clearTimeout(timer); stopDict(); document.removeEventListener('keydown', onKey); };
}
