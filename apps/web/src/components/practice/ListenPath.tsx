import { Link } from 'react-router';
import { motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { ArrowRight, CaretRight } from '@phosphor-icons/react';
import { UNITS, contrastsOf, type UnitId } from '../../data/curriculum';
import { STATS, unitProgress } from '../../data/history';
import { mastery } from '../../data/mock';
import { FrequencyStrip } from '../FrequencyStrip';
import { BAND_VAR } from '../charts/useWidth';
import css from './ListenPath.module.css';

const EASE = [0.22, 1, 0.36, 1] as const;

type Props = {
  /** the unit the engine recommends now */
  current: UnitId;
  focus: string[];
  /** phoneme ids behind the recommendation */
  focusIds: string[];
};

/**
 * L0–L7 as one line. The line between two nodes is a ruler with one tick per contrast unit
 * of the unit above: filled in its band colour once mastered, outlined while practising.
 * Each node shows the unit's glyph set and a bar of its frequency-band mix.
 */
export function ListenPath({ current, focus, focusIds }: Props) {
  const reduce = useCalm();
  return (
    <ol className={css.path} aria-label="듣기 단원 길 L0부터 L7까지">
      {UNITS.map((u, i) => {
        const prog = unitProgress(u.id);
        const xs = contrastsOf(u.id);
        const done = prog.mastered + prog.placed;
        const state = done === prog.total ? 'done' : done + prog.practicing > 0 ? 'active' : 'next';
        const isCurrent = u.id === current;
        const bandTotal = prog.bands.reduce((a, b) => a + b, 0) || 1;
        return (
          <motion.li
            key={u.id}
            className={css.unit}
            data-state={state}
            data-current={isCurrent || undefined}
            data-last={i === UNITS.length - 1 || undefined}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 + i * 0.05, duration: 0.45, ease: EASE }}
          >
            <div className={css.rail} aria-hidden>
              <Link to={`/practice/listen/${u.id}`} className={`${css.node} sq`} tabIndex={-1}>
                <span className={`${css.nodeCode} mono`}>{u.id}</span>
                <b className={css.nodeGlyph}>{u.glyph}</b>
                <span className={css.nodeBands}>
                  {prog.bands.map((n, k) => n > 0 && (
                    <i key={k} style={{ flexGrow: n / bandTotal, background: BAND_VAR[(['low', 'mid', 'high'] as const)[k]] }} />
                  ))}
                </span>
              </Link>
              {i < UNITS.length - 1 && (
                <motion.span
                  className={css.spine}
                  initial={reduce ? false : { scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ delay: 0.15 + i * 0.07, duration: 0.5, ease: EASE }}
                >
                  {xs.map((x) => (
                    <i key={x.id} data-s={STATS[x.id].state} style={{ ['--c' as string]: BAND_VAR[x.band] }} />
                  ))}
                </motion.span>
              )}
            </div>

            <div className={css.body}>
              <Link to={`/practice/listen/${u.id}`} className={css.titleLink}>
                <span className={css.titleText}>
                  <b>{u.title}</b>
                  <small>{u.stage} · 밴드 {u.bands}</small>
                </span>
                <span className={`${css.count} mono`} aria-label={`대조 단위 ${prog.total}개 중 ${done}개 익숙함`}>
                  {done}<i>/</i>{prog.total}
                </span>
                <CaretRight size={18} aria-hidden className={css.chev} />
              </Link>

              {prog.placed > 0 && prog.placed === prog.total && <p className={css.placed}>소리 체크에서 이미 확인해서 건너뛰었어요</p>}

              <ul className={css.sets} aria-label={`${u.title} 대조 단위`}>
                {xs.slice(0, isCurrent ? xs.length : 6).map((x) => (
                  <li key={x.id} data-s={STATS[x.id].state} style={{ ['--c' as string]: BAND_VAR[x.band] }}>
                    {x.set.join('/')}
                  </li>
                ))}
                {!isCurrent && xs.length > 6 && <li data-more>+{xs.length - 6}</li>}
              </ul>

              {isCurrent && (
                <section className={`${css.reco} sq`} aria-labelledby="reco-title">
                  <h3 id="reco-title" className={css.recoTitle}>
                    <span className={css.recoTag}>추천</span> 내 소리 지도에서 헷갈린 영역
                  </h3>
                  <p className={css.recoWhy}>
                    {focus.join('·')}은 높은 소리라 작고 짧게 들려요. 첫 시도 정답이 지도에서 가장 낮아요.
                  </p>
                  <dl className={css.recoStats}>
                    {focusIds.map((id, k) => {
                      const m = mastery[id];
                      return (
                        <div key={id}>
                          <dt>{focus[k]}</dt>
                          <dd className="mono">{m && m.state !== 'new' ? `${Math.round(m.acc * 100)}%` : '—'}<small>{m && m.state !== 'new' ? `${m.trials}회` : `${m?.trials ?? 0}회 · 기록 적음`}</small></dd>
                        </div>
                      );
                    })}
                  </dl>
                  <FrequencyStrip focus={focus} />
                  <Link to={`/practice/listen/${u.id}`} className={`${css.recoCta} sq`} viewTransition>
                    {focus.join('·')} 단원 열기 <ArrowRight size={18} weight="bold" aria-hidden />
                  </Link>
                </section>
              )}
            </div>
          </motion.li>
        );
      })}
    </ol>
  );
}
