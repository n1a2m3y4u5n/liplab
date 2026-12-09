import { PHONEMES, bandOf } from '../../data/phonemes';
import css from './LowHighStrip.module.css';

// 자리를 정하는 데만 쓰는 범위(화면에 숫자로 내지 않는다)
const MIN = 180;
const MAX = 9000;
const pos = (hz: number) => ((Math.log10(hz) - Math.log10(MIN)) / (Math.log10(MAX) - Math.log10(MIN))) * 100;

/**
 * 낮은 소리 ↔ 높은 소리 띠 하나(결정 0020): 예전 주파수 눈금(250~8k, Hz)을 걷어 내고, 이 문제의 소리를 띠 위
 * 제자리에 글자 칸으로 놓는다. 색은 그 소리의 높낮이(낮은 주황, 중간 노랑, 높은 보라). 칸이 겹치지 않게 조금 벌린다.
 */
export function LowHighStrip({ focus, label }: { focus: string[]; label?: string }) {
  const items = PHONEMES.filter((p) => focus.includes(p.label)).sort((a, b) => a.hz - b.hz);
  const gap = 14;
  const spread = items.map((p) => Math.min(94, Math.max(6, pos(p.hz))));
  for (let k = 0; k < 20; k++) {
    for (let i = 1; i < spread.length; i++) {
      const d = spread[i]! - spread[i - 1]!;
      if (d < gap) {
        const push = (gap - d) / 2;
        spread[i - 1]! -= push;
        spread[i]! += push;
      }
    }
    for (let i = 0; i < spread.length; i++) spread[i] = Math.min(94, Math.max(6, spread[i]!));
  }
  return (
    <div className={css.wrap} role="img" aria-label={label ?? `소리 ${focus.join(', ')}의 높낮이 위치`}>
      <div className={css.strip}>
        <span className={css.end} data-k="low" aria-hidden>낮은 소리</span>
        <span className={css.bar} aria-hidden>
          {items.map((p, i) => (
            <b key={p.id} className={css.mark} data-band={bandOf(p.hz)} style={{ left: `${spread[i]}%` }}>{p.label}</b>
          ))}
        </span>
        <span className={css.end} data-k="high" aria-hidden>높은 소리</span>
      </div>
    </div>
  );
}
