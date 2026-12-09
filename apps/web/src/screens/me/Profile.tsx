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
import { LISTEN_LEVELS, listenAt } from '../../learn/core';
import { isCI } from '../../components/onboarding/labels';
import { todayPlan } from '../../session/plan';
import { usePractice } from '../../state/practice';
import { BAND_NAME, estimateBand, hearingLine, profileStore, useProfile, type Band, type Comm, type Device, type Goal, type Profile as P } from '../../state/profile';
import { COMM_WORDS, DEVICE_WORDS, GOAL_WORDS } from './data';
import { NoProfile } from './NoProfile';
import m from './me.module.css';
import css from './Profile.module.css';

const LABELS = ['청각장애인', '농인', '난청인', '인공와우 사용자'];
const josa = (w: string) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 ? '을' : '를'; };
/** 시작점마다 학습 탭에서 그 수준이 시작하는 듣기 단계(0부터): 알아차리기 → 1단계, 소리 구별 → 2단계 모음, 낱말·문장 → 4단계, 실생활 → 6단계 */
const BAND_LEVEL: Record<Exclude<Band, 0>, number> = { 1: 0, 2: 1, 3: 3, 4: 5 };

/**
 * 이 프로필이 연습에서 바꾸는 것, 한 줄씩. 연습 화면과 같은 계획에서 읽는다: 오늘 단계와 양, (쓸 수 있는 청력도가 있으면)
 * 더 자주 넣는 소리. 단계 이름은 학습 탭의 것('3단계 자음'의 '첫소리 구별')만 쓴다(전문가 채점 2026-12-09: 단계 이름이
 * 화면마다 셋이었고, "'낱말·문장'에서 시작해서 오늘은 '첫소리 구별'"은 앞뒤가 안 맞게 읽혔다).
 */
function useEffectLines(p: P, band: Band) {
  const sessions = usePractice((s) => s.sessions);
  return useMemo(() => {
    const plan = todayPlan({ band, minutes: p.minutes, audiogram: p.audiogram, device: p.device }, sessions);
    const lv = listenAt(plan);
    const where = `‘${lv + 1}단계 ${LISTEN_LEVELS[lv]!.title}’의 ‘${plan.step.title}’`;
    const amount = `하루 ${plan.minutes}분, ${plan.items}문제예요.`;
    const today = band === 0
      ? '‘눈으로 먼저’라서 입모양과 글로 먼저 연습해요.'
      : lv < BAND_LEVEL[band]
        ? `그 전에 ${where}${josa(plan.step.title)} 먼저 해요. ${amount}`
        : `오늘은 ${where}${josa(plan.step.title)} 들어요. ${amount}`;
    const model = soundDifficulty(p);
    let ear: string | null = null;
    if (model) {
      const keys = standOut(model).slice(0, 3);
      if (keys.length) {
        const labels = [...new Set(keys.map((k) => k.slice(2)))].join(', ');
        ear = plan.hearing
          ? `청력도를 보고 ${labels} 짝을 더 자주 넣었어요. 앱의 예상이에요.`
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
  // 인공와우는 청력도(소리 크기 검사)로 듣기를 예상하지 않는다(hearing/audibility). 소리 체크 결과로 맞춘다
  const ci = p.healthConsent && isCI(p.device);
  const ck = p.check;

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
        {saved ? <><Check size={18} weight="bold" aria-hidden />{saved}</> : '바꾸면 바로 저장되고 오늘 연습도 바로 바뀌어요'}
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
            <h2 id="ag-title" className={m.tileName}>{ci ? '소리 체크' : '내 청력도'}</h2>
            {ci ? (
              <>
                {/* 인공와우 사용자 채점 2026-12-09: 청력도 판이 보청기 사용자 글이었다 */}
                <p className={m.line}>인공와우는 청력도로 예상하지 않아요. 소리 체크 결과로 맞춰요.</p>
                {ck.doneAt ? (
                  // 결과 셋을 한 줄씩: 이름 · 큰 숫자 · 얼마나 찼는지 막대(빈 판이 남지 않게, 결정 0020 '꽉 참')
                  <dl className={css.checks}>
                    {([
                      ['소리 알아차리기', ck.detected ?? 0, 6, '/6'],
                      ...(ck.discrimination !== null ? [['소리 구별', Math.round(ck.discrimination * 100), 100, '%']] : []),
                      ...(ck.words !== null ? [['낱말 듣기', Math.round(ck.words * 100), 100, '%']] : []),
                    ] as [string, number, number, string][]).map(([name, v, max, unit]) => (
                      <div key={name}>
                        <dt>{name}</dt>
                        <dd className="num">{v}<small>{unit}</small></dd>
                        <span className={css.meter} aria-hidden><i style={{ width: `${Math.min(100, (v / max) * 100)}%` }} /></span>
                      </div>
                    ))}
                  </dl>
                ) : <p className={css.effect}>아직 소리 체크를 하지 않았어요.</p>}
                {/* 맵핑이 바뀌면 들리는 것도 바뀐다: 언제 다시 하면 좋은지 한 줄 */}
                {ck.doneAt && (
                  <p className={css.effect}>
                    {new Date(ck.doneAt).getMonth() + 1}월 {new Date(ck.doneAt).getDate()}일에 했어요. 맵핑을 받은 뒤에는 다시 해 보세요.
                  </p>
                )}
                <div className={m.actions}><Link to="/check" className={m.btn}>{ck.doneAt ? '소리 체크 다시 하기' : '소리 체크 하기'}</Link></div>
              </>
            ) : line ? (
              <>
                <p className={m.line}>{audiogramSentence(line)}</p>
                <div className={css.chart}>
                  <MiniAudiogram line={line} label={`내 청력도, 두 귀 중 더 잘 들리는 쪽. ${audiogramSentence(line)}`} />
                </div>
                {/* 설명 문단 대신 범례 한 줄과 판단 한 줄(결정 0020) */}
                <p className={css.legend}><i aria-hidden />빗금은 들리기 어려울 수 있는 곳</p>
                {effect.ear && <p className={css.effect}>{effect.ear}</p>}
                <div className={m.actions}><Link to="/me/audiogram" className={m.btn}>고치기</Link></div>
              </>
            ) : (
              <>
                <p className={m.line}>{p.healthConsent ? '아직 넣지 않았어요' : '동의한 뒤에 넣어요'}</p>
                <p className={css.effect}>
                  {p.healthConsent ? '결과지가 있으면 넣어요. 연습 순서에 써요.' : '청력검사 결과는 건강정보라 동의가 먼저예요.'}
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
