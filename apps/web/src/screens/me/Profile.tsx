import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Check, Lock } from '@phosphor-icons/react';
import { BandLadder } from '../../components/me/BandLadder';
import { MiniAudiogram, audiogramSentence } from '../../components/me/MiniAudiogram';
import { Button, ButtonLink } from '../../components/ui/Button';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { PageHead } from '../../components/ui/PageHead';
import { soundDifficulty, standOut } from '../../hearing/audibility';
import { todayPlan } from '../../session/plan';
import { usePractice } from '../../state/practice';
import { BAND_NAME, estimateBand, hearingLine, profileStore, useProfile, type Band, type Comm, type Device, type Goal, type Profile as P } from '../../state/profile';
import { COMM_WORDS, DEVICE_WORDS, GOAL_WORDS } from './data';
import { NoProfile } from './NoProfile';
import m from './me.module.css';
import css from './Profile.module.css';

const LABELS = ['청각장애인', '농인', '난청인', '인공와우 사용자'];
const josa = (w: string) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 ? '을' : '를'; };

/**
 * What this profile changes in practice, in one line each, from the same plan the practice screen builds: today's step
 * and amount, and (with a usable audiogram) the sounds it leans on. The audiogram line is the app's guess, said so.
 */
function useEffectLines(p: P, band: Band) {
  const sessions = usePractice((s) => s.sessions);
  return useMemo(() => {
    const plan = todayPlan({ band, minutes: p.minutes, audiogram: p.audiogram, device: p.device }, sessions);
    const today = band === 0
      ? '‘눈으로 먼저’라서 입모양과 글로 먼저 연습해요.'
      : `‘${BAND_NAME[band]}’에서 시작해서 오늘은 ‘${plan.step.title}’${josa(plan.step.title)} ${plan.minutes}분 동안 ${plan.items}문항 들어요.`;
    const model = soundDifficulty(p);
    let ear: string | null = null;
    if (model) {
      const keys = standOut(model).slice(0, 3);
      if (keys.length) {
        const labels = [...new Set(keys.map((k) => k.slice(2)))].join(', ');
        ear = plan.hearing
          ? `청력도를 보고 ${labels} 짝을 조금 더 자주 넣었어요. 앱의 예상이에요.`
          : `청력도를 보고 ${labels}가 든 단계를 더 자주 넣어요. 앱의 예상이에요.`;
      }
    }
    return { today, ear };
  }, [band, p, sessions]);
}

/** /me/profile — change answers any time; every change saves at once and says so. */
export function Profile() {
  const p = useProfile((s) => s);
  const [saved, setSaved] = useState('');
  const t = useRef(0);
  const nav = useNavigate();
  const where = useLocation();
  const flash = (msg: string) => {
    setSaved(msg);
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => setSaved(''), 2400);
  };
  useEffect(() => () => window.clearTimeout(t.current), []);
  // back from 내 청력도 with a save: say so once, then drop the note from history so a reload does not repeat it
  useEffect(() => {
    const what = (where.state as { saved?: string } | null)?.saved;
    if (what) { flash(`${what} 저장했어요`); nav('.', { replace: true, state: null }); }
  }, [where.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (patch: Partial<P>, what: string) => {
    profileStore.set(patch);
    flash(`${what} 저장했어요`);
  };
  const band = p.band ?? estimateBand(p);
  const effect = useEffectLines(p, band);
  const line = p.healthConsent ? hearingLine(p.audiogram) : undefined;

  if (!p.onboarded) {
    return (
      <div className={`${m.page} ${m.narrow}`}>
        <PageHead back={{ to: '/me', label: '나' }} title="듣기 프로필" />
        <NoProfile headingId="no-profile-h" />
      </div>
    );
  }

  const moveBand = (d: -1 | 1) => {
    const next = Math.min(4, Math.max(0, band + d)) as Band;
    save({ band: next }, `시작점을 ‘${BAND_NAME[next]}’(으)로`);
  };

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="듣기 프로필" lead="바꾸면 바로 저장되고 오늘 연습에 반영돼요." />
      <p className={css.saved} aria-live="polite">{saved && <><Check size={16} weight="bold" aria-hidden />{saved}</>}</p>

      <div className={m.cols}>
      <div className={m.stack}>
        <section className={m.section} aria-labelledby="band-title">
          <div className={m.sectionHead}><h2 id="band-title">연습 시작점</h2></div>
          <div className={`${m.panel} ${m.panelPad}`}>
            <BandLadder band={band} />
            <p className={css.effect}>{effect.today}</p>
            <div className={css.bandBtns}>
              <Button variant="secondary" size="md" onClick={() => moveBand(-1)} disabled={band === 0}>한 칸 쉽게</Button>
              <Button variant="secondary" size="md" onClick={() => moveBand(1)} disabled={band === 4}>한 칸 어렵게</Button>
            </div>
          </div>
        </section>

        <section className={m.section} aria-labelledby="label-title">
          <div className={m.sectionHead}><h2 id="label-title">부르는 말</h2></div>
          <ChoiceList<string>
            name="label"
            legend="부르는 말"
            columns={2}
            look="lines"
            value={p.label ?? 'none'}
            onChange={(v) => save({ label: v === 'none' ? null : v }, '부르는 말')}
            choices={[...LABELS.map((l) => ({ value: l, label: l })), { value: 'none', label: '말하지 않을래요', hint: '호칭 없이 써요' }]}
          />
        </section>

        <section className={m.section} aria-labelledby="comm-title">
          <div className={m.sectionHead}><h2 id="comm-title">주로 쓰는 의사소통</h2></div>
          <ChoiceList<Comm>
            name="comm"
            legend="주로 쓰는 의사소통"
            columns={2}
            look="lines"
            value={p.comm}
            onChange={(v) => save({ comm: v }, '의사소통')}
            choices={(Object.keys(COMM_WORDS) as Comm[]).map((k) => ({ value: k, label: { speech: '말', sign: '수어', both: '말과 수어', text: '글' }[k], hint: COMM_WORDS[k] }))}
          />
        </section>

      </div>

      <div className={m.stack}>
        <section className={m.section} aria-labelledby="ag-title">
          <div className={m.sectionHead}><h2 id="ag-title">내 청력도</h2></div>
          {line ? (
            <div className={`${m.panel} ${m.panelPad} ${css.ag}`}>
              <p className={css.effect}>{audiogramSentence(line)}</p>
              <MiniAudiogram line={line} label={`내 청력도, 두 귀 중 더 잘 들리는 쪽. ${audiogramSentence(line)}`} />
              <p className={m.note}>두 귀 중 더 잘 들리는 쪽으로 그렸어요. 빗금은 들리기 어려울 수 있는 곳이에요.{effect.ear ? ` ${effect.ear}` : ''}</p>
              <ButtonLink to="/me/audiogram" variant="secondary" size="md">고치기</ButtonLink>
            </div>
          ) : (
            <div className={`${m.panel} ${m.panelPad} ${css.ag}`}>
              <p className={m.note}>
                {p.healthConsent
                  ? '청력검사 결과지가 있으면 넣어요. 소리 지도에 들리기 어려울 수 있는 곳이 그려지고, 연습 순서에도 써요.'
                  : '청력검사 결과는 건강정보라서 동의한 뒤에 넣어요. 넣으면 소리 지도와 연습 순서에 써요.'}
              </p>
              <ButtonLink to="/me/audiogram" variant="secondary" size="md">{p.healthConsent ? '청력도 넣기' : '동의하고 넣기'}</ButtonLink>
            </div>
          )}
        </section>

        <section className={m.section} aria-labelledby="device-title">
          <div className={m.sectionHead}><h2 id="device-title">쓰는 기기</h2></div>
          {p.healthConsent ? (
            <ChoiceList<Device>
              name="device"
              legend="쓰는 기기"
              look="lines"
              value={p.device}
              onChange={(v) => save({ device: v }, '기기')}
              choices={(Object.keys(DEVICE_WORDS) as Device[]).map((k) => ({ value: k, label: DEVICE_WORDS[k] }))}
            />
          ) : (
            <div className={`${m.panel} ${m.panelPad} ${css.locked}`}>
              <Lock size={22} aria-hidden />
              <p>기기는 <b>건강정보 동의</b> 뒤에만 받아요. <Link to="/me/privacy">동의 살펴보기</Link></p>
            </div>
          )}
        </section>

        <section className={m.section} aria-labelledby="goal-title">
          <div className={m.sectionHead}><h2 id="goal-title">연습 목표</h2><span className={m.meta}>여러 개 골라도 돼요</span></div>
          <ChoiceList<Goal>
            name="goals"
            legend="연습 목표"
            multiple
            columns={2}
            look="lines"
            value={p.goals}
            onChange={(g) => save({ goals: p.goals.includes(g) ? p.goals.filter((x) => x !== g) : [...p.goals, g] }, '목표')}
            choices={(Object.keys(GOAL_WORDS) as Goal[]).map((k) => ({ value: k, label: GOAL_WORDS[k] }))}
          />
        </section>

        <section className={m.section} aria-labelledby="min-title">
          <div className={m.sectionHead}><h2 id="min-title">하루 연습 시간</h2></div>
          <ChoiceList<'5' | '10' | '15'>
            name="minutes"
            legend="하루 연습 시간"
            columns={2}
            look="lines"
            value={String(p.minutes) as '5' | '10' | '15'}
            onChange={(v) => save({ minutes: Number(v) as 5 | 10 | 15 }, '하루 연습 시간')}
            choices={[{ value: '5', label: '5분', hint: '가볍게, 매일' }, { value: '10', label: '10분', hint: '권하는 양' }, { value: '15', label: '15분', hint: '여유 있는 날' }]}
          />
        </section>
      </div>
      </div>
    </div>
  );
}
