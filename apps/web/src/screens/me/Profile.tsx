import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { m as motion } from 'motion/react';
import { Check, Lock } from '@phosphor-icons/react';
import { BandLadder } from '../../components/me/BandLadder';
import { MiniAudiogram, audiogramSentence } from '../../components/me/MiniAudiogram';
import { PickRows, PickTiles } from '../../components/me/Pick';
import { PageHead } from '../../components/ui/PageHead';
import { enter, useCalm } from '../../components/ui/useCalm';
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

/**
 * /me/profile(결정 0020) — 바꾸면 바로 저장되고, 위의 알약이 무엇을 저장했는지 말한다.
 * PC 두 칸: 왼쪽 = 연습 시작점(보라 회색 면: 큰 이름, 눈금자, 오늘 연습 한 줄) + 내 청력도(하늘 면) + 부르는 말,
 * 오른쪽 = 하루 연습 시간(큰 숫자 세 칸) + 의사소통 + 쓰는 기기 + 연습 목표. 고르는 것은 모두 17px 한 줄(설명 줄 없음).
 */
export function Profile() {
  const calm = useCalm();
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
      <div className={m.page}>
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
      <PageHead back={{ to: '/me', label: '나' }} title="듣기 프로필" />
      {/* 늘 보이는 알약: 평소엔 '바로 저장돼요', 바꾸면 무엇을 저장했는지 */}
      <p className={css.saved} data-on={saved ? true : undefined} aria-live="polite">
        {saved ? <><Check size={18} weight="bold" aria-hidden />{saved}</> : '바꾸면 바로 저장되고 오늘 연습에 반영돼요'}
      </p>

      <div className={m.grid}>
        <div className={m.col}>
          <motion.section className={`${m.tile} ${css.band}`} data-tone="lilac" aria-labelledby="band-title" {...enter(0, calm)}>
            <h2 id="band-title" className={m.tileName}>연습 시작점</h2>
            <p className={m.big}>{BAND_NAME[band]}</p>
            <BandLadder band={band} />
            <p className={css.effect}>{effect.today}</p>
            <div className={m.actions}>
              <button type="button" className={m.btn} onClick={() => moveBand(-1)} disabled={band === 0}>한 칸 쉽게</button>
              <button type="button" className={m.btn} onClick={() => moveBand(1)} disabled={band === 4}>한 칸 어렵게</button>
            </div>
          </motion.section>

          <motion.section className={`${m.tile} ${m.grow} ${css.ag}`} data-tone="sky" aria-labelledby="ag-title" {...enter(1, calm)}>
            <h2 id="ag-title" className={m.tileName}>내 청력도</h2>
            {line ? (
              <>
                <p className={m.line}>{audiogramSentence(line)}</p>
                <div className={css.chart}>
                  <MiniAudiogram line={line} label={`내 청력도, 두 귀 중 더 잘 들리는 쪽. ${audiogramSentence(line)}`} />
                </div>
                <p className={m.note}>두 귀 중 더 잘 들리는 쪽으로 그렸어요. 빗금은 들리기 어려울 수 있는 곳이에요.{effect.ear ? ` ${effect.ear}` : ''}</p>
                <div className={m.actions}><Link to="/me/audiogram" className={m.btn}>고치기</Link></div>
              </>
            ) : (
              <>
                <p className={m.line}>{p.healthConsent ? '아직 넣지 않았어요' : '동의한 뒤에 넣어요'}</p>
                <p className={m.note}>
                  {p.healthConsent
                    ? '청력검사 결과지가 있으면 넣어요. 소리 지도에 들리기 어려울 수 있는 곳이 그려지고, 연습 순서에도 써요.'
                    : '청력검사 결과는 건강정보라서 동의한 뒤에 넣어요. 넣으면 소리 지도와 연습 순서에 써요.'}
                </p>
                <div className={m.actions}><Link to="/me/audiogram" className={m.btn}>{p.healthConsent ? '청력도 넣기' : '동의하고 넣기'}</Link></div>
              </>
            )}
          </motion.section>

          <section className={m.section} aria-labelledby="label-title">
            <h2 id="label-title" className={m.h2}>부르는 말</h2>
            <PickRows<string>
              name="label"
              legend="부르는 말"
              columns={2}
              value={p.label ?? 'none'}
              onChange={(v) => save({ label: v === 'none' ? null : v }, '부르는 말')}
              options={[...LABELS.map((l) => ({ value: l, label: l })), { value: 'none', label: '말하지 않을래요', meta: '호칭 없이' }]}
            />
          </section>
        </div>

        <div className={m.col}>
          <section className={m.section} aria-labelledby="min-title">
            <h2 id="min-title" className={m.h2}>하루 연습 시간</h2>
            <PickTiles<'5' | '10' | '15'>
              name="minutes"
              legend="하루 연습 시간"
              value={String(p.minutes) as '5' | '10' | '15'}
              onChange={(v) => save({ minutes: Number(v) as 5 | 10 | 15 }, '하루 연습 시간')}
              options={[
                { value: '5', big: <>5<small>분</small></>, label: '가볍게, 매일', aria: '5분, 가볍게, 매일' },
                { value: '10', big: <>10<small>분</small></>, label: '권하는 양', aria: '10분, 권하는 양' },
                { value: '15', big: <>15<small>분</small></>, label: '여유 있는 날', aria: '15분, 여유 있는 날' },
              ]}
            />
          </section>

          <section className={m.section} aria-labelledby="comm-title">
            <h2 id="comm-title" className={m.h2}>주로 쓰는 의사소통</h2>
            <PickRows<Comm>
              name="comm"
              legend="주로 쓰는 의사소통"
              columns={2}
              value={p.comm}
              onChange={(v) => save({ comm: v }, '의사소통')}
              options={(Object.keys(COMM_WORDS) as Comm[]).map((k) => ({ value: k, label: COMM_WORDS[k] }))}
            />
          </section>

          <section className={m.section} aria-labelledby="device-title">
            <h2 id="device-title" className={m.h2}>쓰는 기기</h2>
            {p.healthConsent ? (
              <PickRows<Device>
                name="device"
                legend="쓰는 기기"
                value={p.device}
                onChange={(v) => save({ device: v }, '기기')}
                options={(Object.keys(DEVICE_WORDS) as Device[]).map((k) => ({ value: k, label: DEVICE_WORDS[k] }))}
              />
            ) : (
              <div className={`${m.tile} ${css.locked}`}>
                <Lock size={24} aria-hidden />
                <p className={m.para}>기기는 <b>건강정보 동의</b> 뒤에만 받아요. <Link to="/me/privacy" className={css.inlineLink}>동의 살펴보기</Link></p>
              </div>
            )}
          </section>

          <section className={m.section} aria-labelledby="goal-title">
            <div className={m.head}><h2 id="goal-title" className={m.h2}>연습 목표</h2><span className={m.headVal}>여러 개 골라도 돼요</span></div>
            <PickRows<Goal>
              name="goals"
              legend="연습 목표"
              multiple
              columns={2}
              value={p.goals}
              onChange={(g) => save({ goals: p.goals.includes(g) ? p.goals.filter((x) => x !== g) : [...p.goals, g] }, '목표')}
              options={(Object.keys(GOAL_WORDS) as Goal[]).map((k) => ({ value: k, label: GOAL_WORDS[k] }))}
            />
          </section>
        </div>
      </div>
    </div>
  );
}
