// 립랩 5바퀴 · 움직임 도구 (물과 기포 모티프)
// - 파문: 누른 자리에서 물결이 번진다 (ripple)
// - 스프링: 누르면 살짝 눌렸다가 탄성 있게 돌아온다 (CSS :active + springBack)
// - 정답 기포: 맞히면 칸 안에서 작은 기포가 떠오른다 (bubbles)
// - 진동: 정답·오답·고르기 순간에 한 번 짧게 (haptic). 녹음 중에는 절대 울리지 않는다.
// round4/interact가 완성되면 같은 이름의 함수로 바꿔 끼운다.

const store = { recording: false };

export function reducedMotion() {
  return document.documentElement.dataset.reduceMotion === 'true'
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 파문: el 안에 누른 위치에서 원이 번진다. el은 position:relative; overflow:hidden 이어야 한다. */
export function ripple(el, event) {
  if (reducedMotion()) return;
  const rect = el.getBoundingClientRect();
  const x = (event?.clientX ?? rect.left + rect.width / 2) - rect.left;
  const y = (event?.clientY ?? rect.top + rect.height / 2) - rect.top;
  const r = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));
  const dot = document.createElement('span');
  dot.className = 'ripple';
  dot.style.cssText = `width:${r * 2}px;height:${r * 2}px;left:${x - r}px;top:${y - r}px;`;
  el.appendChild(dot);
  dot.addEventListener('animationend', () => dot.remove(), { once: true });
}

/** 스프링 복원: 손을 뗀 순간 0.96 → 1.015 → 1 */
export function springBack(el) {
  if (reducedMotion() || !el.animate) return;
  el.animate(
    [{ transform: 'scale(0.96)' }, { transform: 'scale(1.015)', offset: 0.6 }, { transform: 'scale(1)' }],
    { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
}

/** 정답 기포 + 물결 링: el 안에 기포 여러 개와 번지는 물결 링이 떠오른다 */
export function bubbles(el, { count = 9, color } = {}) {
  if (reducedMotion()) return;
  let layer = el.querySelector(':scope > .opt__bubbles');
  if (!layer) {
    layer = document.createElement('span');
    layer.className = 'opt__bubbles';
    el.appendChild(layer);
  }
  if (color) layer.style.color = color;
  // 번지는 물결 링 2겹
  for (let r = 0; r < 2; r++) {
    const ring = document.createElement('span');
    ring.className = 'water-ring';
    ring.style.cssText = `--delay:${r * 110}ms;`;
    layer.appendChild(ring);
    ring.addEventListener('animationend', () => ring.remove(), { once: true });
  }
  for (let i = 0; i < count; i++) {
    const b = document.createElement('span');
    const size = 6 + Math.round(Math.random() * 11);
    b.className = 'bubble';
    b.style.cssText = `width:${size}px;height:${size}px;left:${12 + Math.random() * 76}%;`
      + `--dx:${Math.round((Math.random() - 0.5) * 28)}px;--dy:${-46 - Math.round(Math.random() * 54)}px;`
      + `--delay:${i * 42}ms;--dur:${640 + Math.round(Math.random() * 260)}ms;`;
    layer.appendChild(b);
    b.addEventListener('animationend', () => b.remove(), { once: true });
  }
}

/** 오답 잔물결: 부드럽게 퍼지는 물결 파동 + 짧은 흔들림 */
export function waterWave(el) {
  if (reducedMotion() || !el) return;
  let layer = el.querySelector(':scope > .opt__bubbles');
  if (!layer) {
    layer = document.createElement('span');
    layer.className = 'opt__bubbles is-err';
    el.appendChild(layer);
  } else {
    layer.classList.add('is-err');
  }
  const wave = document.createElement('span');
  wave.className = 'water-wave-err';
  layer.appendChild(wave);
  wave.addEventListener('animationend', () => wave.remove(), { once: true });
}

/** 진동: 'ok' | 'err' | 'select'. 설정에서 끌 수 있고, 녹음 중에는 울리지 않는다. */
export function haptic(kind = 'select') {
  if (store.recording) return;
  if (document.documentElement.dataset.haptic === 'off') return;
  if (localStorage.getItem('liplab.haptic') === 'off') return;
  if (!navigator.vibrate) return;
  const pattern = { ok: [14], err: [10, 50, 10], select: [6] }[kind] ?? [6];
  try { navigator.vibrate(pattern); } catch { /* 지원 안 함 */ }
}

/** 진동을 끈 설정·녹음 중이면 false. 소리 모양을 따라 떨리는 진동(듣기 시각 보조)도 같은 설정을 따른다 */
export function hapticOn() {
  if (store.recording) return false;
  if (typeof document !== 'undefined' && document.documentElement.dataset.haptic === 'off') return false;
  try { if (localStorage.getItem('liplab.haptic') === 'off') return false; } catch { /* 계속 */ }
  return typeof navigator !== 'undefined' && !!navigator.vibrate;
}
/** 긴 진동 무늬(켬·끔 ms 번갈아). 빈 배열·[0]은 멈춤 */
export function hapticPattern(pattern) {
  if (!hapticOn()) return false;
  try { return navigator.vibrate(pattern.length ? pattern : 0); } catch { return false; }
}

/** 말하기 녹음 중 표시: true인 동안 haptic()이 조용해진다 */
export function setRecording(on) { store.recording = !!on; }

/** 숫자 세기: el의 글자를 0(또는 from)에서 to까지 올린다 */
export function countUp(el, to, { from = 0, duration = 560, decimals = 0, suffix = '' } = {}) {
  const fmt = (v) => `${v.toFixed(decimals)}${suffix}`;
  if (reducedMotion()) { el.textContent = fmt(to); return; }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const e = 1 - Math.pow(1 - t, 3);
    el.textContent = fmt(from + (to - from) * e);
    if (t < 1) requestAnimationFrame(step);
  };
  el.textContent = fmt(from);
  requestAnimationFrame(step);
}

/** 순차 등장: root 안 [data-stagger] 덩어리가 가볍게 올라옴 (메인 스레드 지연 시 빈 화면 방지) */
export function staggerIn(root) {
  if (reducedMotion()) return;
  const items = root.querySelectorAll('[data-stagger]');
  items.forEach((el, i) => {
    el.animate?.(
      [{ opacity: 0.92, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
      { duration: 220, delay: Math.min(i * 35, 140), easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none' },
    );
  });
}

/** 흔들기 (오답 칸 등) */
export function shake(el) {
  // 모션 규칙: 거친 흔들기 금지. 살짝 가라앉는 한 번(2px)만, 그리고 '다시 듣기' 단추를 숨 쉬듯 강조.
  if (reducedMotion() || !el || !el.animate) return;
  el.animate(
    [{ transform: 'translateY(0)' }, { transform: 'translateY(2px)' }, { transform: 'translateY(0)' }],
    { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
  const root = el.closest('#view') || document;
  const btn = root.querySelector('[data-play], #btn-t1-compare, #btn-rev-replay, #btn-speak-sample-m, .mo-replay-target');
  if (btn) {
    btn.classList.remove('mo-replay-nudge');
    void btn.offsetWidth;
    btn.classList.add('mo-replay-nudge');
    window.setTimeout(() => btn.classList.remove('mo-replay-nudge'), 720);
  }
}
