import { m as motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { Play } from '@phosphor-icons/react';
import { PHONEMES, bandOf } from '../../data/phonemes';
import type { Plan } from '../../session/plan';
import type { PhonemeMastery } from '../../state/practice';
import { labelOf, type StepStat } from '../../state/records';
import { FrequencyStrip } from '../FrequencyStrip';
import { BAND_VAR, pct } from '../charts/useWidth';
import { ButtonLink } from '../ui/Button';
import css from './ListenPath.module.css';

const EASE = [0.22, 1, 0.36, 1] as const;
const BY_ID = new Map(PHONEMES.map((p) => [p.id, p]));
const ON_MAP = new Set(PHONEMES.map((p) => p.label));
const TENSE: Record<string, string> = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' };
/** focus labels that sit on the sound map (tense consonants at their plain partner) — same rule as Home */
const mapFocus = (focus: string) => [...new Set(focus.split('·').map((l) => TENSE[l] ?? l))].filter((l) => ON_MAP.has(l));
const STATE_WORD = { familiar: '익숙해요', current: '지금 단계', skipped: '시작점보다 앞 · 건너뜀', ahead: '다음에' } as const;

type Props = {
  steps: StepStat[];
  mastery: Record<string, PhonemeMastery>;
  plan: Plan;
  /** the learner has an onboarding profile (else the start action goes to /welcome) */
  onboarded: boolean;
};

/**
 * The seven steps today's session actually plays (session/plan LADDER), as one line. The spine under each node
 * has one tick per sound the step tests: filled in its band colour once familiar, outlined while practising.
 * The app picks the step; nothing is locked — the start point skips what the sound check already showed.
 */
export function ListenPath({ steps, mastery, plan, onboarded }: Props) {
  const reduce = useCalm();
  return (
    <ol className={css.path} aria-label={`듣기 연습 길 ${steps.length}단계`}>
      {steps.map((s, i) => {
        const isCurrent = s.state === 'current';
        const step = isCurrent ? plan.step : s.step;
        const glyph = s.step.focus.replaceAll('·', '');
        return (
          <motion.li
            key={s.step.id}
            id={`step-${s.step.id}`}
            className={css.unit}
            data-state={s.state}
            data-current={isCurrent || undefined}
            data-last={i === steps.length - 1 || undefined}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 + i * 0.05, duration: 0.45, ease: EASE }}
          >
            <div className={css.rail} aria-hidden>
              <span className={`${css.node} sq`}>
                <span className={`${css.nodeCode} mono`}>{i + 1}</span>
                <b className={css.nodeGlyph} data-long={glyph.length > 3 || undefined}>{glyph}</b>
                <span className={css.nodeBands}><i style={{ flexGrow: 1, background: BAND_VAR[s.step.freq] }} /></span>
              </span>
              {i < steps.length - 1 && (
                <motion.span
                  className={css.spine}
                  initial={reduce ? false : { scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ delay: 0.15 + i * 0.07, duration: 0.5, ease: EASE }}
                >
                  {s.phonemes.map((id) => (
                    <i key={id} data-s={mastery[id]?.state ?? 'new'} style={{ ['--c' as string]: BAND_VAR[bandOf(BY_ID.get(id)!.hz)] }} />
                  ))}
                </motion.span>
              )}
            </div>

            <div className={css.body}>
              <div className={css.titleRow}>
                <h3 className={css.titleText}>
                  <span className="visually-hidden">{i + 1}단계 </span>
                  <b>{step.title}</b>
                  <small>
                    {STATE_WORD[s.state]}
                    {s.sessions > 0 && <> · 연습 <span className="mono">{s.sessions}</span>번 · 첫 시도 <span className="mono">{s.firstCorrect}/{s.items}</span></>}
                  </small>
                </h3>
                <span className={`${css.count} mono`} aria-label={`소리 ${s.phonemes.length}개 중 ${s.familiar}개 익숙해요`}>
                  {s.familiar}<i>/</i>{s.phonemes.length}
                </span>
              </div>

              <ul className={css.sets} aria-label={`${s.step.title}에서 듣는 소리`}>
                {s.phonemes.map((id) => {
                  const m = mastery[id];
                  return (
                    <li key={id} data-s={m?.state ?? 'new'} style={{ ['--c' as string]: BAND_VAR[bandOf(BY_ID.get(id)!.hz)] }}>
                      {labelOf(id)}
                      <span className="mono">{m ? `${pct(m.acc)}%` : '—'}</span>
                      <span className="visually-hidden">{m ? (m.state === 'familiar' ? ' 익숙해요' : ' 연습 중') : ' 아직'}</span>
                    </li>
                  );
                })}
              </ul>
              <p className={css.syll}><span className="visually-hidden">보기: </span>{s.step.sets.map((set) => set.join('/')).join(' · ')}</p>

              {isCurrent && (
                <section className={`${css.reco} sq`} aria-labelledby="reco-title">
                  <h4 id="reco-title" className={css.recoTitle}>{plan.first ? '첫 연습' : '오늘 연습'}은 여기서 해요</h4>
                  <p className={css.recoWhy}>{step.where} {plan.why}</p>
                  {plan.hearing && <p className={css.recoWhy}>{plan.hearing.note}</p>}
                  {mapFocus(s.step.focus).length > 0 && <FrequencyStrip focus={mapFocus(s.step.focus)} />}
                  {onboarded
                    ? <ButtonLink to="/session/today" variant="primary" icon={<Play size={20} weight="fill" aria-hidden />} viewTransition>
                        {plan.listening ? `${plan.first ? '첫 연습' : '오늘 연습'} ${plan.minutes}분 시작` : `듣기 연습 ${plan.minutes}분 해 보기`}
                      </ButtonLink>
                    : <ButtonLink to="/welcome" variant="primary">내 시작점 3분 만들기</ButtonLink>}
                </section>
              )}
            </div>
          </motion.li>
        );
      })}
    </ol>
  );
}
