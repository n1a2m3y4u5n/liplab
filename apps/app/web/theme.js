// 립랩 5바퀴 · 테마 3종(BC1·BC2·BC3)과 마스코트 색(테마 / 보라 원본 D1) 전환
// - 선택은 localStorage에 기억한다.
// - URL 물음표(?theme=bc2&mascot=d1&clean=1)가 있으면 그 값을 먼저 따른다(촬영·비교용).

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
  return 'bc1'; // 새 디자인은 색이 하나다. 예전에 고른 시안이 저장돼 있어도 쓰지 않는다.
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
