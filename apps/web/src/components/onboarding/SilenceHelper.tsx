import { m as motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { ArrowCounterClockwise, SlidersHorizontal } from '@phosphor-icons/react';
import { Link } from 'react-router';
import css from './SilenceHelper.module.css';

export type SilenceReason = 'context' | 'misses';

type Props = {
  reason: SilenceReason;
  onRetry: () => void;
  onDismiss: () => void;
};

/**
 * Calm "소리가 안 들리나요?" panel. Opens when the AudioContext won't run, or after three answers in a row
 * that look like silence. Those trials are put back in the queue, never counted as wrong.
 */
export function SilenceHelper({ reason, onRetry, onDismiss }: Props) {
  const reduce = useCalm();
  return (
    <motion.section
      className={`${css.panel} sq`}
      role="alertdialog"
      aria-labelledby="silence-title"
      aria-describedby="silence-body"
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8, transition: { duration: 0.17 } }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
    >
      <h2 id="silence-title">소리가 안 들리나요?</h2>
      <p id="silence-body">
        {reason === 'context'
          ? '이 기기에서 소리가 멈춰 있어요. 볼륨, 무음 모드, 블루투스 연결을 확인해 주세요.'
          : '세 번 이어서 답하기 어려웠어요. 소리가 나오지 않고 있을 수도 있어요.'}
        {' '}<b>방금 문제는 세지 않았어요.</b>
      </p>
      <ol className={css.checks}>
        <li>기기 볼륨을 절반 이상으로 올려요</li>
        <li>무음·방해 금지 모드를 꺼요</li>
        <li>블루투스로 연결했다면 연결 상태를 봐요</li>
      </ol>
      <div className={css.actions}>
        <button type="button" className={`${css.primary} sq`} onClick={onRetry} autoFocus>
          <ArrowCounterClockwise size={20} weight="bold" aria-hidden /> 소리 켜고 다시 듣기
        </button>
        <Link to="/check/0" className={`${css.secondary} sq`}>
          <SlidersHorizontal size={20} aria-hidden /> 크기·연결 다시 맞추기
        </Link>
        <button type="button" className={css.quiet} onClick={onDismiss}>잘 들려요, 이어서 할게요</button>
      </div>
    </motion.section>
  );
}
