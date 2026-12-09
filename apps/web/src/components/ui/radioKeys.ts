import type { KeyboardEvent } from 'react';

/**
 * 라디오 묶음의 화살표 이동(ARIA 라디오 패턴, 접근성 검토 2026-12-09). 묶음(role="radiogroup")의 onKeyDown에 건다.
 * 화살표로 앞뒤 라디오에 포커스를 옮기고 그것을 고른다. 끝에서는 처음으로 돈다.
 * 탭 순서는 rovingTab으로: 고른 것(없으면 첫째)만 0, 나머지는 -1.
 */
export function radioKeys(e: KeyboardEvent<HTMLElement>): void {
  const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
  if (!d) return;
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
  const i = radios.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  const next = radios[(i + d + radios.length) % radios.length]!;
  next.focus();
  next.click();
}

/** 고른 것이 있으면 그것만, 없으면 첫째만 탭으로 닿는다 */
export const rovingTab = (checked: boolean, index: number, anyChecked: boolean): 0 | -1 => (checked || (!anyChecked && index === 0) ? 0 : -1);
