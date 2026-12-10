// G4 · 도카 꾸미기 — 옷장과 연습으로 받은 아이템으로 2D 도카 꾸미기 (2D 문법 준수)
import { appHeader, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';

const ITEMS = [
  { id: 'none', name: '기본 도카', tag: '기본' },
  { id: 'cap', name: '파란 모자', tag: '연습 보상' },
  { id: 'glasses', name: '둥근 안경', tag: '연습 보상' },
  { id: 'scarf', name: '산호 목도리', tag: '스토리 보상' },
  { id: 'crown', name: '물결 왕관', tag: '실전 보상' },
  { id: 'leaf', name: '새싹 핀', tag: '상황 챌린지 보상' },
];

function drawDoka(equipped) {
  let acc = '';
  if (equipped === 'cap') {
    acc = `<path d="M104 92 C 110 56 170 56 176 92 Z" fill="#0F766E"/><rect x="96" y="88" width="96" height="14" rx="7" fill="#0F766E"/>`;
  } else if (equipped === 'glasses') {
    acc = `<circle cx="122" cy="134" r="16" fill="none" stroke="#101828" stroke-width="5"/><circle cx="158" cy="134" r="16" fill="none" stroke="#101828" stroke-width="5"/><line x1="138" y1="134" x2="142" y2="134" stroke="#101828" stroke-width="5"/>`;
  } else if (equipped === 'scarf') {
    acc = `<rect x="96" y="182" width="88" height="22" rx="11" fill="#C93B0B"/><rect x="152" y="192" width="22" height="36" rx="9" fill="#C93B0B"/>`;
  } else if (equipped === 'crown') {
    acc = `<path d="M112 88 L120 62 L140 78 L160 62 L168 88 Z" fill="#F59E0B" stroke="#F59E0B" stroke-width="4" stroke-linejoin="round"/>`;
  } else if (equipped === 'leaf') {
    acc = `<path d="M140 88 Q 140 64 162 60 Q 160 82 140 88 Z" fill="#3B7A0B"/>`;
  }

  return `<svg viewBox="0 0 280 260" style="width:220px;height:210px" role="img" aria-label="꾸민 2D 도카">
    <ellipse cx="140" cy="232" rx="68" ry="11" fill="#101828" fill-opacity="0.08"/>
    <circle cx="52" cy="84" r="10" fill="none" stroke="#155DFC" stroke-opacity="0.28" stroke-width="4"/>
    <circle cx="228" cy="70" r="14" fill="none" stroke="#155DFC" stroke-opacity="0.22" stroke-width="4"/>
    <rect x="82" y="88" width="116" height="114" rx="54" fill="#155DFC"/>
    <path d="M98 184 A 54 54 0 0 0 194 118 A 56 56 0 0 1 98 184 Z" fill="#193CB8" opacity="0.38"/>
    <circle cx="122" cy="134" r="7" fill="#101828"/>
    <circle cx="158" cy="134" r="7" fill="#101828"/>
    <circle cx="106" cy="148" r="8" fill="#93C5FD" fill-opacity="0.55"/>
    <circle cx="174" cy="148" r="8" fill="#93C5FD" fill-opacity="0.55"/>
    <path d="M124 152 Q 140 166 156 152" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>
    ${acc}
  </svg>`;
}

export function render() {
  const saved = localStorage.getItem('liplab.doka.acc') || 'cap';
  const curItem = ITEMS.find((it) => it.id === saved) || ITEMS[0];
  const tiles = ITEMS.map((it) => `
    <button type="button" class="v4-item-tile" data-acc="${it.id}" aria-pressed="${saved === it.id}" data-ripple>
      <span>${esc(it.name)}</span>
    </button>
  `).join('');

  return `<div class="page">
    ${appHeader({ title: '도카 꾸미기', back: '#/play', settings: false })}
    <div class="v4-ob-shell">
      <section class="v4-doka-stage" data-stagger aria-label="내 2D 도카">
        <span class="v4-kicker" id="gd-tag">${esc(curItem.name)} · ${esc(curItem.tag)}</span>
        <div id="gd-stage">${drawDoka(saved)}</div>
      </section>
      <section class="v4-ob-panel" data-stagger aria-label="도카 옷장">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
          <h2 class="v4-h1">옷장 · 받은 아이템</h2>
          <span class="v4-inline-chip num">6개 보유</span>
        </div>
        <div class="v4-wardrobe-grid" role="group" aria-label="아이템 고르기">${tiles}</div>
      </section>
    </div>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
  root.querySelectorAll('[data-acc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.acc;
      const it = ITEMS.find((x) => x.id === id) || ITEMS[0];
      localStorage.setItem('liplab.doka.acc', id);
      root.querySelector('#gd-stage').innerHTML = drawDoka(id);
      const tag = root.querySelector('#gd-tag');
      if (tag) tag.textContent = `${it.name} · ${it.tag}`;
      root.querySelectorAll('[data-acc]').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
      haptic('select');
    });
  });
}
