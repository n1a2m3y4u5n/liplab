// 3D 얼굴 미리 받기(작업 PERF): 앱이 뜨고 한가해지면 three 모듈과 이 기기에 맞는 GLB를 조용히 받아 둔다.
// → 연습·독화 화면에 들어갈 때 다시 받지 않는다. 데이터 절약·2G에서는 하지 않는다(prefetch3D 안에서 판단).
(() => {
  const run = () => {
    try {
      if (new URLSearchParams(location.search).get('no3d') === '1') return;
      import('./screens/practice-3d.js').then((m) => m.prefetch3D?.()).catch(() => {});
    } catch { /* 미리 받기는 실패해도 괜찮다 */ }
  };
  // 탭 첫 화면(연습·놀이·카드·기록)의 조각 파일: 첫 누름에서 받으면 폰에서 1초 넘게 화면이 안 바뀐다 → 한가할 때 하나씩 미리 받는다.
  // 데이터 절약·2G 에서는 하지 않는다. 모듈은 한 번 받아 두면 이동 때 다시 받지 않는다(실행은 처음 들어갈 때 화면 그릴 때).
  const TABS = ['/practice', '/play', '/cards', '/records'];
  const warmTabs = async () => {
    try {
      const conn = navigator.connection;
      if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))) return;
      const { ROUTE_MAP } = await import('./routes.js');
      for (const p of TABS) {
        await new Promise((res) => ('requestIdleCallback' in window ? window.requestIdleCallback(res, { timeout: 2000 }) : setTimeout(res, 400)));
        await ROUTE_MAP.get(p)?.load?.().catch(() => {});
      }
    } catch { /* 미리 받기는 실패해도 괜찮다 */ }
  };
  const idle = () => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(() => { warmTabs().then(run); }, { timeout: 5000 });
    else setTimeout(() => { warmTabs().then(run); }, 3000);
  };
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', () => setTimeout(idle, 800), { once: true });
})();
