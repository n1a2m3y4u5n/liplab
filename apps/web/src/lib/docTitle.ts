/**
 * 화면마다 다른 쪽 제목(WCAG 2.4.2, 접근성 검토 2026-12-09: 모든 화면의 제목이 같았다).
 * 화면의 첫 h1을 읽어 '〈h1〉 · LIPLAB'으로 둔다. 다른 코드가 제목을 직접 정한 동안(인쇄용 보고서 등)은 건드리지 않는다.
 * 화면은 늦게 불러오기 때문에 DOM 변화를 지켜보고, 한 프레임에 한 번만 읽는다.
 */
export function startDocTitle(): void {
  const base = document.title;
  let mine = base;
  let queued = false;
  const sync = () => {
    queued = false;
    if (document.title !== mine && document.title !== base) return; // 누가 직접 정한 제목은 그대로
    const h1 = document.querySelector('main h1, h1');
    const name = h1?.textContent?.replace(/\s+/g, ' ').trim();
    const next = name ? `${name} · LIPLAB` : base;
    if (document.title !== next) document.title = next;
    mine = next;
  };
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(sync);
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
  sync();
}
