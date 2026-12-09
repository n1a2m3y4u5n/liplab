import { useSearchParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { EffortView, FamiliarView, LifeView, NoiseView } from '../../components/records/Panels';
import { useNoteMarkers, useRecords } from '../../components/records/useRecords';
import { PageHead } from '../../components/ui/PageHead';
import { Segmented } from '../../components/ui/Segmented';
import { useCalm } from '../../components/ui/useCalm';
import css from './Records.module.css';

type V = 'sounds' | 'effort' | 'noise' | 'life';

/**
 * 흐름 자세히(/records/trends): 연습 기록에서 옮겨 온 그래프를 한 번에 하나씩. 고르기 하나 → 결과 문장 한 줄 → 그림 하나.
 * ?v=effort 같은 주소로 바로 열 수 있다. 잡음 속 연습이 없으면 그 칸은 없다.
 */
export function Trends() {
  const calm = useCalm();
  const rec = useRecords();
  const markers = useNoteMarkers(rec.cal);
  const [q, setQ] = useSearchParams();
  const noisy = rec.rows.some((r) => r.noisy > 0);
  const options: { value: V; label: string }[] = [
    { value: 'sounds', label: '익숙한 소리' },
    { value: 'effort', label: '힘듦' },
    ...(noisy ? [{ value: 'noise' as const, label: '잡음 속' }] : []),
    { value: 'life', label: '실생활' },
  ];
  const v: V = options.find((o) => o.value === q.get('v'))?.value ?? 'sounds';

  return (
    <div className={css.page}>
      <PageHead back={{ to: '/records', label: '연습 기록' }} title="흐름 자세히" lead="지난 몇 주가 어떻게 흘렀는지 하나씩 봐요." />
      <div className={css.picker}>
        <Segmented<V> label="볼 흐름" value={v} onChange={(x) => setQ({ v: x }, { replace: true })} options={options} />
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
          {v === 'sounds' && <FamiliarView rec={rec} />}
          {v === 'effort' && <EffortView rec={rec} markers={markers} />}
          {v === 'noise' && <NoiseView rec={rec} />}
          {v === 'life' && <LifeView rec={rec} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
