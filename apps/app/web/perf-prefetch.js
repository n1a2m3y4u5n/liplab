// 3D 얼굴 미리 받기(작업 PERF): 앱이 뜨고 한가해지면 three 모듈과 이 기기에 맞는 GLB를 조용히 받아 둔다.
// → 연습·독화 화면에 들어갈 때 다시 받지 않는다. 데이터 절약·2G에서는 하지 않는다(prefetch3D 안에서 판단).
(() => {
  const run = () => {
    try {
      if (new URLSearchParams(location.search).get('no3d') === '1') return;
      import('./screens/practice-3d.js').then((m) => m.prefetch3D?.()).catch(() => {});
    } catch { /* 미리 받기는 실패해도 괜찮다 */ }
  };
  const idle = () => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 5000 });
    else setTimeout(run, 3000);
  };
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', () => setTimeout(idle, 800), { once: true });
})();
