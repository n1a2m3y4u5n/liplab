import { useId, useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { CaretDown } from '@phosphor-icons/react';
import { ButtonLink } from '../components/ui/Button';
import { EASE_OUT, useCalm } from '../components/ui/useCalm';
import {
  ABSTAIN_COPY, ABSTAIN_HINT, BAND_COPY, BANDS, FIXED_EXPLANATION, LIMITED, NATIVE_PENDING, QUOTA, QUOTA_SUB, NOISY_NOTE, SCORE_NAME, SCORING,
  SERVICE_REASONS, SIGNED_OUT, SIGNED_OUT_SUB, WAITING, WAITING_SUB,
} from './copy';
import type { ScoreOutcome } from './score';
import css from './ReferenceCard.module.css';

export type CardState = { kind: 'idle' } | { kind: 'scoring'; waitS?: number } | ScoreOutcome;

/**
 * 참고 점수 판 (결정 0020): 이름 한 줄, 세 칸 띠, 결과 한 줄. 학습자에게는 '앱이 얼마나 알아들었는지' 세 칸과 말만
 * 보인다(숫자, 백분율, 소리별 표시, 빨강 없음). 판정이 아니라는 고지는 판 바로 아래 고지 한 줄(parts.tsx Foot)이
 * 늘 말하고(디자이너 3차 채점: 고지가 판 안과 맨 아래 두 층이었다), §2 고정 설명 전문은 '자세히'를 눌러 펼친다.
 */
export function ReferenceCard({ state, latencyMs }: { state: CardState; latencyMs?: number | null }) {
  const calm = useCalm();
  const [open, setOpen] = useState(false);
  const moreId = useId();
  const level = state.kind === 'scored' ? BANDS.indexOf(state.band) : -1;
  const meterMode = state.kind === 'scored' ? 'scored' : state.kind === 'scoring' ? 'scoring' : state.kind === 'abstain' ? 'none' : 'idle';
  return (
    <section className={css.card} aria-labelledby="ref-h" data-state={state.kind} data-latency-ms={latencyMs ?? undefined}>
      <h2 id="ref-h" className={css.title}>{SCORE_NAME}</h2>
      <button type="button" className={css.more} aria-expanded={open} aria-controls={moreId} onClick={() => setOpen((o) => !o)}>
        자세히<CaretDown size={16} weight="bold" aria-hidden />
      </button>

      <div className={css.meter} data-mode={meterMode} aria-hidden>
        {BANDS.map((b, i) => (
          <div key={b} className={css.step} data-on={i <= level || undefined} data-now={i === level || undefined}>
            {state.kind === 'scoring' && !calm ? (
              <motion.i key="pulse" className={css.pulse} animate={{ opacity: [0.1, 0.45, 0.1] }}
                transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.22, ease: 'easeInOut' }} />
            ) : (
              // keyed apart from the pulse so a reused node can't keep the pulse's opacity
              <motion.i key="fill" className={css.fill} initial={false}
                animate={{ scaleX: i <= level ? 1 : 0, opacity: 1 }}
                transition={calm ? { duration: 0 } : { duration: 0.42, delay: 0.12 + i * 0.14, ease: EASE_OUT }} />
            )}
            <span className={css.stepLabel}>{BAND_COPY[b].step}</span>
          </div>
        ))}
      </div>

      <div className={css.body} aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={keyOf(state)} className={css.message}
            initial={calm ? { opacity: 0 } : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: calm ? 0.15 : 0.3, ease: EASE_OUT }}>
            <Message state={state} />
          </motion.div>
        </AnimatePresence>
      </div>

      <p id={moreId} className={css.fixed} hidden={!open}>{FIXED_EXPLANATION}</p>
    </section>
  );
}

function keyOf(s: CardState): string {
  if (s.kind === 'scored') return `scored-${s.band}-${s.noisy}`;
  if (s.kind === 'abstain') return `abstain-${s.reason}`;
  if (s.kind === 'scoring' && s.waitS) return 'scoring-wait';
  return s.kind;
}

/** 결과 한 줄(굵은 머리 + 이어지는 할 일). 드문 상태만 둘째 줄이나 단추가 붙는다 */
function Message({ state }: { state: CardState }) {
  switch (state.kind) {
    case 'idle':
      return <p className={css.line} data-quiet>문장을 읽으면 앱이 알아들은 만큼 칸이 차요.</p>;
    case 'scoring':
      return state.waitS ? (
        <p className={css.line} role="status"><b>{WAITING.replace('{s}', String(state.waitS))}</b><span>{WAITING_SUB}</span></p>
      ) : (
        <p className={css.line} role="status">{SCORING}<span className={css.dots} aria-hidden>…</span></p>
      );
    case 'scored': {
      const c = BAND_COPY[state.band];
      return (
        <>
          <p className={css.line}><b>{c.headline}</b>{c.sub && <span>{c.sub}</span>}</p>
          {state.noisy && <p className={css.note}>{NOISY_NOTE}</p>}
        </>
      );
    }
    case 'abstain':
      return SERVICE_REASONS.includes(state.reason) ? (
        <p className={css.line}><b>{ABSTAIN_HINT[state.reason]}</b></p>
      ) : (
        <p className={css.line}><b>{ABSTAIN_COPY}</b><span>{ABSTAIN_HINT[state.reason]}</span></p>
      );
    case 'signed-out':
      return (
        <div className={css.withBtn}>
          <p className={css.line}><b>{SIGNED_OUT}</b><span>{SIGNED_OUT_SUB}</span></p>
          <ButtonLink to="/me/account?mode=login" variant="quiet" size="md">로그인</ButtonLink>
        </div>
      );
    case 'limited':
      return <p className={css.line}><b>{LIMITED}</b></p>;
    case 'quota':
      return (
        <div className={css.withBtn}>
          <p className={css.line}><b>{QUOTA}</b><span>{QUOTA_SUB}</span></p>
          <ButtonLink to="/me/plan" variant="quiet" size="md">요금 보기</ButtonLink>
        </div>
      );
    case 'native':
      return <p className={css.line}><b>{NATIVE_PENDING}</b></p>;
  }
}
