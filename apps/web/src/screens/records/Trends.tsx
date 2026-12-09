import { useRef, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { CaretRight } from '../../components/icons/lite';
import { EffortView, NoiseView } from '../../components/records/Panels';
import { useNoteMarkers, useRecords } from '../../components/records/useRecords';
import { useCalm } from '../../components/ui/useCalm';
import { useEarNotes } from '../../state/notes';
import { useRealLife } from '../../state/reallife';
import { effortMean } from '../../state/records';
import { FamiliarFlow, LifeFlow } from './flows';
import { Head } from './parts';
import css from './Records.module.css';
import dx from './Detail.module.css';

type V = 'sounds' | 'effort' | 'noise' | 'life';

/**
 * 흐름 자세히(/records/trends, 결정 0017·0020): 흐름 넷을 한 번에 하나씩. 고르기 넷은 이름과 지금 값(익숙한 소리 개수,
 * 힘듦 평균, 잡음 속 연습 횟수, 실생활 체크 횟수)을 한 줄로 보여 준다. PC는 왼쪽에 고르기, 오른쪽에 흐름 하나.
 * ?v=effort 같은 주소로 바로 열 수 있다. 잡음 속 연습이 없으면 그 칸은 없다.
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

  // 라디오 묶음: 화살표로 옮기면 고른 것도 바뀐다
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
      <Head back={{ to: '/records', label: '연습 기록' }} title="흐름 자세히" />
      <div className={css.trend}>
        <div>
          <div ref={group} className={css.picks} role="radiogroup" aria-label="볼 흐름" onKeyDown={onKey}>
            {options.map((o) => (
              <button
                key={o.value} type="button" role="radio" data-v={o.value} className={`${css.pick} ${dx.pick}`}
                aria-checked={v === o.value} tabIndex={v === o.value ? 0 : -1} onClick={() => go(o.value)}
              >
                {/* 색 면 타일(결정 0020): 지금 값이 크게, 이름은 한 줄. 읽는 순서는 이름 → 값 */}
                <b>{o.label}</b>
                <span className={css.pickNow}><span className="visually-hidden">, </span>{o.now}</span>
              </button>
            ))}
          </div>
          <Link to="/records/notes" className={css.notesRow} viewTransition>
            내 귀 노트
            <span>{keyDates ? `기기, 조절 ${keyDates}번` : '기기, 조절 날짜'}<CaretRight size={16} weight="bold" aria-hidden /></span>
          </Link>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={v}
            className={css.view}
            initial={calm ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.24 }}
          >
            {v === 'sounds' && <FamiliarFlow rec={rec} />}
            {v === 'effort' && <EffortView rec={rec} markers={markers} />}
            {v === 'noise' && <NoiseView rec={rec} />}
            {v === 'life' && <LifeFlow rec={rec} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
