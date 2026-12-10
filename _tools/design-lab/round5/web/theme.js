// 립랩 5바퀴 · 테마 3종(BC1·BC2·BC3)과 마스코트 색(테마 / 보라 원본 D1) 전환
// - 선택은 localStorage에 기억한다.
// - URL 물음표(?theme=bc2&mascot=d1&clean=1)가 있으면 그 값을 먼저 따른다(촬영·비교용).
// - 화면 오른쪽 가장자리에 작은 '시안 바꾸기' 단추를 둔다(사장님 확인용).

import { openSheet, segmented, doka, esc, button } from './components.js';

export const THEMES = [
  { id: 'bc1', name: 'BC1 선명한 한 색', line: '연회색 바탕 + 깊은 파랑 1색 · Pretendard', swatch: '#155DFC' },
  { id: 'bc2', name: 'BC2 소리가 색이 된다', line: '먹색 단추 + 소리 높낮이 색 · Wanted Sans', swatch: '#18181B' },
  { id: 'bc3', name: 'BC3 표현적 대비', line: '따뜻한 주홍 + 밑턱 촉감 · Wanted Sans', swatch: '#CA3500' },
];

const K_THEME = 'liplab.theme';
const K_MASCOT = 'liplab.mascot';

export function getTheme() {
  const q = new URLSearchParams(location.search).get('theme');
  if (q && THEMES.some((t) => t.id === q)) return q;
  const saved = localStorage.getItem(K_THEME);
  return THEMES.some((t) => t.id === saved) ? saved : 'bc1';
}

export function getMascot() {
  const q = new URLSearchParams(location.search).get('mascot');
  if (q === 'theme' || q === 'd1') return q;
  return localStorage.getItem(K_MASCOT) === 'd1' ? 'd1' : 'theme';
}

export function applyTheme(id, { save = true } = {}) {
  const next = THEMES.some((t) => t.id === id) ? id : 'bc1';
  document.documentElement.dataset.theme = next;
  if (save) localStorage.setItem(K_THEME, next);
  window.dispatchEvent(new CustomEvent('theme:change', { detail: { theme: next } }));
  return next;
}

export function applyMascot(mode, { save = true } = {}) {
  const next = mode === 'd1' ? 'd1' : 'theme';
  document.documentElement.dataset.mascot = next;
  if (save) localStorage.setItem(K_MASCOT, next);
  window.dispatchEvent(new CustomEvent('mascot:change', { detail: { mascot: next } }));
  return next;
}

export function initTheme() {
  const qs = new URLSearchParams(location.search);
  const fromUrl = qs.has('theme') || qs.has('mascot');
  applyTheme(getTheme(), { save: !fromUrl });
  applyMascot(getMascot(), { save: !fromUrl });
  if (qs.get('clean') === '1') document.documentElement.dataset.clean = 'true';
}

/** 사장님 확인용 '시안 바꾸기' 단추와 시트 붙이기 */
export function mountThemeSwitcher({ routes, onReplayLoading }) {
  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'theme-fab';
  fab.id = 'btn-theme-switcher';
  fab.setAttribute('aria-label', '시안 바꾸기 열기');
  fab.textContent = '시안 바꾸기';
  document.body.appendChild(fab);

  const renderBody = () => {
    const cur = document.documentElement.dataset.theme || 'bc1';
    const curM = document.documentElement.dataset.mascot || 'theme';
    const groups = [];
    for (const r of routes) {
      let g = groups.find((x) => x.name === r.group);
      if (!g) { g = { name: r.group, items: [] }; groups.push(g); }
      g.items.push(r);
    }
    const routeLinks = groups.map((g) => `<p class="route-index__group">${esc(g.name)}</p>${g.items.map((r) => `<a href="#${esc(r.path)}" data-jump><b>${esc(r.id)}</b><span>${esc(r.title)}</span></a>`).join('')}`).join('');

    return `
      <div class="theme-list" role="group" aria-label="색 시안 고르기" style="display:flex;flex-direction:column;gap:8px;">
        ${THEMES.map((t) => `
          <button type="button" class="theme-opt" data-pick-theme="${t.id}" aria-pressed="${t.id === cur}">
            <span class="theme-opt__swatch" style="background:${t.swatch}"></span>
            <span><span class="theme-opt__name" style="display:block">${esc(t.name)}</span><span class="theme-opt__line">${esc(t.line)}</span></span>
          </button>`).join('')}
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:4px;">
        <div style="display:flex;align-items:center;gap:10px;">
          <span data-doka-preview>${doka({ size: 52 })}</span>
          <span class="t-section">도카 색</span>
        </div>
        ${segmented({
          label: '도카 색 고르기',
          value: curM,
          id: 'seg-mascot',
          options: [{ value: 'theme', label: '테마 따라' }, { value: 'd1', label: '보라 원본' }],
        })}
      </div>
      <div style="display:flex;gap:8px;margin-top:4px;">
        ${button({ label: '로딩 화면 다시 보기', variant: 'secondary', block: true, attrs: { 'data-replay-loading': '' } })}
      </div>
      <details style="margin-top:6px;">
        <summary class="t-section" style="min-height:44px;display:flex;align-items:center;cursor:pointer;">전체 ${routes.length + 1}화면 바로가기</summary>
        <p class="t-meta" style="margin-bottom:6px;">아래 ${routes.length}개 경로에 첫 로딩(L1)을 더해 총 ${routes.length + 1}화면이에요.</p>
        <nav class="route-index" aria-label="전체 화면">${routeLinks}</nav>
      </details>
    `;
  };

  fab.addEventListener('click', () => {
    const close = openSheet({ title: '시안 바꾸기', body: renderBody() });
    const scrim = document.querySelector('#overlay-root .scrim:last-child');
    if (!scrim) return;
    scrim.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-theme]');
      if (btn) {
        const next = applyTheme(btn.dataset.pickTheme);
        scrim.querySelectorAll('[data-pick-theme]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.pickTheme === next)));
        return;
      }
      if (e.target.closest('[data-replay-loading]')) {
        close();
        onReplayLoading?.();
        return;
      }
      if (e.target.closest('[data-jump]')) close();
    });
    scrim.addEventListener('seg:change', (e) => {
      if (e.target.id === 'seg-mascot') applyMascot(e.detail.value);
    });
  });
}
