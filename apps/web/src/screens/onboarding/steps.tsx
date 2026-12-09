import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, Lock } from '@phosphor-icons/react';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { SoundMap } from '../../components/SoundMap';
import { AudiogramEditor, betterEar } from '../../components/onboarding/AudiogramEditor';
import { HearingPictogram } from '../../components/onboarding/Pictograms';
import { COMM, DEVICE, GOAL, HEARING, LABELS, MEMORY, ONSET, READING, ciMonths, isCI } from '../../components/onboarding/labels';
import { profileStore, useProfile, type Comm, type Device, type Goal, type Memory, type Onset, type Profile, type Reading } from '../../state/profile';
import { onbStore, useOnb, type StepId } from './flow';
import { useMedia } from '../../components/onboarding/useMedia';
import css from './Onboarding.module.css';

const set = profileStore.set;

export type StepDef = {
  title: (p: Profile) => string;
  why: (p: Profile) => string;
  /** may the "다음" button be pressed (skip is always available) */
  ready?: (p: Profile) => boolean;
  /** step has its own actions in the body (no footer) */
  ownActions?: boolean;
  Body: (props: { go: () => void }) => ReactNode;
};

// ── individual bodies ──────────────────────────────────────────────────────────────────────

function NameBody() {
  const label = useProfile((p) => p.label);
  const choices = [...LABELS.map((l) => ({ value: l as string, label: l })), { value: '', label: '말하지 않을래요', hint: '호칭 없이 말해요' }];
  return (
    <ChoiceList name="label" legend="부르는 말" look="lines" choices={choices} value={label} onChange={(v) => set({ label: v })} />
  );
}

function CommBody() {
  const comm = useProfile((p) => p.comm);
  const hints: Record<Comm, string> = {
    speech: '말로 대화하고, 필요하면 입모양을 봐요',
    sign: '한국수어가 첫 언어예요',
    both: '상대에 따라 말과 수어를 오가요',
    text: '필담이나 문자, 자막으로 대화해요',
  };
  return (
    <ChoiceList<Comm>
      name="comm" legend="주로 쓰는 의사소통" look="lines"
      choices={(Object.keys(COMM) as Comm[]).map((k) => ({ value: k, label: COMM[k], hint: hints[k] }))}
      value={comm} onChange={(v) => set({ comm: v })}
    />
  );
}

function SignFirstBody({ go }: { go: () => void }) {
  const comm = useProfile((p) => p.comm);
  const tools = [
    { t: '요청 카드', d: '상대에게 바로 보여 주는 큰 글자 카드' },
    { t: '나와 대화하는 법', d: '가족과 동료에게 부탁을 링크로 보내는 카드' },
    { t: '가기 전에 준비', d: '병원, 은행, 관공서에서 할 일과 보여 줄 말' },
  ];
  return (
    <div className={css.signFirst}>
      <p className={css.lead}>{comm === 'sign' ? '수어' : '글'}로 대화한다면 소리 체크 대신 대화를 돕는 도구부터 보여 드릴게요.</p>
      {/* the first tool as it really looks: the big-text card you hold up to the other person */}
      <figure className={`${css.cardPreview} sq`}>
        <p>천천히<br />말해 주세요</p>
        <figcaption>요청 카드를 열면 이렇게 크게 보여요</figcaption>
      </figure>
      <ul className={css.tools}>
        {tools.map((x) => (
          <li key={x.t}>
            <span><b>{x.t}</b><small>{x.d}</small></span>
          </li>
        ))}
      </ul>
      <p className={css.note}>듣기 연습이 궁금해지면 ‘나’ 탭에서 언제든 켤 수 있어요.</p>
      <div className={css.ownActions}>
        <Link to="/start" className={`${css.primaryLink} sq`}>카드와 함께부터 시작</Link>
        <button type="button" className={css.secondaryBtn} onClick={go}>듣기 질문도 이어서 할게요</button>
      </div>
    </div>
  );
}

function DeviceBody() {
  const device = useProfile((p) => p.device);
  const ci = useProfile((p) => p.ciActivated);
  const months = ciMonths(ci);
  const now = new Date();
  const [y, mo] = ci ? ci.split('-').map(Number) : [null, null];
  const years = Array.from({ length: 36 }, (_, i) => now.getFullYear() - i);
  const setDate = (yy: number | null, mm: number | null) => {
    if (!yy) return set({ ciActivated: null });
    const ciActivated = `${yy}-${String(mm ?? 1).padStart(2, '0')}-01`;
    const m = ciMonths(ciActivated);
    // the note below promises 5 minutes for the first three months: keep that promise (the minutes step can change it)
    set(m !== null && m < 3 ? { ciActivated, minutes: 5 } : { ciActivated });
  };
  return (
    <div className={css.stack}>
      <ChoiceList<Device>
        name="device" legend="쓰는 기기" columns={2} look="lines"
        choices={(Object.keys(DEVICE) as Device[]).map((k) => ({ value: k, label: DEVICE[k] }))}
        value={device} onChange={(v) => set({ device: v, ...(isCI(v) ? {} : { ciActivated: null }) })}
      />
      {isCI(device) && (
        <fieldset className={css.ciDate}>
          <legend>인공와우를 처음 켠 때 <span>(선택)</span></legend>
          <div className={css.ciRow}>
            <label>
              <span className="visually-hidden">연도</span>
              <select value={y ?? ''} onChange={(e) => setDate(e.target.value ? Number(e.target.value) : null, mo)}>
                <option value="">연도</option>
                {years.map((v) => <option key={v} value={v}>{v}년</option>)}
              </select>
            </label>
            <label>
              <span className="visually-hidden">월</span>
              <select value={mo ?? ''} disabled={!y} onChange={(e) => setDate(y, e.target.value ? Number(e.target.value) : null)}>
                <option value="">월</option>
                {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}월</option>)}
              </select>
            </label>
            {months !== null && <span className={`${css.since} mono`}>켠 지 {months}개월</span>}
          </div>
          <p className={css.ciNote}>
            {months !== null && months < 3
              ? '처음 석 달은 짧게 자주 하는 편이 편해요. 하루 5분으로 맞춰 둘게요.'
              : '켠 지 얼마나 됐는지에 따라 처음 연습 길이와 소리를 고르게 돼요.'}
          </p>
        </fieldset>
      )}
    </div>
  );
}

function OnsetBody() {
  const onset = useProfile((p) => p.onset);
  return (
    <ChoiceList<Onset> name="onset" legend="시기" look="lines"
      choices={(Object.keys(ONSET) as Onset[]).map((k) => ({ value: k, label: ONSET[k] }))}
      value={onset} onChange={(v) => set({ onset: v })} />
  );
}

function MemoryBody() {
  const memory = useProfile((p) => p.memory);
  const hints: Record<Memory, string> = {
    yes: '예전에 들은 목소리와 말이 떠올라요',
    some: '몇몇 소리나 목소리는 기억나요',
    little: '말소리를 들어 본 기억이 거의 없어요',
  };
  return (
    <ChoiceList<Memory> name="memory" legend="소리 기억" look="lines"
      choices={(Object.keys(MEMORY) as Memory[]).map((k) => ({ value: k, label: MEMORY[k], hint: hints[k] }))}
      value={memory} onChange={(v) => set({ memory: v })} />
  );
}

function HearingBody() {
  const r = useProfile((p) => p.selfRating);
  return (
    <fieldset className={css.scale}>
      <legend className="visually-hidden">평소 듣기 정도, 5단계</legend>
      <div className={css.lines}>
        {([1, 2, 3, 4, 5] as const).map((n) => (
          <label key={n} className={css.line} data-on={r === n || undefined}>
            <input type="radio" name="hearing" value={n} checked={r === n} onChange={() => set({ selfRating: n })} className="visually-hidden" />
            <span className={`${css.picWell} sq`}><HearingPictogram level={n} className={css.pic} /></span>
            <span className={css.lineText}>
              <b>{HEARING[n].where}</b>
              <small>{HEARING[n].how}</small>
            </span>
            <span className={css.mark} aria-hidden>{r === n && <Check size={16} weight="bold" />}</span>
          </label>
        ))}
      </div>
      <p className={css.scaleAxis} aria-hidden>위로 갈수록 조용하고 단순한 자리, 아래로 갈수록 시끄럽고 여럿인 자리예요.</p>
    </fieldset>
  );
}

function ConsentBody({ go }: { go: () => void }) {
  const consent = useProfile((p) => p.healthConsent);
  const rows: [string, string][] = [
    ['쓰는 곳', '내 소리 지도에 ‘들리기 어려울 수 있는 영역’을 그리고, 연습 순서를 정해요.'],
    ['받는 것', '주파수별 청력 역치(왼쪽 귀, 오른쪽 귀)와 넣은 날짜'],
    ['보관', '가입 전에는 이 기기에만 있어요. 가입하면 암호화해서 보관해요.'],
    ['지우기', '‘나 → 내 데이터’에서 언제든 지울 수 있고, 지우면 바로 사라져요.'],
    ['동의하지 않으면', '불이익은 없어요. 자기 평가와 소리 체크로 시작점을 정해요.'],
  ];
  return (
    <div className={css.consent}>
      <section className={`${css.consentDoc} sq`} aria-labelledby="consent-doc">
        <h2 id="consent-doc"><Lock size={18} aria-hidden /> 건강정보 수집·이용 동의 <span>(선택)</span></h2>
        <dl>
          {rows.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
        </dl>
      </section>
      <label className={css.agree}>
        <input type="checkbox" checked={consent} onChange={(e) => set({ healthConsent: e.target.checked, ...(e.target.checked ? {} : { audiogram: null }) })} />
        <span>위 내용을 읽었고, 청력검사 결과를 넣는 데 동의해요</span>
      </label>
      <div className={css.ownActions}>
        <button type="button" className={`${css.primaryBtn} sq`} disabled={!consent} onClick={go}>동의하고 결과 넣기</button>
        <button type="button" className={css.secondaryBtn} onClick={() => { set({ healthConsent: false, audiogram: null }); go(); }}>
          결과 없이 넘어가기
        </button>
      </div>
    </div>
  );
}

function AudiogramBody() {
  const ag = useProfile((p) => p.audiogram);
  const line = betterEar(ag);
  // on desks the preview lives in the side column; render only one SoundMap (a second would be a duplicate picture)
  const wide = useMedia('(min-width: 1024px)');
  return (
    <div className={css.agWrap}>
      <AudiogramEditor value={ag} onChange={(v) => set({ audiogram: v })} />
      {!wide && (
        <div className={css.agPreview}>
          <AudiogramPreview line={line} />
        </div>
      )}
    </div>
  );
}

export function AudiogramPreview({ line }: { line: { hz: number; db: number }[] | undefined }) {
  return (
    <section className={css.preview} aria-labelledby="ag-preview">
      <h2 id="ag-preview">내 소리 지도 미리 보기</h2>
      <p>{line ? '빗금 쪽은 이 결과로는 들리기 어려울 수 있는 영역이에요. 두 귀 중 더 잘 들리는 값으로 그렸어요.' : '점을 두 개 이상 넣으면 내 선이 지도 위에 그려져요.'}</p>
      <SoundMap mastery={{}} audiogram={line} compact caption={false} interactive={false} />
    </section>
  );
}

function WhoBody() {
  const who = useOnb((s) => s.who);
  const pick = (v: 'self' | 'child') => { onbStore.set({ who: v }); set({ isChild: v === 'child' }); };
  return (
    <div className={css.stack}>
      <ChoiceList<'self' | 'child'> name="who" legend="연습하는 사람" look="lines"
        choices={[
          { value: 'self', label: '제가 해요', hint: '청소년·성인' },
          { value: 'child', label: '아이가 해요', hint: '저는 보호자예요' },
        ]}
        value={who} onChange={pick} />
      {who === 'child' && (
        <div className={`${css.guardian} sq`}>
          <p>아이와 함께라면 이렇게 바뀌어요</p>
          <ul>
            <li>보기는 그림과 소리로 나오고, 글자 힌트는 쓰지 않아요.</li>
            <li>연습 기록은 보호자 화면에서 함께 봐요.</li>
            <li>아이 실명은 받지 않아요. 별명이면 충분해요.</li>
          </ul>
        </div>
      )}
    </div>
  );
}

function ReadingBody() {
  const reading = useProfile((p) => p.reading);
  const child = useProfile((p) => p.isChild);
  const hints: Record<Reading, string> = {
    fluent: '글자 보기도 편해요',
    slow: '짧은 낱말은 괜찮아요',
    'not-yet': child ? '그림 보기로 할게요' : '그림 보기로 바꾸고, 보호자와 함께 쓰는 걸 권해요',
  };
  return (
    <ChoiceList<Reading> name="reading" legend="한글 읽기" look="lines"
      choices={(Object.keys(READING) as Reading[]).map((k) => ({ value: k, label: READING[k], hint: hints[k] }))}
      value={reading} onChange={(v) => set({ reading: v })} />
  );
}

function GoalsBody() {
  const goals = useProfile((p) => p.goals);
  const hints: Record<Goal, string> = {
    family: '식탁·거실 대화', phone: '통화와 안내 전화', meeting: '여럿이 말하는 자리', noise: '식당·카페·거리',
    public: '접수·호명·안내 방송', speaking: '내 목소리 크기와 높낮이', music: '노래와 악기 소리', just: '목표 없이 천천히',
  };
  const toggle = (g: Goal) => set({ goals: goals.includes(g) ? goals.filter((x) => x !== g) : [...goals, g] });
  return (
    <div className={css.stack}>
      <ChoiceList<Goal> name="goals" legend="연습 목표" multiple columns={2} look="lines"
        choices={(Object.keys(GOAL) as Goal[]).map((k) => ({ value: k, label: GOAL[k], hint: hints[k] }))}
        value={goals} onChange={toggle} />
      <p className={`${css.count} mono`} aria-live="polite">{goals.length}개 골랐어요</p>
    </div>
  );
}

function MinutesBody() {
  const minutes = useProfile((p) => p.minutes);
  const ci = useProfile((p) => p.ciActivated);
  const m = ciMonths(ci);
  const early = m !== null && m < 3;
  const opts: { v: 5 | 10 | 15; d: string }[] = [
    { v: 5, d: '핵심 연습 한 묶음' },
    { v: 10, d: '핵심 연습에 섞인 복습까지' },
    { v: 15, d: '핵심 연습 두 묶음' },
  ];
  return (
    <fieldset className={css.minutes}>
      <legend className="visually-hidden">하루 연습 시간</legend>
      <div className={css.lines}>
        {opts.map((o) => (
          <label key={o.v} className={css.line} data-on={minutes === o.v || undefined}>
            <input type="radio" name="minutes" checked={minutes === o.v} onChange={() => set({ minutes: o.v })} className="visually-hidden" />
            <b className={`${css.minNum} num`}>{o.v}<small>분</small></b>
            <span className={css.lineText}>
              <small>{o.d}</small>
              {early && o.v === 5 && <span className={css.rec}>추천</span>}
            </span>
            <span className={css.mark} aria-hidden>{minutes === o.v && <Check size={16} weight="bold" />}</span>
          </label>
        ))}
      </div>
      {early && <p className={css.ciNote}>인공와우를 켠 지 3개월이 안 됐어요. 처음엔 5분으로, 하루 두 번까지만 권해요.</p>}
    </fieldset>
  );
}

// ── definitions ────────────────────────────────────────────────────────────────────────────

export const STEPS: Record<StepId, StepDef> = {
  name: {
    title: () => '앱이 나를 부를 때, 어떤 말이 편한가요?',
    why: () => '앱 안에서는 고른 말로만 불러요. 고르지 않으면 호칭 없이 말해요.',
    Body: NameBody,
  },
  comm: {
    title: () => '평소에 주로 어떻게 대화하나요?',
    why: () => '처음 보여 드릴 연습을 정해요. 나중에 언제든 바꿀 수 있어요.',
    ready: (p) => p.comm !== null,
    Body: CommBody,
  },
  'sign-first': {
    title: () => '듣기 연습은 하고 싶을 때만 해요',
    why: () => '수어와 글은 그 자체로 온전한 대화 방법이에요.',
    ownActions: true,
    Body: SignFirstBody,
  },
  device: {
    title: () => '지금 쓰는 기기가 있나요?',
    why: () => '시작점을 짐작하는 데 써요. 가입 전에는 이 기기 밖으로 보내지 않아요.',
    ready: (p) => p.device !== null,
    Body: DeviceBody,
  },
  onset: {
    title: () => '듣기가 어려워진 건 언제쯤인가요?',
    why: () => '말소리를 얼마나 기억하는지 짐작해서 연습 방식을 정해요.',
    ready: (p) => p.onset !== null,
    Body: OnsetBody,
  },
  memory: {
    title: () => '말소리를 기억하나요?',
    why: () => '비교 듣기와 글자 힌트를 얼마나 쓸지 정해요.',
    ready: (p) => p.memory !== null,
    Body: MemoryBody,
  },
  hearing: {
    title: () => '평소 대화는 어디까지 알아듣나요?',
    why: () => '기기를 쓴다면 쓴 상태로 골라 주세요. 소리 체크가 이 답을 다시 맞춰요.',
    ready: (p) => p.selfRating !== null,
    Body: HearingBody,
  },
  consent: {
    title: () => '청력검사 결과가 있다면 넣을 수 있어요',
    why: () => '선택이에요. 넣지 않아도 앱은 똑같이 동작해요.',
    ownActions: true,
    Body: ConsentBody,
  },
  audiogram: {
    title: () => '결과지의 점을 그대로 옮겨 주세요',
    why: () => '○는 오른쪽, ✕는 왼쪽 귀예요. 칸을 누르거나 끌어서 넣고, 모르는 칸은 비워 두세요.',
    Body: AudiogramBody,
  },
  who: {
    title: () => '누가 연습하나요?',
    why: () => '아이라면 보기를 그림으로 바꾸고, 보호자가 기록을 함께 봐요.',
    ready: () => onbStore.get().who !== null,
    Body: WhoBody,
  },
  reading: {
    title: (p) => (p.isChild ? '아이는 한글을 어느 정도 읽나요?' : '한글은 어느 정도 읽나요?'),
    why: () => '보기를 글자로 낼지 그림으로 낼지 정해요.',
    ready: (p) => p.reading !== null,
    Body: ReadingBody,
  },
  goals: {
    title: () => '어디에서 더 잘 듣고 싶나요?',
    why: () => '여러 개 골라도 돼요. 상황 연습을 고르고 홈의 ‘내 목표’에 보여 줘요.',
    ready: (p) => p.goals.length > 0,
    Body: GoalsBody,
  },
  minutes: {
    title: () => '하루에 얼마나 연습할까요?',
    why: () => '짧게 자주 하는 편이 오래 가요. 언제든 바꿀 수 있어요.',
    Body: MinutesBody,
  },
};
