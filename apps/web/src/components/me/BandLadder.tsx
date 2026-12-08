import { BAND_NAME, type Band } from '../../state/profile';
import css from './BandLadder.module.css';

/**
 * The starting band shown as a position on a ruler, not a progress bar: every step is equally
 * fine, there is no "level up". Fine ticks between steps keep the instrument feel.
 * `band={null}` draws the empty ruler (what will appear once there is a profile) — no marker, no guess.
 */
export function BandLadder({ band }: { band: Band | null }) {
  return (
    <div
      className={css.ladder}
      data-empty={band === null || undefined}
      role="img"
      aria-label={band === null ? '연습 시작점: 아직 정하지 않았어요' : `연습 시작점: 5단계 중 ${band + 1}번째, ${BAND_NAME[band]}`}
    >
      <div className={css.rule} aria-hidden>
        {Array.from({ length: 17 }, (_, i) => (
          <i key={i} data-major={i % 4 === 0 || undefined} data-on={band !== null && i === band * 4 ? '' : undefined} />
        ))}
        {band !== null && <b className={css.marker} style={{ left: `${(band / 4) * 100}%` }} />}
      </div>
      <ol className={css.labels} aria-hidden>
        {([0, 1, 2, 3, 4] as Band[]).map((b) => (
          <li key={b} data-on={b === band || undefined}>{BAND_NAME[b]}</li>
        ))}
      </ol>
    </div>
  );
}
