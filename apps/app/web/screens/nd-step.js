// 문제 사이 전환 화면 (2026-12-15 사장님: "각 문제 넘어갈 때 전환 화면이 있었으면 좋겠음")
// 한 문제를 끝내고(정답·오답 표시는 이미 다 보인 뒤) 다음 문제로 갈 때 0.7초 동안 흰 화면을 덮는다.
//   가운데 큰 '2 / 8'(다음 문제 번호) + 2D 도카가 한 번 통통, 화면 위 진행 막대는 제자리에서 한 칸 차오른다.
//   글자는 오른쪽에서 들어와 왼쪽으로 나간다(다음 문제가 옆에서 밀려 들어오는 느낌). 마지막 문제 뒤에는 '결과'.
// 흐름: 덮기(180ms) → swap(): 덮인 채로 다음 문제를 그린다 → 머물기(320ms) → 걷기(200ms) → done(): 재생 시작.
//   덮는 동안은 누르기·키가 막혀 두 번 눌림이 없고, 재생은 done() 에서만 시작해 소리가 겹치지 않는다.
//   움직임 줄이기(설정·기기)면 움직임 없이 번호만 0.35초 보여 준다.
// 쓰는 곳: 연습(듣기·독화·문장 읽기)과 놀이(독화 퀴즈·랭킹전·길 찾기·수수께끼·손님 응대). 모양은 nd-step.css.
import { doka } from '../mascot.js';
import { reducedMotion } from '../motion.js';

const IN_MS = 180; const HOLD_MS = 320; const OUT_MS = 200; const CALM_MS = 350;
let live = null; // 지금 떠 있는 전환(한 번에 하나)

/** 지금 전환 화면이 덮고 있는지(덮는 동안 재생·시간을 멈추고 싶은 화면이 쓴다) */
export const stepBusy = () => !!live;

/**
 * n: 다음 문제 번호(1부터), total: 전체 문제 수(없으면 번호만), last: 끝(결과로 감)
 * swap(): 다 덮였을 때 다음 문제를 그린다(마지막이면 결과 화면으로 간다). done(): 다 걷힌 뒤(재생 시작).
 * 돌려주는 함수: 취소(화면을 나갈 때). 취소하면 swap·done 중 아직 안 부른 것은 부르지 않는다.
 */
export function stepTo({ n, total = 0, last = false, swap = () => {}, done = () => {} } = {}) {
  if (live) return live.cancel; // 이미 넘어가는 중이면 한 번만(두 번 눌림 막기)
  const calm = reducedMotion();
  // 진행 막대: 화면의 막대 자리에 그대로 겹쳐 그려 '한 칸 차오름'이 제자리에서 보이게 한다
  const bar = document.querySelector('.n-focus .n-progress__bar, .n-progress__bar');
  const r = bar?.getBoundingClientRect();
  const now = Number(bar?.closest('[role="progressbar"]')?.getAttribute('aria-valuenow')) || Math.max(0, n - 1);
  const max = total || Number(bar?.closest('[role="progressbar"]')?.getAttribute('aria-valuemax')) || 0;
  const p0 = max ? Math.min(1, now / max) : 0; const p1 = last ? 1 : max ? Math.min(1, n / max) : 0;
  const barHtml = r && r.width > 0 && max ? `<span class="nd-step__bar" style="left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px"><i style="--p:${p0}"></i></span>` : '';
  const big = last ? '<strong class="nd-step__n is-word">결과</strong>'
    : `<strong class="nd-step__n n-num"><span class="nd-step__now">${n}</span>${total ? `<span class="nd-step__of"> / ${total}</span>` : ''}</strong>`;

  const el = document.createElement('div');
  el.className = `nd-step${calm ? ' is-calm' : ''}`;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `${barHtml}<div class="nd-step__mid"><span class="nd-step__doka">${doka({ pose: last ? 'happy' : 'cheer', size: 96, blink: false, label: '' })}</span>${big}</div>`;
  document.body.append(el);

  const timers = []; let swapped = false; let over = false;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const block = (e) => { e.preventDefault(); e.stopPropagation(); };
  const keys = (e) => { if (e.key !== 'Tab') block(e); };
  ['click', 'pointerdown', 'touchstart'].forEach((t) => el.addEventListener(t, block, true));
  document.addEventListener('keydown', keys, true);
  const remove = () => {
    if (over) return; over = true;
    timers.forEach(clearTimeout);
    document.removeEventListener('keydown', keys, true);
    window.removeEventListener('hashchange', cancel);
    el.remove();
    if (live === me) live = null;
  };
  // 마지막('결과') 전환은 결과를 그린 뒤 스스로 걷힌다: 결과로 가며 문제 화면이 치워져도(취소) 덮개는 남아 부드럽게 걷힌다
  const cancel = () => { if (last && swapped) return; remove(); };
  const me = { cancel };
  live = me;
  window.addEventListener('hashchange', cancel); // 화면을 나가면 덮개도 바로 없앤다

  const doSwap = () => {
    if (swapped || over) return; swapped = true;
    if (last) window.removeEventListener('hashchange', cancel); // 결과로 가는 주소 바뀜은 우리가 낸 것
    try { swap(); } catch (err) { remove(); throw err; }
  };
  const fill = () => el.querySelector('.nd-step__bar > i')?.style.setProperty('--p', p1);

  if (calm) {
    el.classList.add('is-on'); fill(); if (!last) doSwap();
    later(() => { if (last) doSwap(); remove(); done(); }, CALM_MS);
    return cancel;
  }
  requestAnimationFrame(() => requestAnimationFrame(() => { if (!over) { el.classList.add('is-on'); } }));
  // 다음 문제: 다 덮이면 바로 바꿔 그린다. 결과: '결과'를 보여 준 뒤 결과 화면을 그리고 걷는다
  later(() => { fill(); if (!last) doSwap(); }, IN_MS);
  later(() => { if (over) return; if (last) doSwap(); el.classList.add('is-out'); done(); }, IN_MS + HOLD_MS);
  later(remove, IN_MS + HOLD_MS + OUT_MS);
  return cancel;
}
