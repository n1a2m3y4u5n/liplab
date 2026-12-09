import { lazy } from 'react';
import { hasWebGL } from './Face3D';

/**
 * 실사 3D 얼굴(메타휴먼 LIPLAB 얼굴, 결정 0014)을 쓸 수 있는지와 그 부품. 독화의 '말하는 입'·'나란히 비교'·문제 화면이 같이 쓴다.
 * - 두상 파일이 개발 서버(/dev-model)에만 있어서 개발·데모 빌드에서만 불린다. 정식 빌드에서는 import.meta.env.DEV가
 *   false라 three.js와 함께 번들에서 빠지고, 화면은 입술 선화를 그대로 쓴다.
 * - 자동 시험(e2e)은 배포와 같은 선화를 본다. 화면 확인용으로 켤 때만 localStorage 'liplab.dev3d'='1'.
 */
export const Head3DMover = import.meta.env.DEV ? lazy(() => import('./Head3DMover')) : null;

export function want3d(): boolean {
  if (!Head3DMover) return false;
  try {
    if (navigator.webdriver && localStorage.getItem('liplab.dev3d') !== '1') return false;
  } catch {
    return false;
  }
  return hasWebGL();
}
