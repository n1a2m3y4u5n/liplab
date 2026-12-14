// 입 모양 문제와 입 모양 비교가 같이 쓰는 보기 설정. nd-face.js 의 창을 그대로 열고
// 처음 크기(문제는 얼굴 전체, 비교는 입 크게)와 창이 뜨는 자리만 피그마에 맞춘다.
import { faceCam, openFaceSettings } from '../nd-face.js';

/** 입 크게일 때만 얼굴 자리에 흰 바탕이 깔린다 */
export const showCam = (el, cam) => el.classList.toggle('np-mouth', cam === 'mouth');

export function openLipSettings({ anchor, fallback = 'front', hint = false, onCam, onHint }) {
  if (anchor.getAttribute('aria-expanded') === 'true') return null;
  const o = openFaceSettings({ anchor, hint, place: 'beside', onCam, onHint });
  const cam = faceCam(fallback);
  o.win.querySelectorAll('#fs-cam .n-pick__opt').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === cam)));
  if (o.win.style.top) {
    const r = anchor.getBoundingClientRect(); const b = o.win.getBoundingClientRect();
    const edge = matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches ? 20 : 56;
    o.win.style.left = `${Math.max(20, Math.min(r.right - 22, innerWidth - b.width - edge))}px`;
    o.win.style.top = `${Math.max(20, r.top - 12 - b.height)}px`;
  }
  return o;
}
