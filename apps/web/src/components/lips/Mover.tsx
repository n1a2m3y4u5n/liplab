import { Suspense, useEffect, useRef, useState } from 'react';
import type { Track } from '@liplab/avatar-motion';
import type { LipClock } from './clock';
import { Head3DMover, want3d } from './head3d';
import css from './Mover.module.css';

/** 화면 읽기 프로그램에도 '기계로 만든 입' 표를 전한다(눈에 보이는 표는 aria-hidden, 접근성 채점 3차 2026-12-09) */
const MADE = ', 기계로 만든 입';

/**
 * 말하는 입 하나: 실사 3D 얼굴(개발·데모 빌드). 독화 수업의 '말하는 입'·'나란히 비교', 학습 탭의 독화 머리가 같이 쓴다.
 * - 3D를 불러오는 동안은 칸이 조용히 숨 쉬고, 준비되면 얼굴이 나타난다. 얼굴 뒤는 투명이라 무대 색이 비친다.
 * - 3D를 그릴 수 없으면(WebGL 없음, 두상 없는 정식 빌드, 자동 시험, 불러오기 실패) 그림 없이 한 줄만 쓴다.
 *   예전 2D 입술 선화는 사장님 금지(만화 입 그림)에 해당해 걷어 냈다(2026-12-09).
 */
export function Mover({ clock, track, label, onTap, size = 'lg', made = true }: { clock: LipClock; track: Track; label: string; onTap?: () => void; size?: 'lg' | 'md' | 'fill'; made?: boolean }) {
  const [three, setThree] = useState<'off' | 'loading' | 'ready'>(() => (want3d() ? 'loading' : 'off'));
  const root = useRef<HTMLDivElement>(null);
  // 3D가 없을 때도 시계가 이 칸이 보이는지 알아야 재생을 멈추고 이어 간다
  useEffect(() => (root.current ? clock.observe(root.current) : undefined), [clock]);
  const ready = three === 'ready';
  return (
    <div
      ref={root}
      className={css.mover}
      data-size={size}
      data-tap={onTap ? '' : undefined}
      data-three={ready || undefined}
      data-loading={three === 'loading' || undefined}
      data-off={three === 'off' || undefined}
      aria-busy={three === 'loading' || undefined}
      onClick={onTap}
      // 누르면 말하는 얼굴은 단추: 키보드(Enter·Space)로도 재생한다(접근성 검토 2026-12-09)
      role={onTap ? 'button' : ready ? 'img' : undefined}
      tabIndex={onTap ? 0 : undefined}
      onKeyDown={
        onTap
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onTap();
              }
            }
          : undefined
      }
      aria-label={ready ? label + MADE : onTap ? label : undefined}
    >
      {/* 낱말은 쓰지 않는다: 맞혀 보기 문제의 답을 미리 알려 주게 된다 */}
      {three === 'off' && <p className={css.none}>이 기기에서는 3D 얼굴을 볼 수 없어요</p>}
      {Head3DMover && three !== 'off' && (
        <Suspense fallback={null}>
          <Head3DMover clock={clock} track={track} onState={(s) => setThree(s === 'ready' ? 'ready' : 'off')} />
        </Suspense>
      )}
      {/* 정직한 표시: 사람을 찍은 것이 아니라 기계로 만든 입모양(언어치료사 채점 2026-12-09). 작은 미리보기 칸은 끈다 */}
      {made && ready && <span className={css.made} aria-hidden>기계로 만든 입</span>}
    </div>
  );
}
