// 휴대폰다움: 키보드가 올라올 때 입력칸이 가리지 않게.
// - 화면 키보드가 떠 있으면 <html class="is-kb"> (아래 탭 막대를 숨겨 입력칸 자리를 비운다)
// - 입력칸에 들어가면, 키보드에 가려진 경우에만 보이는 곳으로 올린다
// 안전 영역(상태 표시줄·화면 구멍·제스처 막대)은 nd.css 의 --n-safe-* 로 처리한다.
let installed = false;

/* 기기 글자 크기(안드로이드 '글꼴 크기', 웹뷰 textZoom)가 크면 <html data-big-text> 를 붙인다.
   글자 크기는 기기가 이미 키웠으니 값은 그대로 두고, 줄바꿈·한 줄 배치만 큰 글자용으로 바꾼다(nd-*.css).
   기기 쪽이 정확한 배율을 알면 document.documentElement.dataset.bigText 를 직접 정해도 된다(NATIVE-HOOKS.md). */
function checkTextZoom() {
  const root = document.documentElement;
  if (root.dataset.bigTextFixed) return;
  const probe = document.createElement('span');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:absolute;left:-9999px;top:0;font:400 20px/1 sans-serif;white-space:nowrap;visibility:hidden';
  probe.textContent = '가가가가가';
  document.body.appendChild(probe);
  const ratio = probe.getBoundingClientRect().width / 100; // 보통이면 약 1
  probe.remove();
  if (ratio >= 1.3) root.dataset.bigText = ratio >= 1.75 ? '200' : '150';
  else delete root.dataset.bigText;
}

export function installDevice() {
  if (installed) return;
  installed = true;
  const vv = window.visualViewport;
  const root = document.documentElement;
  const typing = () => !!document.activeElement?.matches?.('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea, [contenteditable="true"]');
  let tall = 0;
  let wide = 0;
  const sync = () => {
    if (!vv || vv.scale > 1.05) return; // 손가락으로 확대해서 보는 중
    if (wide !== window.innerWidth) { wide = window.innerWidth; tall = 0; } // 돌리면 다시 잰다
    tall = Math.max(tall, vv.height, window.innerHeight);
    const kb = typing() && tall - vv.height > 120;
    root.classList.toggle('is-kb', kb);
    root.style.setProperty('--n-kb', kb ? `${Math.round(tall - vv.height)}px` : '0px');
  };
  if (vv) { vv.addEventListener('resize', sync); vv.addEventListener('scroll', sync); }
  window.addEventListener('orientationchange', () => { tall = 0; setTimeout(sync, 300); });

  document.addEventListener('focusin', (e) => {
    sync();
    const el = e.target;
    if (!typing() || !el?.getBoundingClientRect) return;
    // 키보드가 다 올라온 뒤에 한 번 본다
    setTimeout(() => {
      sync();
      const r = el.getBoundingClientRect();
      const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      const top = vv ? vv.offsetTop : 0;
      if (r.bottom > bottom - 16 || r.top < top + 8) {
        el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    }, 350);
  });
  document.addEventListener('focusout', () => setTimeout(sync, 100));
  sync();
  checkTextZoom();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkTextZoom(); }); // 설정에서 바꾸고 돌아왔을 때
}
