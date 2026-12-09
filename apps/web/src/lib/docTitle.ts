/**
 * 화면마다 다른 쪽 제목(WCAG 2.4.2, 접근성 검토 2026-12-09: 모든 화면의 제목이 같았다).
 * 화면의 첫 h1을 읽어 '〈h1〉 · LIPLAB'으로 둔다. 다른 코드가 제목을 직접 정한 동안(인쇄용 보고서 등)은 건드리지 않는다.
 * 화면은 늦게 불러오기 때문에 DOM 변화를 지켜보고, 한 프레임에 한 번만 읽는다.
 * 학습 탭은 네 종류가 한 h1('학습')을 같이 쓰므로 고른 종류 탭 이름을 붙인다: '학습 · 듣기 · LIPLAB'(접근성 3차 채점 7번).
 */

/** 학습 탭에서 고른 종류 이름('듣기'). 탭 안의 '추천' 꼬리표는 빼고 탭의 글자만 */
function trackName(): string | null {
  if (window.location.pathname !== '/practice') return null;
  const tab = document.querySelector('main [role="tablist"] [role="tab"][aria-selected="true"]');
  if (!tab) return null;
  const own = [...tab.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? '').join('').trim();
  return own || null;
}

export function startDocTitle(): void {
  const base = document.title;
  let mine = base;
  let queued = false;
  const sync = () => {
    queued = false;
    if (document.title !== mine && document.title !== base) return; // 누가 직접 정한 제목은 그대로
    const h1 = document.querySelector('main h1, h1');
    const name = h1?.textContent?.replace(/\s+/g, ' ').trim();
    const sub = name ? trackName() : null;
    const next = name ? `${name}${sub ? ` · ${sub}` : ''} · LIPLAB` : base;
    if (document.title !== next) document.title = next;
    mine = next;
  };
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(sync);
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-selected'] });
  sync();
}
