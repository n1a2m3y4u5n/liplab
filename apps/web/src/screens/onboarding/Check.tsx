import { useCallback, useEffect, useState, type JSX } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowLeft, Info } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { useCalm } from '../../components/ui/useCalm';
import { Calibrate } from './check/Calibrate';
import { Detect } from './check/Detect';
import { Discriminate } from './check/Discriminate';
import { Words } from './check/Words';
import { Din } from './check/Din';
import { STAGE_NAMES, finishCheck, type StageProps } from './check/common';
import css from './Check.module.css';

const STAGES: ((p: StageProps) => JSX.Element)[] = [Calibrate, Detect, Discriminate, Words, Din];

/** /check/:stage — 소리 체크 0~4단계 (v6 Framed Sheet). */
export function Check() {
  const { stage } = useParams();
  const nav = useNavigate();
  const reduce = useCalm();
  const n = Number(stage);
  const valid = Number.isInteger(n) && n >= 0 && n <= 4;
  const [progress, setProgress] = useState(0);
  useEffect(() => { setProgress(0); window.scrollTo({ top: 0 }); }, [n]);
  const onProgress = useCallback((f: number) => setProgress(f), []);
  const onDone = useCallback((to: 'next' | 'start') => nav(to === 'start' ? '/start' : `/check/${n + 1}`), [nav, n]);

  if (!valid) return <Navigate to="/check/0" replace />;
  const Stage = STAGES[n];

  return (
    <div className={css.shell}>
      <div className={css.sheet}>
        <header className={css.top}>
          <div className={css.topInner}>
            <button type="button" className={css.back} onClick={() => nav(n === 0 ? '/onboarding/minutes' : `/check/${n - 1}`)} aria-label={n === 0 ? '질문으로 돌아가기' : '이전 단계'}>
              <ArrowLeft size={22} weight="bold" />
            </button>
            <ol className={css.stages} aria-label={`소리 체크 5단계 중 ${n + 1}단계, ${STAGE_NAMES[n]}`}>
              {STAGE_NAMES.map((name, i) => (
                <li key={name} data-s={i < n ? 'done' : i === n ? 'now' : 'next'} aria-current={i === n ? 'step' : undefined}>
                  <i><b style={{ ['--f' as string]: i < n ? 1 : i === n ? Math.max(0.04, progress) : 0 }} /></i>
                  <span>{name}</span>
                </li>
              ))}
            </ol>
            <Button variant="quiet" size="md" onClick={() => { finishCheck('user'); nav('/start'); }}>그만하기</Button>
          </div>
        </header>

        <div className={css.noticeBar}>
          <aside className={css.notice} aria-label="안내">
            <Info size={18} aria-hidden />
            <span><b>청력검사가 아니에요.</b> 연습 시작점을 찾는 체크예요.</span>
          </aside>
        </div>

        <main className={css.main}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={n}
              className={css.stageWrap}
              initial={reduce ? { opacity: 0 } : { opacity: 0, x: 32 }}
              animate={{ opacity: 1, x: 0, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] } }}
              exit={reduce ? { opacity: 0, transition: { duration: 0.14 } } : { opacity: 0, x: -20, transition: { duration: 0.18, ease: [0.55, 0, 1, 0.45] } }}
            >
              <Stage onDone={onDone} onProgress={onProgress} />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
