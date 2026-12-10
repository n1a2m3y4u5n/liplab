// C4 · 함께 카드 — '나와 대화하는 법'을 고치고, 링크로 나눈다 (받는 사람은 로그인 없이 열어 봐요)
import { appHeader, button, chipButton, notice, icon, field, openSheet, toast, esc, enhance } from '../components.js';
import { NOTICE } from '../data.js';
import { staggerIn, haptic } from '../motion.js';
import { store, newCardId } from './dc3-extra.js';

const EXAMPLE_LINK = 'liplab.example/t/영숙-4f2a';

export function render() {
  return `<div class="page">
    ${appHeader({ title: '함께 카드', back: '#/cards', settings: false })}
    <div class="dc3-c4" data-stagger>
      <section class="dc3-c4__edit" aria-label="나와 대화하는 법 고치기">
        <div class="dc3-head">
          <h2 class="t-section">나와 대화하는 법</h2>
          ${button({ label: '한 줄 추가', variant: 'tertiary', icon: 'plus', id: 'c4-add' })}
        </div>
        <ul class="dc3-c4__lines" id="c4-lines"></ul>
      </section>

      <section class="dc3-c4__side" aria-label="나누기">
        <article class="dc3-c4__sheet" aria-label="받는 사람이 보는 모습">
          <p class="dc3-c4__who">김영숙 님과 대화하는 법</p>
          <ol class="dc3-c4__prev" id="c4-prev"></ol>
          <p class="dc3-c4__sheetfoot">${icon('hearing', { size: 'sm' })}<span>이 카드는 로그인 없이 열려요.</span></p>
        </article>
        <div class="dc3-c4__share">
          ${button({ label: '링크 만들어 보내기', variant: 'primary', icon: 'share', block: true, id: 'c4-link' })}
          ${button({ label: '카메라 코드로 보여 주기', variant: 'secondary', icon: 'qr', block: true, id: 'c4-qr' })}
          <p class="t-meta" id="c4-linkline">받는 사람은 로그인하지 않고 열어 볼 수 있어요.</p>
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
  const lines = root.querySelector('#c4-lines');
  const prev = root.querySelector('#c4-prev');
  let sharedOn = false;

  const draw = () => {
    lines.innerHTML = store.together.map((l, i) => `
      <li class="dc3-c4__line${l.on ? '' : ' is-off'}" data-id="${l.id}">
        <span class="dc3-c4__n num">${i + 1}</span>
        <span class="dc3-c4__text">${esc(l.text)}</span>
        <span class="dc3-c4__acts">
          <button type="button" class="btn btn-icon" data-edit="${l.id}" aria-label="${i + 1}번째 줄 고치기">${icon('pencil')}</button>
          <label class="switch dc3-c4__sw" title="이 줄을 카드에 넣기"><input type="checkbox" role="switch" data-on="${l.id}" aria-label="${i + 1}번째 줄 카드에 넣기"${l.on ? ' checked' : ''}><span class="switch__track"></span><span class="switch__thumb"></span></label>
        </span>
      </li>`).join('');
    const on = store.together.filter((l) => l.on);
    prev.innerHTML = on.length
      ? on.map((l) => `<li>${esc(l.text)}</li>`).join('')
      : '<li class="dc3-c4__none">카드에 넣은 줄이 없어요. 줄을 켜 주세요.</li>';
    enhance(lines);
  };

  lines.addEventListener('change', (e) => {
    const t = e.target.closest('[data-on]');
    if (!t) return;
    store.together.find((l) => l.id === Number(t.dataset.on)).on = t.checked;
    haptic('select');
    draw();
  });
  lines.addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit]');
    if (b) edit(store.together.find((l) => l.id === Number(b.dataset.edit)));
  });

  function edit(line) {
    openSheet({
      title: line ? '줄 고치기' : '한 줄 추가',
      body: field({ label: '상대가 알아 두면 좋은 것', multiline: true, value: line?.text ?? '', id: 'c4-f' }),
      actions: [
        ...(line ? [{ label: '삭제', variant: 'secondary', onClick: () => { store.together = store.together.filter((l) => l !== line); toast('줄을 지웠어요', { icon: 'trash' }); draw(); } }] : [{ label: '취소', variant: 'secondary' }]),
        {
          label: '저장', keepOpen: true,
          onClick: (e, close) => {
            const ta = document.getElementById('c4-f');
            const v = ta.value.trim();
            if (!v) { ta.closest('.field').classList.add('is-error'); ta.focus(); return; }
            if (line) line.text = v; else store.together.push({ id: newCardId(), text: v, on: true });
            toast('저장했어요');
            close();
            draw();
          },
        },
      ],
    });
    setTimeout(() => document.getElementById('c4-f')?.focus(), 60);
  }
  root.querySelector('#c4-add').addEventListener('click', () => edit(null));

  root.querySelector('#c4-link').addEventListener('click', () => {
    sharedOn = true;
    root.querySelector('#c4-linkline').innerHTML = `${icon('link', { size: 'sm' })} <strong class="dc3-c4__url">${esc(EXAMPLE_LINK)}</strong> · 시안 예시 주소예요`;
    toast('링크를 복사했어요', { icon: 'link' });
    haptic('ok');
  });
  root.querySelector('#c4-qr').addEventListener('click', () => {
    openSheet({
      title: '카메라 코드로 보여 주기',
      body: `<div class="dc3-qrnote">${icon('qr', { size: 'md' })}<p>앞사람이 휴대폰 카메라로 비추면 이 카드가 열려요. 시안에서는 예시 화면으로만 안내해요.</p></div>`,
      actions: [{ label: '닫기', variant: 'secondary' }],
    });
  });
  draw();
  return () => { sharedOn = false; };
}
