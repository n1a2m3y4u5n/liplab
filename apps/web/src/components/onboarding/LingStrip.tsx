import { m as motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { bandOf, BAND_LABEL } from '../../data/phonemes';
import { LING, type LingSound } from './checkStore';
import css from './LingStrip.module.css';

const MIN = 180;
const MAX = 9000;
const pos = (hz: number) => ((Math.log10(hz) - Math.log10(MIN)) / (Math.log10(MAX) - Math.log10(MIN))) * 100;
const MAJOR = [250, 500, 1000, 2000, 4000, 8000];
const MINOR = [315, 400, 630, 800, 1250, 1600, 2500, 3150, 5000, 6300];

/** Rough energy regions of the six Ling sounds (Ling 1976/2002; /i/ splits into a low F1 and a high F2). */
const REGION: Record<LingSound, [number, number][]> = {
  음: [[200, 480]],
  우: [[280, 900]],
  아: [[680, 1300]],
  이: [[260, 400], [2200, 3300]],
  쉬: [[1800, 4500]],
  스: [[4200, 8200]],
};
export const SYNTH: LingSound[] = ['쉬', '스', '음'];

type Props = { hits?: Record<LingSound, number> | null; reveal?: boolean };

/**
 * Where each Ling sound sits on the frequency ruler. Before the check it previews what will play;
 * after, a filled bar means "noticed at least once" and the two pips are the two presentations.
 */
export function LingStrip({ hits, reveal }: Props) {
  const reduce = useCalm();
  return (
    <div className={css.strip}>
      <div className={css.axis} aria-hidden>
        <span />
        <div className={css.ruler}>
          {MINOR.map((hz) => <i key={hz} style={{ left: `${pos(hz)}%` }} />)}
          {MAJOR.map((hz) => (
            <i key={hz} data-major data-hz={hz} style={{ left: `${pos(hz)}%` }}>
              <em className="mono">{hz >= 1000 ? `${hz / 1000}k` : hz}</em>
            </i>
          ))}
        </div>
        <span className="mono">Hz</span>
      </div>
      <ul className={css.rows}>
        {LING.map((s, i) => {
          const h = hits?.[s];
          const noticed = h === undefined ? undefined : h > 0;
          const regions = REGION[s];
          const mid = Math.sqrt(regions[regions.length - 1][0] * regions[regions.length - 1][1]);
          const a11y = `${s}, ${BAND_LABEL[bandOf(mid)]}${h === undefined ? '' : `, 2번 중 ${h}번 들렸어요`}`;
          return (
            <motion.li
              key={s}
              aria-label={a11y}
              initial={reveal && !reduce ? { opacity: 0, x: -8 } : false}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: reveal ? 0.1 + i * 0.07 : 0, duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            >
              <span className={css.name} aria-hidden>
                <b>{s}</b>
                {SYNTH.includes(s) && <small>합성</small>}
              </span>
              <span className={css.track} aria-hidden>
                {regions.map(([lo, hi]) => (
                  <i
                    key={lo}
                    data-band={bandOf(Math.sqrt(lo * hi))}
                    data-state={noticed === undefined ? 'preview' : noticed ? 'on' : 'off'}
                    style={{ left: `${pos(lo)}%`, width: `${pos(hi) - pos(lo)}%` }}
                  />
                ))}
              </span>
              <span className={css.pips} aria-hidden>
                {h === undefined ? null : [0, 1].map((k) => <i key={k} data-on={k < h || undefined} />)}
              </span>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}
