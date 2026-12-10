// C4 · 함께 카드 — '나와 대화하는 법'을 고치고, 링크로 나눈다 (받는 사람은 로그인 없이 열어 봐요)
import { appHeader, button, chipButton, notice, icon, field, openSheet, toast, esc, enhance } from '../components.js';
import { NOTICE } from '../data.js';
import { staggerIn, haptic } from '../motion.js';
import { store, newCardId } from './dc3-extra.js';
import { USER } from '../data.js';
import authClient from '../auth-client.js';
import { encodeCard } from './c5-card-view.js';

const owner = () => { const u = authClient.getCachedSession().user; const n = (u?.displayName || '').trim(); return n && n !== '나' ? n : USER.name; };
const makeLink = () => {
  const lines = store.together.filter((l) => l.on).map((l) => l.text);
  const u = new URL(location.href);
  u.search = '';
  u.hash = `#/cards/view?d=${encodeCard({ n: owner(), l: lines })}`;
  return u.toString();
};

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
          <p class="dc3-c4__who">${esc(owner())} 님과 대화하는 법</p>
          <ol class="dc3-c4__prev" id="c4-prev"></ol>
          <p class="dc3-c4__sheetfoot">${icon('hearing', { size: 'sm' })}<span>이 카드는 로그인 없이 열려요.</span></p>
        </article>
        <div class="dc3-c4__share">
          ${button({ label: '링크 만들어 보내기', variant: 'primary', icon: 'share', block: true, id: 'c4-link' })}
          ${button({ label: '링크를 크게 보여 주기', variant: 'secondary', icon: 'phone', block: true, id: 'c4-qr' })}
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

  const copyLink = async (link) => {
    try { await navigator.clipboard.writeText(link); return true; } catch { return false; }
  };
  root.querySelector('#c4-link').addEventListener('click', async () => {
    if (!store.together.some((l) => l.on)) { toast('카드에 넣은 줄이 없어요. 줄을 켜 주세요', { icon: 'info' }); return; }
    const link = makeLink();
    sharedOn = true;
    const line = root.querySelector('#c4-linkline');
    line.innerHTML = `${icon('link', { size: 'sm' })} <strong class="dc3-c4__url" style="word-break:break-all">${esc(link.length > 90 ? `${link.slice(0, 70)}…` : link)}</strong> · 받는 사람은 로그인하지 않고 열어 볼 수 있어요`;
    haptic('ok');
    if (navigator.share) {
      try { await navigator.share({ title: '나와 대화하는 법', url: link }); return; } catch (e) { if (e?.name === 'AbortError') return; }
    }
    toast((await copyLink(link)) ? '링크를 복사했어요. 붙여 넣어서 보내세요' : '복사하지 못했어요. 아래 큰 글씨 보기에서 직접 옮겨 주세요', { icon: 'link' });
  });
  root.querySelector('#c4-qr').addEventListener('click', () => {
    if (!store.together.some((l) => l.on)) { toast('카드에 넣은 줄이 없어요. 줄을 켜 주세요', { icon: 'info' }); return; }
    const link = makeLink();
    openSheet({
      title: '링크를 크게 보여 주기',
      body: `<div class="dc3-qrnote">${icon('link', { size: 'md' })}<p>다른 사람 휴대폰에서 이 주소를 열면 카드가 보여요. 보내기 단추로 문자나 메신저에 바로 보낼 수 있어요.</p></div><p class="t-meta" style="word-break:break-all;user-select:all">${esc(link)}</p>`,
      actions: [
        { label: '닫기', variant: 'secondary' },
        {
          label: '복사하기', variant: 'primary', keepOpen: true,
          onClick: async () => { toast((await copyLink(link)) ? '링크를 복사했어요' : '복사하지 못했어요. 주소를 길게 눌러 복사해 주세요', { icon: 'link' }); },
        },
      ],
    });
  });
  draw();
  return () => { sharedOn = false; };
}
