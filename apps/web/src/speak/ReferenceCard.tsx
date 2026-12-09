import { AnimatePresence, m as motion } from 'motion/react';
import { ButtonLink } from '../components/ui/Button';
import { EASE_OUT, useCalm } from '../components/ui/useCalm';
import {
  ABSTAIN_COPY, ABSTAIN_HINT, BAND_COPY, BANDS, FIXED_EXPLANATION, LIMITED, NATIVE_PENDING, QUOTA, QUOTA_SUB, NOISY_NOTE, SCORE_NAME, SCORING,
  SERVICE_REASONS, SIGNED_OUT, SIGNED_OUT_SUB,
} from './copy';
import type { ScoreOutcome } from './score';
import css from './ReferenceCard.module.css';

export type CardState = { kind: 'idle' } | { kind: 'scoring' } | ScoreOutcome;

/**
 * The 참고 점수 card. Learners see three steps of "how much the app understood" and words — never a number,
 * a percentage, a per-sound mark or red. The §2 fixed explanation is always on the card.
 * 결정 0017: 옅은 면 하나(그림자·테두리 없음), 알약 꼬리표 없이 제목과 세 칸, 말, 고정 설명.
 */
export function ReferenceCard({ state, latencyMs }: { state: CardState; latencyMs?: number | null }) {
  const calm = useCalm();
  const level = state.kind === 'scored' ? BANDS.indexOf(state.band) : -1;
  const meterMode = state.kind === 'scored' ? 'scored' : state.kind === 'scoring' ? 'scoring' : state.kind === 'abstain' ? 'none' : 'idle';
  return (
    <section className={css.card} aria-labelledby="ref-h" data-state={state.kind} data-latency-ms={latencyMs ?? undefined}>
      <div className={css.head}>
        <h2 id="ref-h">{SCORE_NAME}</h2>
      </div>

      <div className={css.meter} data-mode={meterMode} aria-hidden>
        {BANDS.map((b, i) => (
          <div key={b} className={css.step} data-on={i <= level || undefined} data-now={i === level || undefined}>
            <span className={css.track}>
              {state.kind === 'scoring' && !calm ? (
                <motion.i key="pulse" className={css.pulse} animate={{ opacity: [0.15, 0.6, 0.15] }}
                  transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.22, ease: 'easeInOut' }} />
              ) : (
                // keyed apart from the pulse so a reused node can't keep the pulse's opacity
                <motion.i key="fill" className={css.fill} initial={false}
                  animate={{ scaleX: i <= level ? 1 : 0, opacity: 1 }}
                  transition={calm ? { duration: 0 } : { duration: 0.42, delay: 0.12 + i * 0.14, ease: EASE_OUT }} />
              )}
            </span>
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

      <p className={css.fixed}>{FIXED_EXPLANATION}</p>
    </section>
  );
}

function keyOf(s: CardState): string {
  if (s.kind === 'scored') return `scored-${s.band}-${s.noisy}`;
  if (s.kind === 'abstain') return `abstain-${s.reason}`;
  return s.kind;
}

function Message({ state }: { state: CardState }) {
  switch (state.kind) {
    case 'idle':
      return <p className={css.lead}>문장을 읽고 나면 앱이 얼마나 알아들었는지 세 칸으로 보여 줘요.</p>;
    case 'scoring':
      return <p className={css.lead} role="status">{SCORING}<span className={css.dots} aria-hidden>…</span></p>;
    case 'scored': {
      const c = BAND_COPY[state.band];
      return (
        <>
          <p className={css.headline}>{c.headline}</p>
          {c.sub && <p className={css.sub}>{c.sub}</p>}
          {state.noisy && <p className={css.note}>{NOISY_NOTE}</p>}
        </>
      );
    }
    case 'abstain':
      return SERVICE_REASONS.includes(state.reason) ? (
        <p className={css.headline}>{ABSTAIN_HINT[state.reason]}</p>
      ) : (
        <>
          <p className={css.headline}>{ABSTAIN_COPY}</p>
          <p className={css.sub}>{ABSTAIN_HINT[state.reason]}</p>
        </>
      );
    case 'signed-out':
      return (
        <>
          <p className={css.headline}>{SIGNED_OUT}</p>
          <p className={css.sub}>{SIGNED_OUT_SUB}</p>
          <ButtonLink to="/me/account?mode=login" variant="quiet" size="md" className={css.login}>로그인</ButtonLink>
        </>
      );
    case 'limited':
      return <p className={css.headline}>{LIMITED}</p>;
    case 'quota':
      return (
        <>
          <p className={css.headline}>{QUOTA}</p>
          <p className={css.sub}>{QUOTA_SUB}</p>
          <ButtonLink to="/me/plan" variant="quiet" size="md" className={css.login}>플랜 보기</ButtonLink>
        </>
      );
    case 'native':
      return <p className={css.headline}>{NATIVE_PENDING}</p>;
  }
}
