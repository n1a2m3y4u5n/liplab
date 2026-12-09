import { useRef, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { EffortView, NoiseView } from '../../components/records/Panels';
import { useNoteMarkers, useRecords } from '../../components/records/useRecords';
import { Line, Lines } from '../../components/ui/Lines';
import { Panel } from '../../components/ui/Panel';
import { SheetHead } from '../../components/ui/SheetHead';
import { useCalm } from '../../components/ui/useCalm';
import { useEarNotes } from '../../state/notes';
import { useRealLife } from '../../state/reallife';
import { effortMean } from '../../state/records';
import { FamiliarFlow, LifeFlow } from './flows';
import css from './Trends.module.css';

type V = 'sounds' | 'effort' | 'noise' | 'life';

/**
 * 흐름 자세히(/records/trends, v6 Framed Sheet, 결정 0024):
 * PC 4:8 닫힌 그리드 — 왼쪽 볼 흐름 라디오 목록 + 내 귀 노트·소리 지도 링크 패널,
 * 오른쪽 선택한 흐름 패널 하나(익숙해진 소리 / 힘듦 / 잡음 속 / 실생활).
 */
export function Trends() {
  const calm = useCalm();
  const rec = useRecords();
  const markers = useNoteMarkers(rec.cal);
  const checkins = useRealLife((s) => s.entries).length;
  const notes = useEarNotes((s) => s.notes);
  const keyDates = notes.filter((n) => n.kind === 'mapping' || n.kind === 'device').length;
  const [q, setQ] = useSearchParams();
  const group = useRef<HTMLDivElement>(null);
  const noisy = rec.rows.filter((r) => r.noisy > 0).length;
  const effort = effortMean(rec.rows);
  const options: { value: V; label: string; now: string }[] = [
    { value: 'sounds', label: '익숙한 소리', now: `${rec.totals.familiar}개` },
    { value: 'effort', label: '힘듦', now: effort ? `평균 ${effort.mean.toFixed(1)}` : '아직' },
    ...(noisy ? [{ value: 'noise' as const, label: '잡음 속', now: `${noisy}번` }] : []),
    { value: 'life', label: '실생활', now: checkins ? `${checkins}번` : '아직' },
  ];
  const v: V = options.find((o) => o.value === q.get('v'))?.value ?? 'sounds';
  const go = (x: V) => setQ({ v: x }, { replace: true });

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === v);
    const next = options[(i + step + options.length) % options.length]!;
    go(next.value);
    requestAnimationFrame(() => group.current?.querySelector<HTMLElement>(`[data-v="${next.value}"]`)?.focus());
  };

  return (
    <div className={css.page}>
      <SheetHead
        back={{ to: '/records', label: '연습 기록' }}
        title="흐름 자세히"
        summary="한 번에 한 가지 흐름씩 살펴봐요."
      />

      <div className={css.trend}>
        <div className={css.rail}>
          <Panel title="볼 흐름" titleId="trend-pick-h" flush>
            <div ref={group} className={css.picks} role="radiogroup" aria-label="볼 흐름" onKeyDown={onKey}>
              {options.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  data-v={o.value}
                  className={css.pick}
                  aria-checked={v === o.value}
                  tabIndex={v === o.value ? 0 : -1}
                  onClick={() => go(o.value)}
                >
                  <b>{o.label}</b>
                  <span className={`${css.pickNow} num`}>
                    <span className="visually-hidden">, </span>
                    {o.now}
                  </span>
                </button>
              ))}
            </div>
          </Panel>

          <Panel title="함께 보기" titleId="trend-more-h" flush className={css.morePanel}>
            <div className={css.panelLines}>
              <Lines id="trend-more-list">
                <Line
                  to="/records/notes"
                  title="내 귀 노트"
                  meta={keyDates ? <>기기, 조절 <span className="num">{keyDates}</span>번</> : '기기, 조절 날짜'}
                />
                <Line
                  to="/records/map"
                  title="내 소리 지도"
                  meta={<><span className="num">{rec.totals.familiar}</span>개 익숙해요</>}
                />
                <Line
                  to="/records/report"
                  title="병원에 보여 줄 보고서"
                  meta="A4 한 장"
                />
              </Lines>
            </div>
          </Panel>
        </div>

        <Panel className={css.viewPanel}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={v}
              className={css.view}
              initial={calm ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              transition={{ duration: 0.2 }}
            >
              {v === 'sounds' && <FamiliarFlow rec={rec} />}
              {v === 'effort' && <EffortView rec={rec} markers={markers} />}
              {v === 'noise' && <NoiseView rec={rec} />}
              {v === 'life' && <LifeFlow rec={rec} />}
            </motion.div>
          </AnimatePresence>
        </Panel>
      </div>
    </div>
  );
}
