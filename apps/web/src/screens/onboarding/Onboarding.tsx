import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { useCalm } from '../../components/ui/useCalm';
import { ArrowLeft, ArrowRight } from '@phosphor-icons/react';
import { StepTicks } from '../../components/onboarding/StepTicks';
import { LevelBars } from '../../components/onboarding/Pictograms';
import { betterEar } from '../../components/onboarding/AudiogramEditor';
import { COMM_SHORT, DEVICE, GOAL, HEARING, MEMORY, ONSET, READING, ciMonths } from '../../components/onboarding/labels';
import { profileStore, useProfile, type Profile } from '../../state/profile';
import { GROUP, GROUP_NAME, afterQuestions, onbStore, stepList, useOnb, type StepId } from './flow';
import { AudiogramPreview, STEPS } from './steps';
import { useMedia } from '../../components/onboarding/useMedia';
import css from './Onboarding.module.css';

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const EASE_IN = [0.55, 0, 1, 0.45] as const;

/** Desktop "record card": the answers so far, filled in as you go. Real data only, no decoration. */
function ProfileSheet({ current, list }: { current: StepId; list: StepId[] }) {
  const p = useProfile((s) => s);
  const who = useOnb((s) => s.who);
  const months = ciMonths(p.ciActivated);
  const rows: { id: StepId; k: string; v: ReactNode | null }[] = [
    { id: 'name', k: '부르는 말', v: p.label === null ? null : p.label || '호칭 없이' },
    { id: 'comm', k: '의사소통', v: p.comm ? COMM_SHORT[p.comm] : null },
    { id: 'device', k: '기기', v: p.device ? <>{DEVICE[p.device]}{months !== null && <small>, 켠 지 <span className="num">{months}</span>개월</small>}</> : null },
    { id: 'onset', k: '시기', v: p.onset ? ONSET[p.onset] : null },
    { id: 'memory', k: '소리 기억', v: p.memory ? MEMORY[p.memory] : null },
    { id: 'hearing', k: '평소 듣기', v: p.selfRating ? <span className={css.sheetLevel}><LevelBars level={p.selfRating} className={css.sheetBars} />{HEARING[p.selfRating].where}</span> : null },
    { id: 'consent', k: '검사 결과', v: p.healthConsent ? (p.audiogram ? <>넣음<small>, 주파수 <span className="num">{p.audiogram.length}</span>개</small></> : '동의함') : list.indexOf(current) > list.indexOf('consent') ? '넣지 않음' : null },
    { id: 'who', k: '연습하는 사람', v: who ? (who === 'child' ? '아이, 보호자와 함께' : '본인') : null },
    { id: 'reading', k: '한글 읽기', v: p.reading ? READING[p.reading] : null },
    { id: 'goals', k: '목표', v: p.goals.length ? p.goals.map((g) => GOAL[g]).join(', ') : null },
    { id: 'minutes', k: '하루', v: <><span className="num">{p.minutes}</span>분</> },
  ];
  const cur = current === 'audiogram' ? 'consent' : current === 'sign-first' ? 'comm' : current;
  const answered = rows.filter((r) => r.v !== null).length;
  return (
    <aside className={`${css.sheet} sq`} aria-label="지금까지 고른 답">
      <header className={css.sheetHead}>
        <h2>내 연습 프로필</h2>
        <span><span className="num">{answered}</span> / {rows.length}</span>
      </header>
      <dl className={css.sheetRows}>
        {rows.map((r) => (
          <div key={r.id} data-now={r.id === cur || undefined} data-group={GROUP[r.id]}>
            <dt>{r.k}{r.id === cur && <span className="visually-hidden"> (지금 질문)</span>}</dt>
            <dd>{r.v ?? <><span className={css.empty} aria-hidden /><span className="visually-hidden">아직 없음</span></>}</dd>
          </div>
        ))}
      </dl>
      <p className={css.sheetFoot}>가입 전에는 이 기기에만 저장돼요. 빈칸은 소리 체크가 채워요.</p>
    </aside>
  );
}

export function Onboarding() {
  const { step } = useParams();
  const nav = useNavigate();
  const reduce = useCalm();
  const p = useProfile((s) => s);
  useOnb((s) => s.who + String(s.wantsListening)); // re-render on these answers (ready state, last label)
  const list = stepList(p);
  const id = list.includes(step as StepId) ? (step as StepId) : null;
  const index = id ? list.indexOf(id) : -1;

  // direction of travel for the slide (forward = content comes from the right)
  const prev = useRef(index);
  const dir = index >= prev.current ? 1 : -1;
  useLayoutEffect(() => { prev.current = index; }, [index]);

  const wide = useMedia('(min-width: 1024px)');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    const t = window.setTimeout(() => {
      // move focus to the new question unless the person is already working inside it
      const sec = heading.current?.closest('section');
      if (!sec || !sec.contains(document.activeElement)) heading.current?.focus({ preventScroll: true });
    }, 40);
    return () => window.clearTimeout(t);
  }, [id]);

  if (!id) return <Navigate to="/onboarding/name" replace />;
  const def = STEPS[id];

  const go = () => {
    const fresh = stepList(profileStore.get());
    const i = fresh.indexOf(id);
    if (i >= 0 && i < fresh.length - 1) nav(`/onboarding/${fresh[i + 1]}`);
    else finish(profileStore.get());
  };
  const finish = (q: Profile) => nav(afterQuestions(q));
  const back = () => (index > 0 ? nav(`/onboarding/${list[index - 1]}`) : nav('/welcome'));
  const ready = def.ready ? def.ready(p) : true;
  const last = index === list.length - 1;

  const ticks = list.map((s) => ({ id: s, group: GROUP[s] }));
  const variants = {
    enter: (d: number) => (reduce ? { opacity: 0 } : { opacity: 0, x: d * 48 }),
    center: { opacity: 1, x: 0, transition: { duration: 0.36, ease: EASE_OUT } },
    exit: (d: number) => (reduce ? { opacity: 0, transition: { duration: 0.18 } } : { opacity: 0, x: d * -28, transition: { duration: 0.25, ease: EASE_IN } }),
  };

  return (
    <div className={css.page}>
      <header className={css.top}>
        <button type="button" className={css.back} onClick={back} aria-label={index > 0 ? '이전 질문' : '처음 화면으로'}>
          <ArrowLeft size={24} weight="bold" />
        </button>
        <div className={css.topTicks}>
          <StepTicks ticks={ticks} index={index} label="질문 진행" />
          <span className={css.groupName}>{GROUP_NAME[GROUP[id]]}</span>
        </div>
      </header>

      <main className={css.main}>
        <div className={css.col}>
          <div className={css.stage}>
            <AnimatePresence mode="popLayout" initial={false} custom={dir}>
              <motion.section
                key={id}
                className={css.panel}
                custom={dir}
                variants={variants}
                initial="enter"
                animate="center"
                exit="exit"
                aria-labelledby="q-title"
              >
                <h1 id="q-title" ref={heading} tabIndex={-1} className={css.title}>{def.title(p)}</h1>
                <p className={css.why}>{def.why(p)}</p>
                <div className={css.body}>
                  <def.Body go={() => { if (id === 'sign-first') onbStore.set({ wantsListening: true }); go(); }} />
                </div>
              </motion.section>
            </AnimatePresence>
          </div>

          {!def.ownActions && (
            <footer className={css.foot}>
              <button type="button" className={css.skip} onClick={go}>건너뛰기</button>
              <button type="button" className={`${css.next} sq`} onClick={go} disabled={!ready}>
                {last ? (afterQuestions(p) === '/start' ? '시작점 보기' : '소리 체크로 가기') : '다음'}
                <ArrowRight size={20} weight="bold" aria-hidden />
              </button>
            </footer>
          )}
          {def.ownActions && (
            <footer className={`${css.foot} ${css.footQuiet}`}>
              <button type="button" className={css.skip} onClick={go}>건너뛰기</button>
            </footer>
          )}
        </div>

        {wide && (
          <div className={css.aside}>
            {id === 'audiogram' ? <AudiogramPreview line={betterEar(p.audiogram)} /> : <ProfileSheet current={id} list={list} />}
          </div>
        )}
      </main>
    </div>
  );
}
