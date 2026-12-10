// S4 · 선생님·보호자 숙제 — 연결 코드 입력·동의, 받은 숙제 확인
import { appHeader, button, field, toggleRow, progress, openModal, toast, notice, banner, esc } from '../components.js';
import { TODAY, LIP_LESSONS, NOTICE } from '../data.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss, get, set, illust } from './dc1-extra.js';

// 시안 예시 숙제: 오늘 추천(듣기 ㅅ·ㅈ)과 독화 2단계(ㅗ·ㅜ·ㅠ)
const SAMPLE = [
  { id: 'a', title: '듣기 · ㅅ과 ㅈ', focus: TODAY.title, per: 3, done: 2, until: '이번 주 일요일' },
  { id: 'b', title: `독화 · ${LIP_LESSONS[1].title}`, focus: LIP_LESSONS[1].jamo.join(' · '), per: 2, done: 0, until: '이번 주 일요일' },
];

function connected(items) {
  return `<section class="dc1-panel" aria-label="받은 숙제">
    <div class="dc1-panel__head"><h2>선생님이 낸 숙제</h2><span class="dc1-panel__meta num">${items.filter((x) => !x.hidden).length}개</span></div>
    ${banner({ icon: 'info', text: `${NOTICE.preview} 시안 예시예요.` })}
    <div>${items.map((h) => `<div class="dc1-hw${h.declined ? ' is-declined' : ''}${h.hidden ? ' is-hidden' : ''}" data-id="${h.id}"${h.hidden ? ' hidden' : ''}>
      <div class="dc1-hw__head"><span class="dc1-hw__title">${esc(h.title)}</span>${h.declined ? '<span class="dc1-state">하지 않기로 함</span>' : ''}</div>
      <p class="dc1-hw__meta">${esc(h.focus)}, 주 <b class="num">${h.per}</b>번, ${h.until}까지</p>
      ${h.declined ? '' : `<div class="dc1-hw__prog">${progress({ value: h.done, max: h.per, size: 'md', label: `이번 주 ${h.per}번 중 ${h.done}번` })}<span class="num">이번 주 ${h.done}/${h.per}번</span></div>`}
      <div class="dc1-hw__act">
        ${h.declined ? button({ label: '다시 할게요', variant: 'secondary', attrs: { 'data-act': 'again' } }) : button({ label: '지금 하기', variant: 'primary', href: h.id === 'a' ? '#/practice/listen' : '#/practice/lipread' })}
        ${h.declined ? '' : button({ label: '이번엔 하지 않을게요', variant: 'tertiary', attrs: { 'data-act': 'no' } })}
        ${button({ label: '내 화면에서 숨기기', variant: 'tertiary', attrs: { 'data-act': 'hide' } })}
      </div></div>`).join('')}</div>
    <p class="t-meta">하지 않기로 하면 선생님에게 보여요. 숨기기는 알리지 않아요.</p>
  </section>`;
}

function join() {
  return `<section class="dc1-panel" aria-label="연결 코드 입력">
    <h2>연결 코드 입력</h2>
    <p class="dc1-plain">선생님이나 보호자에게 받은 6자리 코드를 넣어요. 연결하면 낸 숙제가 여기에 나와요.</p>
    <div class="dc1-code">${field({ label: '연결 코드', placeholder: '예: K7M2QX', id: 's4-code', name: 'code' })}</div>
    ${toggleRow({ label: '연습 기록을 이 분에게 보여 줘도 좋아요', name: 'agree' })}
    ${button({ label: '연결하기', variant: 'primary', id: 's4-join', disabled: true })}
    <p class="t-meta">연결은 언제든 끊을 수 있어요. 보여 주는 것은 연습한 날과 어려워한 소리뿐이에요.</p>
  </section>`;
}

export function render() {
  useCss();
  return `<div class="page dc1-page">
    ${appHeader({ title: '선생님·보호자 숙제', back: '#/settings', settings: false })}
    <div class="dc1-split dc1-split--57" id="s4-root"></div>
  </div>`;
}

export function mount(root) {
  const host = root.querySelector('#s4-root');
  let on = get('hwOn', false);
  let items = get('hwItems', SAMPLE);
  const paint = () => {
    host.innerHTML = on
      ? `<div class="dc1-col" data-stagger>${connected(items)}</div>
         <div class="dc1-col" data-stagger><section class="dc1-panel" aria-label="연결 상태"><h2>연결됨</h2><p class="dc1-plain">선생님과 연결돼 있어요. 숙제는 오늘 화면에도 나와요.</p>${button({ label: '연결 끊기', variant: 'secondary', id: 's4-leave' })}</section></div>`
      : `<div class="dc1-col" data-stagger>${join()}</div>
         <div class="dc1-col" data-stagger><section class="dc1-panel" aria-label="아직 연결 없음"><div class="dc1-empty-wrap">${illust('app-empty-history')}<p class="dc1-lead" style="font-weight:var(--w-bold);color:var(--c-ink)">아직 받은 숙제가 없어요</p><p class="dc1-plain">코드를 넣으면 선생님이 낸 숙제가 이곳에 모여요. 숙제 없이도 연습은 그대로 할 수 있어요.</p></div></section></div>`;
    staggerIn(host);
    bind();
  };
  const bind = () => {
    const code = host.querySelector('#s4-code');
    const agree = host.querySelector('input[name="agree"]');
    const joinBtn = host.querySelector('#s4-join');
    if (joinBtn) {
      const check = () => { const ok = code.value.trim().length >= 6 && agree.checked; joinBtn.disabled = !ok; if (ok) joinBtn.removeAttribute('aria-disabled'); else joinBtn.setAttribute('aria-disabled', 'true'); };
      code.addEventListener('input', check); agree.addEventListener('change', check);
      joinBtn.addEventListener('click', () => { on = true; set('hwOn', true); haptic('ok'); toast('연결했어요', { icon: 'check-circle' }); paint(); });
    }
    host.querySelector('#s4-leave')?.addEventListener('click', () => openModal({
      title: '연결을 끊을까요?', body: '<p class="t-body">받은 숙제는 이 기기에서 지워요. 연습 기록은 그대로예요.</p>',
      actions: [{ label: '그대로 두기', variant: 'secondary' }, { label: '연결 끊기', variant: 'primary', onClick: () => { on = false; set('hwOn', false); paint(); toast('연결을 끊었어요', { icon: 'info' }); } }],
    }));
    host.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
      const id = b.closest('[data-id]').dataset.id;
      const it = items.find((x) => x.id === id);
      if (b.dataset.act === 'no') it.declined = true;
      if (b.dataset.act === 'again') it.declined = false;
      if (b.dataset.act === 'hide') it.hidden = true;
      set('hwItems', items); haptic('select'); paint();
    }));
  };
  paint();
}
