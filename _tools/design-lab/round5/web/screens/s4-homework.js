// S4 · 숙제 (피그마 '설정' 임시 화면 '나. 숙제를 나란히'): 받은 숙제 · 연결 코드 넣기
import { nButton, nField, nIcon, esc } from '../nd.js';
import { toast } from '../components.js';
import { TODAY, LIP_LESSONS } from '../data.js';
import { haptic } from '../motion.js';
import { get, set } from './dc1-extra.js';
import { nsHead, nsSwitchRow, nsRow, nsAsk } from './nd-settings.js';

export const nd = true;

// 미리보기 숙제: 오늘 추천(듣기 ㅅ·ㅈ)과 입 모양 2단계(ㅗ·ㅜ·ㅠ)
const SAMPLE = [
  { id: 'a', title: '듣기 · ㅅ과 ㅈ', focus: TODAY.title, per: 3, done: 2, until: '이번 주 일요일' },
  { id: 'b', title: `독화 · ${LIP_LESSONS[1].title}`, focus: LIP_LESSONS[1].jamo.join(' · '), per: 2, done: 0, until: '이번 주 일요일' },
];
const VIEW = {
  a: { kind: '듣기', sound: 'ㅅ · ㅈ', href: '#/practice/listen' },
  b: { kind: '입 모양', sound: LIP_LESSONS[1].jamo.join(' · '), href: '#/practice/lipread' },
};

function card(h, first) {
  const v = VIEW[h.id] ?? { kind: h.title, sound: h.focus, href: '#/practice' };
  const line = h.declined ? '이번엔 안 하기로 했어요' : h.done ? `일요일까지 ${h.per}번 중 ${h.done}번 했어요` : `일요일까지 ${h.per}번 해요`;
  return `<article class="ns-hw__card" data-id="${esc(h.id)}" aria-label="${esc(v.kind)} 숙제">
    <div class="ns-hw__top"><span class="n-t-sub n-c-sub">${esc(v.kind)}</span><button type="button" class="ns-hw__more" data-more aria-haspopup="dialog" aria-label="${esc(v.kind)} 숙제 더 보기">${nIcon('todo')}</button></div>
    <p class="n-t-practice">${esc(v.sound)}</p>
    <div class="ns-hw__bars" aria-hidden="true">${Array.from({ length: h.per }, (_, i) => `<i${i < h.done ? ' class="is-on"' : ''}></i>`).join('')}</div>
    <p class="ns-hw__line n-t-body">${line}</p>
    ${h.declined ? nButton({ label: '다시 할게요', block: true, attrs: { 'data-again': true } }) : nButton({ label: '지금 하기', kind: first ? 'main' : 'plain', block: true, href: v.href })}
  </article>`;
}

function connected(items) {
  const list = items.filter((x) => !x.hidden);
  const first = list.find((x) => !x.declined)?.id;
  return `<div class="ns-col">
    ${list.length ? `<section class="ns-hw" aria-label="받은 숙제">${list.map((h) => card(h, h.id === first)).join('')}</section>` : '<p class="n-t-body n-c-sub">아직 받은 숙제가 없어요.</p>'}
    <section class="ns-hw__link"><div><h2 class="n-t-card">선생님과 연결돼 있어요</h2><p class="n-t-body n-c-sub">연습한 날과 어려워한 소리만 보여 드려요.</p></div>${nButton({ label: '연결 끊기', id: 's4-leave' })}</section>
  </div>`;
}

const join = () => `<section class="ns-join ns-group" style="gap:var(--n-s-3)" aria-label="선생님과 연결하기">
    <p class="n-t-body n-c-sub">아직 받은 숙제가 없어요.<br/>선생님에게 받은 코드를 넣어 주세요.</p>
    ${nField({ label: '연결 코드', id: 's4-code', placeholder: '예: K7M2QX', attrs: { maxlength: 6, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' } })}
    <div class="ns-rows">${nsSwitchRow({ label: '연습 기록을 이 분에게 보여 줘도 좋아요', on: false, id: 's4-agree' })}</div>
    ${nButton({ label: '연결하기', kind: 'main', id: 's4-join', block: true, disabled: true })}
  </section>`;

export function render(ctx) {
  const on = get('hwOn', false) || ctx?.query?.get('state') === 'on';
  return `<div class="n-page ns-page">${nsHead({ title: '숙제' })}<div id="s4-root">${on ? connected(get('hwItems', SAMPLE)) : join()}</div></div>`;
}

export function mount(root, ctx) {
  const host = root.querySelector('#s4-root');
  let on = get('hwOn', false) || ctx?.query?.get('state') === 'on';
  const items = get('hwItems', SAMPLE);
  const paint = () => { host.innerHTML = on ? connected(items) : join(); };
  const save = () => { set('hwItems', items); haptic('select'); paint(); };
  const check = () => {
    const b = host.querySelector('#s4-join'); if (!b) return;
    b.disabled = !(host.querySelector('#s4-code').value.trim().length >= 6 && host.querySelector('#s4-agree').getAttribute('aria-checked') === 'true');
  };
  const onClick = (e) => {
    const it = items.find((x) => x.id === e.target.closest('[data-id]')?.dataset.id);
    if (e.target.closest('[data-more]')) {
      const o = nsAsk({
        title: `${VIEW[it.id]?.kind ?? ''} 숙제`,
        body: `<div class="ns-rows">${it.declined ? '' : nsRow({ label: '이번엔 안 하기', attrs: { 'data-do': 'no' } })}${nsRow({ label: '숨기기', attrs: { 'data-do': 'hide' } })}</div>`,
        actions: [{ label: '닫기', kind: 'plain' }],
      });
      o.win.addEventListener('click', (ev) => {
        const act = ev.target.closest('[data-do]')?.dataset.do; if (!act) return;
        o.close(); if (act === 'no') it.declined = true; else it.hidden = true; save();
      });
    } else if (e.target.closest('[data-again]')) { it.declined = false; save();
    } else if (e.target.closest('#s4-join')) { on = true; set('hwOn', true); haptic('ok'); toast('연결했어요', { icon: 'check-circle' }); paint();
    } else if (e.target.closest('#s4-leave')) {
      nsAsk({
        title: '연결을 끊을까요?', text: '받은 숙제는 이 기기에서 지워요.\n연습 기록은 그대로예요.',
        actions: [{ label: '그대로 두기' }, { label: '연결 끊기', onClick: () => { on = false; set('hwOn', false); paint(); toast('연결을 끊었어요', { icon: 'check-circle' }); } }],
      });
    }
  };
  host.addEventListener('click', onClick);
  host.addEventListener('input', check);
  host.addEventListener('n-switch', check);
}
