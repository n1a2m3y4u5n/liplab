import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { CaretRight, Info } from '../../components/icons/lite';
import { EASE_OUT, enter, useCalm } from '../../components/ui/useCalm';
import { HOSPITAL, LIP_LESSONS, SPEAK_UNITS, UNITS, contrastsOf } from '../../data/curriculum';
import { PHONEMES } from '../../data/phonemes';
import { ListenPath } from '../../components/practice/ListenPath';
import { lipsKeyFor, lipsPhoto } from '../../lips/photos';
import { todayPlan } from '../../session/plan';
import { reviewCards } from '../../session/review';
import { phonemeMastery, usePractice, type PhonemeMastery } from '../../state/practice';
import { lipsProgress, useLipsPlayed, type LessonState } from '../../state/lips';
import { useProfile } from '../../state/profile';
import { SITUATIONS, lastFor, useRealLife } from '../../state/reallife';
import { coveringSteps, ladderStats } from '../../state/records';
import { BUILT_UNITS, isBuilt, unitStatus } from './units/status';
import css from './PracticeHome.module.css';

/**
 * 연습 (v4, _tools/design-v4 index.html·pc.html "연습"): 세 방(듣기·입모양·말하기)이 각자 실제로 하는 일을 그림으로
 * 보여 준다. 듣기는 소리 20개 칸, 입모양은 입 사진, 말하기는 목표 띠 위의 내 목소리 선. 아래에는 단원과 듣기 길을
 * 조용한 목록으로 둔다. 넓은 화면(내용 폭 820px 이상)에서는 방마다 왼쪽 300px 설명, 오른쪽 큰 그림.
 */

type SoundState = PhonemeMastery['state'];
const ORDER: Record<SoundState, number> = { familiar: 0, practicing: 1, new: 2 };
const SOUND_WORD: Record<SoundState, string> = { familiar: '익숙해짐', practicing: '연습 중', new: '아직' };

/** the three mouths shown in the 입모양 room, each linking to its own lesson */
const MOUTHS = ['ㅁ', 'ㅗ', 'ㅜ'] as const;
const lessonOfJamo = (j: string) => LIP_LESSONS.find((l) => l.jamo.includes(j)) ?? LIP_LESSONS[0]!;

/** curriculum contrasts today's ladder already plays (some step's option set holds all of its examples) */
const coveredIn = (unit: (typeof UNITS)[number]['id']) => contrastsOf(unit).filter((x) => coveringSteps(x.examples).length > 0).length;

function usePracticeData() {
  const sessions = usePractice((s) => s.sessions);
  const band = useProfile((p) => p.band);
  const minutes = useProfile((p) => p.minutes);
  const audiogram = useProfile((p) => p.audiogram);
  const device = useProfile((p) => p.device);
  const played = useLipsPlayed();
  return useMemo(() => {
    const now = Date.now();
    const plan = todayPlan({ band, minutes, audiogram, device }, sessions, now);
    const entry = todayPlan({ band, minutes }, [], now).stepIndex;
    const mastery = phonemeMastery(sessions);
    const sounds = PHONEMES
      .map((p) => ({ id: p.id, label: p.label, state: mastery[p.id]?.state ?? ('new' as SoundState) }))
      .sort((a, b) => ORDER[a.state] - ORDER[b.state]);
    const cards = reviewCards(sessions);
    const dueCards = cards.filter((c) => c.card.due <= now).sort((a, b) => +a.card.due - +b.card.due);
    const lips = lipsProgress(sessions, played) as Record<string, { state: LessonState }>;
    const lessonState = (id: string): LessonState => lips[id]?.state ?? 'new';
    return {
      plan,
      mastery,
      steps: ladderStats(sessions, plan, entry),
      sounds,
      familiar: sounds.filter((s) => s.state === 'familiar').length,
      practicing: sounds.filter((s) => s.state === 'practicing').length,
      cards: cards.length,
      due: dueCards.length,
      /** the pair the review tile shows: the most overdue, else the most missed */
      pair: (dueCards[0] ?? [...cards].sort((a, b) => b.lapses - a.lapses)[0])?.pair ?? null,
      lipsFamiliar: LIP_LESSONS.filter((l) => lessonState(l.id) === 'familiar').length,
      lipsSeen: LIP_LESSONS.filter((l) => lessonState(l.id) !== 'new').length,
      lipsNext: LIP_LESSONS.find((l) => lessonState(l.id) === 'new') ?? LIP_LESSONS.find((l) => lessonState(l.id) !== 'familiar') ?? LIP_LESSONS[0]!,
    };
  }, [sessions, band, minutes, audiogram, device, played]);
}
type Data = ReturnType<typeof usePracticeData>;

const Chev = ({ className }: { className?: string }) => <CaretRight size={16} weight="bold" aria-hidden className={className ? `${css.chev} ${className}` : css.chev} />;

/**
 * 다른 연습과 도구(사장님 2026-12-09 "모든 기능에 대해서 확인할 수 있어서 아 이 서비스에는 이런 기능이 있구나"):
 * 거울, 다시 볼 짝, 상황 연습, 실생활 체크를 같은 크기의 칸 넷으로. 칸마다 그 기능이 실제로 보여 주는 것을 작게 그린다.
 */
function MirrorFig() {
  const src = lipsPhoto('a');
  const [failed, setFailed] = useState(false);
  return (
    <span className={css.mirror} aria-hidden>
      {src && !failed ? <img src={src} alt="" onError={() => setFailed(true)} decoding="async" loading="lazy" /> : <b>ㅏ</b>}
      <i className={css.frame} />
      <i className={css.gauge}><span /></i>
    </span>
  );
}

function Tools({ d }: { d: Data }) {
  const reduce = useCalm();
  const entries = useRealLife((s) => s.entries);
  const last = lastFor(entries);
  const tools: { to: string; name: string; text: string; fig: ReactNode }[] = [
    {
      to: '/practice/speak/mirror',
      name: '입모양 거울',
      text: '카메라로 내 입을 보고 벌어진 정도를 재요',
      fig: <MirrorFig />,
    },
    {
      to: '/practice/review',
      name: '다시 볼 짝',
      text: d.cards === 0 ? '아직 없어요. 틀린 짝이 생기면 여기 모여요' : d.due > 0 ? `오늘 볼 짝 ${d.due}개` : `모은 짝 ${d.cards}개, 오늘은 쉬어요`,
      fig: d.pair
        ? <span className={css.pairFig} aria-hidden><b>{d.pair[0]}</b><i>⇄</i><b>{d.pair[1]}</b></span>
        : <span className={css.pairFig} aria-hidden><b>가</b><i>⇄</i><b>카</b></span>,
    },
    {
      to: '/practice/situations',
      name: '상황 연습',
      text: `병원 접수부터 수납까지 ${HOSPITAL.phrases.length}문장과 되묻기`,
      fig: <span className={css.bubble} aria-hidden>{HOSPITAL.phrases[0]!.text}</span>,
    },
    {
      to: '/reallife',
      name: '실생활 체크',
      text: last ? `${SITUATIONS[last.situation].label}, 지난번 ${last.rating}/5` : '앱 밖에서 어땠는지 1분 기록',
      fig: (
        <span className={css.rate} aria-hidden>
          {[1, 2, 3, 4, 5].map((n) => <i key={n} data-on={last && n <= last.rating ? '' : undefined} />)}
        </span>
      ),
    },
  ];
  return (
    <motion.section className={css.tools} aria-labelledby="tools-h" {...enter(4, reduce)}>
      <h2 id="tools-h" className={css.groupTitle}>다른 연습과 도구</h2>
      <ul className={css.toolGrid}>
        {tools.map((t) => (
          <li key={t.to}>
            <Link to={t.to} className={css.tool} viewTransition>
              <span className={css.toolFig}>{t.fig}</span>
              <span className={css.toolName}>{t.name}</span>
              <span className={css.toolText}>{t.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </motion.section>
  );
}

/**
 * 방 하나의 틀: 머리(이름 + 오른쪽 링크 44px), 그림, 바로 시작하는 버튼. 휴대폰은 위에서 아래로, 넓은 화면(820px+)은
 * 왼쪽 열에 이름·상태·버튼, 오른쪽에 큰 그림. 버튼은 두 너비 모두 있다(휴대폰에서도 방마다 바로 시작).
 */
function Room({ id, name, head, stat, cta, extra, children, i, anchor }: {
  id: string;
  name: string;
  /** right of the name: a link (or the listening-path toggle), 44px tall */
  head: ReactNode;
  /** wide screens: one line of where it stands */
  stat: ReactNode;
  cta: { to: string; label: string };
  /** below the room, full width (the listening path) */
  extra?: ReactNode;
  children: ReactNode;
  i: number;
  anchor?: string;
}) {
  const reduce = useCalm();
  return (
    <motion.section id={anchor} className={css.room} aria-labelledby={id} {...enter(i, reduce)}>
      <div className={css.side}>
        <h2 id={id} className={css.name}>{name}</h2>
        {head}
        <p className={css.stat}>{stat}</p>
      </div>
      <div className={css.visual}>{children}</div>
      <div className={css.act}>
        <Link to={cta.to} className={css.cta} viewTransition>{cta.label}<CaretRight size={18} weight="bold" aria-hidden /></Link>
      </div>
      {extra}
    </motion.section>
  );
}

function HeadLink({ to, label, children }: { to: string; label: string; children: ReactNode }) {
  return (
    <Link to={to} className={css.status} viewTransition>
      <span className="visually-hidden">{label}: </span><span>{children}</span><Chev />
    </Link>
  );
}

function ListenRoom({ d, onboarded, pathOpen, setPathOpen }: { d: Data; onboarded: boolean; pathOpen: boolean; setPathOpen: (v: boolean) => void }) {
  const reduce = useCalm();
  const n = d.sounds.length;
  const by = (s: SoundState) => d.sounds.filter((x) => x.state === s).map((x) => x.label).join(', ');
  const label = (['familiar', 'practicing', 'new'] as const)
    .filter((s) => d.sounds.some((x) => x.state === s))
    .map((s) => `${SOUND_WORD[s]} ${by(s)}`).join('. ');
  const cta = !onboarded
    ? { to: '/welcome', label: '시작점 만들기' }
    : { to: '/session/today', label: d.plan.first || !d.plan.listening ? '듣기 시작' : '이어서 듣기' };
  const stat = <><em className="num">{d.familiar}</em><span className="num">/{n}</span> 익숙해짐{d.practicing > 0 && <>, <span className="num">{d.practicing}</span>개 연습 중</>}</>;
  const emphasis = d.plan.hearing?.emphasis ?? [];
  return (
    <Room
      id="room-listen"
      anchor="listen-path"
      name="듣기"
      i={1}
      head={
        // 듣기 길(앱이 고르는 7단계): 이 방 머리에서 바로 펼친다. /practice#listen-path, #step-…도 여기를 연다.
        <button type="button" className={css.status} aria-expanded={pathOpen} aria-controls="listen-path-steps" onClick={() => setPathOpen(!pathOpen)}>
          <span>듣기 길 <span className="num">{d.plan.stepIndex + 1}/{d.steps.length}</span>단계</span>
          <Chev className={css.chevDown} />
        </button>
      }
      stat={stat}
      cta={cta}
      extra={
        <AnimatePresence initial={false}>
          {pathOpen && (
            <motion.div
              id="listen-path-steps"
              className={css.path}
              initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={reduce ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: reduce ? 0.15 : 0.36, ease: EASE_OUT }}
            >
              <div className={css.pathInner}>
                <ListenPath steps={d.steps} mastery={d.mastery} plan={d.plan} onboarded={onboarded} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      }
    >
      <div className={css.grid20} role="img" aria-label={`소리 ${n}개. ${label}`}>
        {d.sounds.map((s) => <i key={s.id} data-s={s.state}>{s.label}</i>)}
      </div>
      <p className={css.caption}>{stat}</p>
      {d.plan.hearing && (
        <p className={css.note}>
          <Info size={18} aria-hidden className={css.noteIcon} />
          <span>
            {emphasis.length > 0 ? <>내 청력도에 맞춰 ‘{emphasis.join(', ')}’를 먼저 넣었어요. </> : <>내 청력도에 맞춰 순서를 바꿨어요. </>}
            앱의 예상이고, 청력검사가 아니에요.
          </span>
        </p>
      )}
    </Room>
  );
}

/** One mouth photo (dev renders only; see lips/photos.ts). No photo or a failed load: the letter, big, on a tint tile. */
function Mouth({ jamo }: { jamo: string }) {
  const key = lipsKeyFor(jamo);
  const src = key ? lipsPhoto(key) : null;
  const [failed, setFailed] = useState(false);
  const lesson = lessonOfJamo(jamo);
  const photo = !!src && !failed;
  return (
    <Link to={`/practice/lips/${lesson.id}`} className={css.mouth} data-photo={photo || undefined} viewTransition>
      {photo
        ? <><img src={src} alt="" onError={() => setFailed(true)} decoding="async" loading="lazy" /><b className={css.chip}>{jamo}</b></>
        : <b className={css.bigJamo}>{jamo}</b>}
      <span className="visually-hidden"> 입모양 보기</span>
    </Link>
  );
}

function LipsRoom({ d }: { d: Data }) {
  const total = LIP_LESSONS.length;
  const status = d.lipsFamiliar > 0
    ? <><em className="num">{d.lipsFamiliar}</em><span className="num">/{total}</span> 익숙해짐</>
    : <><em className="num">{d.lipsSeen}</em><span className="num">/{total}</span> 수업 봤어요</>;
  return (
    <Room
      id="room-lips"
      // 사장님(2026-12-09): "독화 기능이 사라진거임" — 기능 이름을 당사자가 아는 말 그대로 쓴다
      name="독화"
      i={2}
      head={<HeadLink to="/practice/lips" label="독화 수업 전체">{status}</HeadLink>}
      stat={<>입모양 읽기 {status}, 다음은 {d.lipsNext.title}</>}
      cta={{ to: `/practice/lips/${d.lipsNext.id}`, label: d.lipsSeen > 0 ? '이어서 보기' : '보기 시작' }}
    >
      <div className={css.mouths}>
        {MOUTHS.map((j) => <Mouth key={j} jamo={j} />)}
        <Link to="/practice/lips" className={css.moreMouths} viewTransition>
          <span>수업 <b className="num">{total}</b>개</span>
          <span>모두 보기</span>
        </Link>
      </div>
    </Room>
  );
}

/**
 * A drawing of what the 말하기 instruments show (components/practice/Voice PitchPlot): the model's pitch as a soft band
 * and my voice as a line inside it. Not live data — the app keeps no recording or speak history.
 */
function VoiceSketch() {
  return (
    <div className={css.voice} role="img" aria-label="목표 높낮이 띠 안에 내 목소리 선을 겹쳐 보여 줘요">
      <svg viewBox="0 0 780 150" preserveAspectRatio="none" aria-hidden>
        <path className={css.band} d="M0 86 C90 82 160 52 250 50 S380 72 450 64 S610 32 780 38 L780 82 C610 76 520 108 450 104 S340 90 250 94 S90 122 0 126 Z" />
        <path className={css.line} d="M18 104 C90 100 160 72 250 70 S378 84 450 82 S590 54 676 58" vectorEffect="non-scaling-stroke" />
      </svg>
      <i className={css.dot} aria-hidden />
      <span className={css.legend} aria-hidden>
        <span><i data-k="band" />목표 높낮이</span>
        <span><i data-k="me" />내 목소리</span>
      </span>
    </div>
  );
}

function SpeakRoom() {
  const first = SPEAK_UNITS[0]!;
  return (
    <Room
      id="room-speak"
      name="말하기"
      i={3}
      head={<HeadLink to="/practice/speak" label="말하기 단원 전체">단원 <span className="num">{SPEAK_UNITS.length}</span>개</HeadLink>}
      stat={<>단원 <span className="num">{SPEAK_UNITS.length}</span>개, {first.title}부터</>}
      cta={{ to: `/practice/speak/${first.id}`, label: '말하기 시작' }}
    >
      <VoiceSketch />
    </Room>
  );
}

/** L0–L7 as quiet rows: the unit's name and where it stands now. */
function UnitsList() {
  const sessions = usePractice((s) => s.sessions);
  const built = useMemo(() => new Map(BUILT_UNITS.map((u) => [u, unitStatus(u, sessions)])), [sessions]);
  return (
    <section className={css.group} aria-labelledby="units-h">
      <h2 id="units-h" className={css.groupTitle}>듣기 단원</h2>
      <ul className={css.list} aria-label="듣기 단원">
        {UNITS.map((u) => {
          const b = isBuilt(u.id) ? built.get(u.id) : undefined;
          let value: string;
          if (b) {
            value = !b.open
              ? '녹음이 준비되면 열려요'
              : b.stepsOpen < b.steps
                ? `${b.stepsOpen}/${b.steps}단계 열림`
                : b.familiar > 0
                  ? `${b.familiar}/${b.steps}단계 익숙해짐`
                  : `${b.steps}단계`;
          } else {
            const on = coveredIn(u.id);
            value = on ? `${on}/${contrastsOf(u.id).length}짝 연습 중` : '준비 중';
          }
          return (
            <li key={u.id}>
              <Link to={`/practice/listen/${u.id}`} className={css.li} viewTransition>
                <span className={css.liTitle}>{u.title}</span>{' '}
                <span className={css.liValue}><span>{value}</span><Chev /></span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function PracticeHome() {
  const reduce = useCalm();
  const d = usePracticeData();
  const onboarded = useProfile((p) => p.onboarded);
  const { hash } = useLocation();
  const wantsPath = /^#(listen-path|step-)/.test(hash);
  // null = follow the address (#listen-path / #step-… open the path); a tap decides after that
  const [toggled, setToggled] = useState<boolean | null>(null);
  const pathOpen = toggled ?? wantsPath;

  useEffect(() => {
    if (!pathOpen || !wantsPath) return;
    const el = document.getElementById(decodeURIComponent(hash.slice(1)));
    el?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }, [pathOpen, wantsPath, hash, reduce]);

  return (
    <div className={css.page}>
      <div className={css.inner}>
        <motion.header className={css.head} {...enter(0, reduce)}>
          <h1 className={css.title}>연습</h1>
          <p className={css.sub}>내 귀와 눈에 맞춰 단계가 바뀌어요</p>
        </motion.header>
        <div className={css.rooms}>
          <ListenRoom d={d} onboarded={onboarded} pathOpen={pathOpen} setPathOpen={setToggled} />
          <LipsRoom d={d} />
          <SpeakRoom />
        </div>
        <Tools d={d} />
        <div className={css.more}>
          <UnitsList />
        </div>
      </div>
    </div>
  );
}
