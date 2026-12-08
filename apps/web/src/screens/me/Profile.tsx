import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Lock } from '@phosphor-icons/react';
import { BandLadder } from '../../components/me/BandLadder';
import { Doka } from '../../components/Doka';
import { Button, ButtonLink } from '../../components/ui/Button';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { PageHead } from '../../components/ui/PageHead';
import { BAND_NAME, estimateBand, profileStore, useProfile, type Band, type Comm, type Device, type Goal, type Profile as P } from '../../state/profile';
import { COMM_WORDS, DEVICE_WORDS, GOAL_WORDS } from './data';
import m from './me.module.css';
import css from './Profile.module.css';

const LABELS = ['청각장애인', '농인', '난청인', '인공와우 사용자'];

/** /me/profile — change answers any time; every change saves at once and says so. */
export function Profile() {
  const p = useProfile((s) => s);
  const [saved, setSaved] = useState('');
  const t = useRef(0);
  useEffect(() => () => window.clearTimeout(t.current), []);
  const save = (patch: Partial<P>, what: string) => {
    profileStore.set(patch);
    setSaved(`${what} 저장했어요`);
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => setSaved(''), 2400);
  };

  if (!p.onboarded) {
    return (
      <div className={`${m.page} ${m.narrow}`}>
        <PageHead back={{ to: '/me', label: '나' }} title="듣기 프로필" />
        <div className={`${m.panel} ${m.panelPad} ${css.empty}`}>
          <Doka state="watching" size={72} />
          <p><b>아직 프로필이 없어요.</b> 평소 어떻게 듣는지 알려 주면 연습 시작점과 함께 카드를 맞춰 드려요.</p>
          <ButtonLink to="/welcome">내 프로필 3분 만들기</ButtonLink>
        </div>
      </div>
    );
  }

  const band = p.band ?? estimateBand(p);
  const moveBand = (d: -1 | 1) => {
    const next = Math.min(4, Math.max(0, band + d)) as Band;
    save({ band: next }, `시작점을 ‘${BAND_NAME[next]}’(으)로`);
  };

  return (
    <div className={`${m.page} ${m.narrow}`}>
      <PageHead back={{ to: '/me', label: '나' }} title="듣기 프로필" lead="언제든 바꿀 수 있어요. 바꾸면 바로 저장되고, 오늘의 연습과 함께 카드가 맞춰져요." />
      <p className={css.saved} aria-live="polite">{saved}</p>

      <div className={m.stack}>
        <section className={m.section} aria-labelledby="band-title">
          <div className={m.sectionHead}><h2 id="band-title">연습 시작점</h2><span className={m.meta}>소리 체크 결과와 내 선택으로 정해요</span></div>
          <div className={`${m.panel} ${m.panelPad}`}>
            <BandLadder band={band} />
            <div className={css.bandBtns}>
              <Button variant="secondary" size="md" onClick={() => moveBand(-1)} disabled={band === 0}>한 칸 쉽게</Button>
              <Button variant="secondary" size="md" onClick={() => moveBand(1)} disabled={band === 4}>한 칸 어렵게</Button>
            </div>
            <p className={m.note}>연습이 버겁거나 너무 쉬우면 옮겨 보세요. 앱도 기록을 보고 천천히 맞춰 가요.</p>
          </div>
        </section>

        <section className={m.section} aria-labelledby="label-title">
          <div className={m.sectionHead}><h2 id="label-title">부르는 말</h2><span className={m.meta}>앱 안의 모든 문장에 써요</span></div>
          <ChoiceList<string>
            name="label"
            legend="부르는 말"
            columns={2}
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
            value={p.comm}
            onChange={(v) => save({ comm: v }, '의사소통')}
            choices={(Object.keys(COMM_WORDS) as Comm[]).map((k) => ({ value: k, label: { speech: '말', sign: '수어', both: '말과 수어', text: '글' }[k], hint: COMM_WORDS[k] }))}
          />
        </section>

        <section className={m.section} aria-labelledby="device-title">
          <div className={m.sectionHead}><h2 id="device-title">쓰는 기기</h2><span className={m.meta}>건강정보예요</span></div>
          {p.healthConsent ? (
            <ChoiceList<Device>
              name="device"
              legend="쓰는 기기"
              value={p.device}
              onChange={(v) => save({ device: v }, '기기')}
              choices={(Object.keys(DEVICE_WORDS) as Device[]).map((k) => ({ value: k, label: DEVICE_WORDS[k] }))}
            />
          ) : (
            <div className={`${m.panel} ${m.panelPad} ${css.locked}`}>
              <Lock size={22} aria-hidden />
              <p>기기와 청력검사 결과는 <b>건강정보 동의</b>를 한 뒤에만 받아요. 동의하지 않아도 앱은 그대로 쓸 수 있어요. <Link to="/me/privacy">동의 살펴보기</Link></p>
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
            value={String(p.minutes) as '5' | '10' | '15'}
            onChange={(v) => save({ minutes: Number(v) as 5 | 10 | 15 }, '하루 연습 시간')}
            choices={[{ value: '5', label: '5분', hint: '가볍게, 매일' }, { value: '10', label: '10분', hint: '권하는 양' }, { value: '15', label: '15분', hint: '여유 있는 날' }]}
          />
        </section>
      </div>
    </div>
  );
}
