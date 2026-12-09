import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { emptyParams, evaluate, type Track } from '@liplab/avatar-motion';
import { MouthFront, type FaceHandle } from './Face';
import type { LipClock } from './clock';
import { Head3DMover, want3d } from './head3d';
import css from './Mover.module.css';

/**
 * 말하는 입 하나: 실사 3D 얼굴(개발·데모 빌드) 또는 입술 선화. 독화 수업의 '말하는 입'·'나란히 비교', 학습 탭의
 * 독화 머리가 같이 쓴다. 3D를 불러오는 동안은 얼굴 바탕만 조용히 숨 쉬고(선화가 잠깐 비치면 만화 입처럼 보였다),
 * 준비되면 얼굴이 나타난다. 3D가 없는 빌드이거나 실패하면 선화를 보인다.
 */
export function Mover({ clock, track, label, onTap, size = 'lg', made = true }: { clock: LipClock; track: Track; label: string; onTap?: () => void; size?: 'lg' | 'md' | 'fill'; made?: boolean }) {
  const handle = useRef<FaceHandle>(null);
  const [three, setThree] = useState<'off' | 'loading' | 'ready'>(() => (want3d() ? 'loading' : 'off'));
  const root = useRef<HTMLDivElement>(null);
  const initial = useMemo(() => evaluate(track, Math.min(clock.t, track.duration)), [track, clock]);
  useEffect(() => {
    const out = emptyParams();
    const off = clock.subscribe((t) => {
      evaluate(track, Math.min(t, track.duration), out);
      handle.current?.draw(out);
    });
    const unobserve = root.current ? clock.observe(root.current) : () => undefined;
    return () => {
      off();
      unobserve();
    };
  }, [clock, track]);
  return (
    <div
      ref={root}
      className={css.mover}
      data-size={size}
      data-tap={onTap ? '' : undefined}
      data-three={three === 'ready' || undefined}
      data-loading={three === 'loading' || undefined}
      aria-busy={three === 'loading' || undefined}
      onClick={onTap}
      // 누르면 말하는 얼굴은 단추: 키보드(Enter·Space)로도 재생한다(접근성 검토 2026-12-09)
      role={onTap ? 'button' : three === 'ready' ? 'img' : undefined}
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
      aria-label={onTap || three === 'ready' ? label : undefined}
    >
      {three === 'off' && <MouthFront params={initial} handle={handle} crop="icon" label={label} />}
      {Head3DMover && three !== 'off' && (
        <Suspense fallback={null}>
          <Head3DMover clock={clock} track={track} onState={(s) => setThree(s === 'ready' ? 'ready' : 'off')} />
        </Suspense>
      )}
      {/* 정직한 표시: 사람을 찍은 것이 아니라 기계로 만든 입모양(언어치료사 채점 2026-12-09). 작은 미리보기 칸은 끈다 */}
      {made && three === 'ready' && <span className={css.made} aria-hidden>기계로 만든 입</span>}
    </div>
  );
}
