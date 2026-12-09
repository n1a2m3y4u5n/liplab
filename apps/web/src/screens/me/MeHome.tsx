import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { CaretRight } from '../../components/icons/lite';
import { useRecords } from '../../components/records/useRecords';
import { Segmented } from '../../components/ui/Segmented';
import { enter, useCalm } from '../../components/ui/useCalm';
import { PHONEMES } from '../../data/phonemes';
import { familiarPairs, optionsSpan, pairMastery } from '../../learn/pairs';
import { pctOf } from '../../lib/stats';
import { useAuth } from '../../state/auth';
import { useEarNotes } from '../../state/notes';
import type { PhonemeMastery } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { settingsStore, useSettings, type Settings } from '../../state/settings';
import { linkCountsFor, sharingStore } from '../../state/sharing';
import { useSyncStatus } from '../../state/sync';
import { daysSince, profileTags } from './data';
import { useMe, useVoiceSessions } from './meStore';
import css from './MeHome.module.css';

type State = PhonemeMastery['state'];
const ORDER: Record<State, number> = { familiar: 0, practicing: 1, new: 2 };
/** 글자 크기 네 칸(보기 설정과 같은 값) */
const SCALES: Settings['textScale'][] = [1, 1.125, 1.25, 1.5];
/** a sound check is suggested again after this many days */
const CHECK_CYCLE = 28;

/** 한 줄(결정 0020 §4): 이름과 오른쪽 값, 꺾쇠. 줄 전체를 누른다. */
function Item({ to, title, meta }: { to: string; title: string; meta?: ReactNode }) {
  return (
    <li>
      <Link to={to} className={css.item} viewTransition>
        <span className={css.itemTitle}>{title}</span>
        {meta !== undefined && meta !== null && <span className={css.itemMeta}><span className="visually-hidden">, </span>{meta}</span>}
        <CaretRight size={18} weight="bold" aria-hidden className={css.chev} />
      </Link>
    </li>
  );
}

/** 숫자 칸: 큰 숫자 위, 이름 아래(dt가 먼저라 낭독은 '연습한 날 10일'). say는 화살표 같은 기호를 말로 읽힐 때 */
function Num({ k, v, unit, say }: { k: string; v: ReactNode | null; unit: string; say?: string }) {
  return (
    <div>
      <dt>{k}</dt>
      <dd>
        {v === null ? <span className={css.none}>아직</span> : (
          <>
            <span className="num" aria-hidden={say ? true : undefined}>{v}</span>
            {say && <span className="visually-hidden">{say}</span>}
            <small>{unit}</small>
          </>
        )}
      </dd>
    </div>
  );
}

/**
 * 글자 크기 한 줄: 이름 줄 바로 아래(시니어 3차 채점: '보기 설정'이라는 이름으로는 글씨 키우는 곳을 못 찾았다).
 * 보기 설정과 같은 부품, 칸마다 실제로 커지는 '가'. 바꾸면 바로 앱 전체가 바뀐다.
 */
function TextSize() {
  const v = useSettings((x) => x.textScale);
  return (
    <div className={css.size}>
      <span className={css.sizeName} aria-hidden>글자 크기</span>
      <div className={css.sizeSeg}>
        <Segmented<Settings['textScale']>
          label="글자 크기"
          value={v}
          onChange={(x) => settingsStore.set({ textScale: x })}
          options={SCALES.map((x, i) => ({
            value: x,
            aria: `글자 ${Math.round(x * 100)}%`,
            label: <span className={css.ga} style={{ ['--k' as string]: 0.9 + i * 0.24 }} aria-hidden>가</span>,
          }))}
        />
      </div>
    </div>
  );
}

/** 나: 이름 한 줄. 오른쪽 값은 기기와 대화 방법(건강 정보 동의 뒤에만 기기). 줄 전체가 듣기 프로필로 간다. */
function Who() {
  const p = useProfile((s) => s);
  const name = p.label?.trim() || '나';
  const tags = profileTags(p);
  return (
    <Link to={p.onboarded ? '/me/profile' : '/welcome'} className={css.who} viewTransition>
      <span className={css.avatar} aria-hidden>{name[0] ?? '나'}</span>
      <b className={css.name}>{name}</b>
      <span className={css.whoVal} data-make={!p.onboarded || undefined}>
        <span className="visually-hidden">, </span>
        {p.onboarded ? (tags.length ? tags.join(', ') : '듣기 프로필') : '듣기 프로필 3분 만들기'}
      </span>
      <CaretRight size={18} weight="bold" aria-hidden className={css.chev} />
    </Link>
  );
}

/**
 * 나 탭(디자인 v5, 2026-12-09 사장님 "너무 복잡하고 근본없고 짜쳐"): 승인받은 v4 시안의 문법으로 되돌렸다.
 * 큰 숫자 하나(익숙해진 소리)와 그 막대가 이 화면의 재료이고, 나머지는 모두 글자 줄 목록이다.
 * 색 타일 넷(가짜 보고서·파형·노트 그림), 점선 소리 지도 20칸, 이번 주 막대는 걷어 냈다. 각 기능은 줄 이름과 오른쪽 실제 값으로 보인다.
 * PC는 두 칸: 왼쪽 회색 판 하나에 나·숫자·글자 크기, 오른쪽에 목록 셋.
 */
export function MeHome() {
  const calm = useCalm();
  const rec = useRecords();
  const p = useProfile((s) => s);
  const notes = useEarNotes((s) => s.notes);
  const me = useMe((s) => s);
  const voices = useVoiceSessions();
  const { signedIn, learnerId } = useAuth();
  const sync = useSyncStatus();
  sharingStore.use((s) => s.counts); // re-render when 연결 refreshes the counts
  const links = linkCountsFor(learnerId);

  const t = rec.totals;
  const total = PHONEMES.length;
  const stateOf = (id: string): State => rec.mastery[id]?.state ?? 'new';
  const order = useMemo(() => [...PHONEMES].sort((a, b) => ORDER[stateOf(a.id)] - ORDER[stateOf(b.id)] || a.hz - b.hz), [rec.mastery]); // eslint-disable-line react-hooks/exhaustive-deps
  const practicing = order.filter((ph) => stateOf(ph.id) === 'practicing').length;
  const wk = rec.cal.weeks[rec.cal.weeks.length - 1]!;
  const first = pctOf(t.firstCorrect, t.items);
  // 대표 숫자: 늘어나는 것(익숙한 짝, 고르는 보기 수). 처음에 바로 맞힌 %는 80% 근처에 머물게 맞춰져 작게 둔다(언어재활사 3차 채점)
  const pairs = useMemo(() => familiarPairs(pairMastery(rec.sessions)), [rec.sessions]);
  const span = useMemo(() => optionsSpan(rec.sessions), [rec.sessions]);
  const grew = span !== null && span.to > span.from;

  // real values only: what this device knows
  const checkDays = p.check.doneAt ? daysSince(p.check.doneAt) : null;
  const checkValue = checkDays === null ? '아직 안 했어요' : checkDays >= CHECK_CYCLE ? '다시 해 볼 때' : checkDays === 0 ? '오늘' : `${checkDays}일 전`;
  const voiceValue = voices.length ? `가족 ${voices.length}명` : me.invites.length ? `초대 ${me.invites.length}명` : '초대하기';
  // what the last visit to 연결 saw; nothing until this device has asked the server (never a guessed '없음')
  const linkValue = !signedIn ? '가입하면 써요' : !links ? undefined : links.pending ? `요청 ${links.pending}건` : links.active ? `${links.active}명과 연결` : '연결 없음';
  const syncValue = !signedIn ? '이 기기에만' : sync.pending ? `${sync.pending}개 대기` : '백업됨';
  const pct = (n: number) => `${(n / total) * 100}%`;

  return (
    <div className={`${css.page} hub`}>
      <h1 className={css.title}>나</h1>

      <div className={css.grid}>
        <motion.section className={css.summary} aria-labelledby="me-sum" {...enter(0, calm)}>
          <Who />
          <h2 id="me-sum" className="visually-hidden">지금까지</h2>
          {/* 이 화면의 재료 하나: 익숙해진 소리. 누르면 소리 지도 자세히 */}
          <Link
            to="/records/map" className={css.hero} viewTransition
            aria-label={`내 소리 지도, 소리 ${total}개 중 ${t.familiar}개 익숙해요, ${practicing}개 연습 중`}
          >
            <span className={css.heroTop}>
              <span className={css.heroName}>익숙해진 소리</span>
              <CaretRight size={20} weight="bold" aria-hidden className={css.chev} />
            </span>
            <span className={css.heroNum} aria-hidden><b className="num">{t.familiar}</b><small className="num">/{total}</small></span>
            <span className={css.bar} aria-hidden>
              <i data-s="familiar" style={{ width: pct(t.familiar) }} />
              <i data-s="practicing" style={{ width: pct(practicing) }} />
            </span>
          </Link>
          <dl className={css.nums} aria-label="지금까지 연습">
            <Num k="연습한 날" v={t.days} unit="일" />
            <Num k="익숙한 짝" v={pairs} unit="개" />
            {/* 보기 수는 늘었을 때만 보인다. 수업마다 묶음 크기가 달라(짝 둘, 셋 묶음) 줄어든 것은 실력이 아니라 수업이 바뀐 것이다 */}
            {grew ? (
              <Num k="고르는 보기 수" v={<>{span!.from}<span className={css.arrow}>→</span>{span!.to}</>} say={`${span!.from}개에서 ${span!.to}`} unit="개" />
            ) : (
              <Num k="연습 시간" v={t.minutes} unit="분" />
            )}
          </dl>
          {first !== null && <p className={css.firstLine}>처음에 바로 맞힘 <b className="num">{first}%</b>, 80% 안팎이면 알맞아요</p>}
          <TextSize />
        </motion.section>

        <div className={css.lists}>
          <motion.section aria-labelledby="me-rec" {...enter(1, calm)}>
            <h2 id="me-rec" className={css.h2}>내 기록</h2>
            <ul className={css.list}>
              <Item to="/records" title="연습 기록" meta={<>이번 주 <span className="num">{wk.practiced}</span>일, <span className="num">{wk.minutes}</span>분</>} />
              <Item to="/records/report" title="병원에 보여 줄 보고서" meta="한 장으로 인쇄" />
              <Item to="/me/family" title="가족 목소리로 연습" meta={voiceValue} />
              <Item to="/records/notes" title="내 귀 노트" meta={notes.length ? `노트 ${notes.length}개` : '첫 노트 쓰기'} />
            </ul>
          </motion.section>
          <motion.section aria-labelledby="me-see" {...enter(2, calm)}>
            <h2 id="me-see" className={css.h2}>듣기와 보기</h2>
            <ul className={css.list}>
              <Item to="/check/0" title={checkDays === null ? '소리 체크 하기' : '소리 체크 다시 하기'} meta={checkValue} />
              {/* 쉬운 이름(시니어 3차 채점). '소리 체크'는 '검사'로 바꾸지 않는다: 청력검사가 아니라고 늘 말해 온 기능이다 */}
              <Item to="/me/settings" title="글씨 크기·화면·소리" />
            </ul>
          </motion.section>
          <motion.section aria-labelledby="me-app" {...enter(3, calm)}>
            <h2 id="me-app" className={css.h2}>계정과 앱</h2>
            <ul className={css.list}>
              <Item to="/me/links" title="선생님·보호자 연결" meta={linkValue} />
              <Item to="/me/account" title="가입·기록 옮기기" meta={syncValue} />
              <Item to="/me/plan" title="요금" meta="지금은 무료" />
              <Item to="/me/privacy" title="내 기록 받기·지우기" />
              <Item to="/me/licenses" title="만든 데 쓴 프로그램" />
            </ul>
          </motion.section>
        </div>
      </div>
    </div>
  );
}
