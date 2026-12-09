import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { CaretRight } from '../../components/icons/lite';
import { enter, EASE_OUT, useCalm } from '../../components/ui/useCalm';
import { PHONEMES } from '../../data/phonemes';
import { pctOf } from '../../lib/stats';
import { BAND_NAME, estimateBand, useProfile } from '../../state/profile';
import { useAuth } from '../../state/auth';
import { useSyncStatus } from '../../state/sync';
import { phonemeMastery, usePractice, type PhonemeMastery } from '../../state/practice';
import { totals } from '../../state/records';
import { useEarNotes } from '../../state/notes';
import { linkCountsFor, sharingStore } from '../../state/sharing';
import { daysSince, profileTags } from './data';
import { useMe, useVoiceSessions } from './meStore';
import css from './MeHome.module.css';

type State = PhonemeMastery['state'];
const STATE_WORD: Record<State, string> = { familiar: '익숙해짐', practicing: '연습 중', new: '아직' };
const ORDER: Record<State, number> = { familiar: 0, practicing: 1, new: 2 };
/** a sound check is suggested again after this many days */
const CHECK_CYCLE = 28;

function localBytes(): number {
  let n = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith('liplab.')) n += k.length + (localStorage.getItem(k)?.length ?? 0);
    }
  } catch { /* private mode */ }
  return n * 2; // UTF-16
}

/** One hairline row: title, a short real value, chevron. */
function Item({ to, title, meta, className }: { to: string; title: string; meta?: ReactNode; className?: string }) {
  return (
    <li className={className}>
      <Link to={to} className={css.item} viewTransition>
        <span className={css.itemTitle}>{title}</span>
        {meta !== undefined && meta !== null && <span className={css.itemMeta}>{meta}</span>}
        <CaretRight size={18} weight="bold" aria-hidden className={css.chev} />
      </Link>
    </li>
  );
}

/**
 * 나 탭의 기능 넷(사장님 2026-12-09 "아 이 서비스에는 이런 기능이 있구나"): 소리 지도, 보고서, 가족 목소리, 귀 노트를
 * 같은 크기의 칸으로. 칸마다 그 기능이 보여 주는 것을 작게 그린다(지도는 내 실제 20칸, 노트는 내 마지막 노트 제목).
 */
type Tool = { to: string; name: string; text: string; fig: ReactNode; className?: string };
function Tools({ tools }: { tools: Tool[] }) {
  return (
    <ul className={css.tools} aria-label="내 기록과 도구">
      {tools.map((t) => (
        <li key={t.to} className={t.className}>
          <Link to={t.to} className={css.tool} viewTransition>
            <span className={css.toolFig} aria-hidden>{t.fig}</span>
            <span className={css.toolName}>{t.name}</span>
            <span className={css.toolText}>{t.text}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Who: the initial in a violet circle, the name, two short tags. The whole row opens the profile. */
function Who() {
  const p = useProfile((s) => s);
  const name = p.label?.trim() || '나';
  const initial = name[0] ?? '나';
  const tags = profileTags(p);
  return (
    <Link to={p.onboarded ? '/me/profile' : '/welcome'} className={css.who} aria-label={p.onboarded ? `${name}, 듣기 프로필 고치기` : '내 듣기 프로필 3분 만들기'}>
      <span className={css.avatar} aria-hidden>{initial}</span>
      <span className={css.whoText}>
        <b className={css.name}>{name}</b>
        {p.onboarded ? (
          tags.length > 0 && <span className={css.tags}>{tags.map((t) => <span key={t}>{t}</span>)}</span>
        ) : (
          <span className={css.make}>내 듣기 프로필 3분 만들기</span>
        )}
      </span>
      <CaretRight size={18} weight="bold" aria-hidden className={css.whoChev} />
    </Link>
  );
}

export function MeHome() {
  const calm = useCalm();
  const p = useProfile((s) => s);
  const sessions = usePractice((s) => s.sessions);
  const notes = useEarNotes((s) => s.notes);
  const me = useMe((s) => s);
  const voices = useVoiceSessions();
  const { signedIn, learnerId } = useAuth();
  const sync = useSyncStatus();
  sharingStore.use((s) => s.counts); // re-render when 연결 refreshes the counts
  const links = linkCountsFor(learnerId);

  const { mastery, t } = useMemo(() => ({ mastery: phonemeMastery(sessions), t: totals(sessions) }), [sessions]);
  const stateOf = (id: string): State => mastery[id]?.state ?? 'new';
  const count = { familiar: 0, practicing: 0, new: 0 };
  for (const ph of PHONEMES) count[stateOf(ph.id)]++;
  const total = PHONEMES.length;
  // the map panel reads like the meter: familiar first, then practising, then the rest, low sounds first in each
  const tiles = [...PHONEMES].sort((a, b) => ORDER[stateOf(a.id)] - ORDER[stateOf(b.id)] || a.hz - b.hz);
  const firstPct = pctOf(t.firstCorrect, t.items);

  // real values only: what this device knows
  const band = p.onboarded ? (p.band ?? estimateBand(p)) : null;
  const checkDays = p.check.doneAt ? daysSince(p.check.doneAt) : null;
  const checkValue = checkDays === null ? '아직 안 했어요' : checkDays >= CHECK_CYCLE ? '다시 해 볼 때' : checkDays === 0 ? '오늘' : `${checkDays}일 전`;
  const voiceValue = voices.length ? `${voices.length}명` : me.invites.length ? `초대 ${me.invites.length}명` : '아직 없음';
  // what the last visit to 연결 saw; nothing until this device has asked the server (never a guessed '없음')
  const linkValue = !signedIn ? '로그인 필요' : !links ? undefined : links.pending ? `요청 ${links.pending}건` : links.active ? `${links.active}명과 연결` : '연결 없음';
  const syncValue = !signedIn ? '이 기기에만' : sync.pending ? `${sync.pending}개 대기` : '백업됨';
  const kb = (localBytes() / 1024).toFixed(1);

  const grow = (pct: number, delay: number) =>
    calm ? { style: { width: `${pct}%` } } : { initial: { width: 0 }, animate: { width: `${pct}%` }, transition: { delay, duration: 0.7, ease: EASE_OUT } };

  return (
    <div className={css.page}>
      <h1 className="visually-hidden">나</h1>
      <div className={css.grid}>
        <div className={css.main}>
          <motion.div {...enter(0, calm)}><Who /></motion.div>

          <motion.section className={css.big} aria-labelledby="me-big" {...enter(1, calm)}>
            <h2 id="me-big" className={css.bigLabel}>익숙해진 소리</h2>
            <p className={css.num}>
              <span aria-hidden>{count.familiar}<small>/ {total}</small></span>
              <span className="visually-hidden">{total}개 중 {count.familiar}개</span>
            </p>
            <div className={css.meter} aria-hidden>
              {count.familiar > 0 && <motion.b {...grow((count.familiar / total) * 100, 0.15)} />}
              {count.practicing > 0 && <motion.b data-s="practicing" {...grow((count.practicing / total) * 100, 0.3)} />}
            </div>
            <ul className={css.legend}>
              <li><i data-s="familiar" aria-hidden />익숙해짐 <span className="num">{count.familiar}</span></li>
              <li><i data-s="practicing" aria-hidden />연습 중 <span className="num">{count.practicing}</span></li>
              <li><i data-s="new" aria-hidden />아직 <span className="num">{count.new}</span></li>
            </ul>
            {sessions.length === 0 && <p className={css.hint}>듣기 연습을 마치면 들은 소리부터 채워져요.</p>}
          </motion.section>

          <motion.dl className={css.stats} {...enter(2, calm)}>
            <div><dt>연습한 날</dt><dd><span className="num">{t.days}</span><small>일</small></dd></div>
            <div><dt>연습 시간</dt><dd><span className="num">{t.minutes}</span><small>분</small></dd></div>
            <div><dt>첫 시도 정답</dt><dd>{firstPct === null ? <span className={css.none}>아직</span> : <><span className="num">{firstPct}</span><small>%</small></>}</dd></div>
          </motion.dl>

          <motion.div {...enter(3, calm)}>
            <Tools
              tools={[
                {
                  to: '/records/map',
                  name: '내 소리 지도',
                  text: '소리 20개가 어디까지 왔는지',
                  className: css.mapTool,
                  fig: <span className={css.miniMap}>{tiles.map((ph) => <i key={ph.id} data-s={stateOf(ph.id)} />)}</span>,
                },
                {
                  to: '/records/report',
                  name: '병원에 보여 줄 보고서',
                  text: '연습 기록을 한 장으로, PDF 저장',
                  fig: (
                    <span className={css.page1}>
                      <b />
                      <i style={{ width: '70%' }} />
                      <i style={{ width: '52%' }} />
                      <span className={css.page1Bar}><em style={{ width: `${(count.familiar / total) * 100}%` }} /></span>
                      <i style={{ width: '60%' }} />
                    </span>
                  ),
                },
                {
                  to: '/me/family',
                  name: '가족 목소리로 연습',
                  text: voices.length ? `가족 ${voiceValue}의 목소리로 들어요` : me.invites.length ? `${voiceValue}, 녹음을 기다려요` : '가족이 읽어 준 낱말로 듣기 연습',
                  fig: <span className={css.wave}>{[10, 22, 34, 18, 40, 26, 14, 30, 20, 8].map((h, i) => <i key={i} style={{ height: h }} />)}</span>,
                },
                {
                  to: '/records/notes',
                  name: '내 귀 노트',
                  text: notes.length ? `노트 ${notes.length}개` : '기기 설정, 들린 곳, 피곤한 날을 적어요',
                  fig: notes.length
                    ? <span className={css.note}>{notes[notes.length - 1]!.title}</span>
                    : <span className={css.noteEmpty}><i /><i /><i /></span>,
                },
              ]}
            />
          </motion.div>

          <motion.ul className={css.list} aria-label="내 기록" {...enter(3, calm)}>
            <Item to="/records" title="연습 기록" meta={sessions.length ? `${sessions.length}번` : undefined} />
            <Item to="/me/settings" title="설정" />
          </motion.ul>

          <motion.ul className={`${css.list} ${css.quiet}`} aria-label="계정과 앱" {...enter(4, calm)}>
            {band !== null && <Item to="/me/profile" title="연습 시작점" meta={BAND_NAME[band]} />}
            <Item to="/check/0" title="소리 체크 다시 하기" meta={checkValue} />
            <Item to="/me/links" title="선생님·보호자 연결" meta={linkValue} />
            <Item to="/me/account" title="계정과 백업" meta={syncValue} />
            <Item to="/me/plan" title="플랜" meta="베타 동안 무료" />
            <Item to="/me/privacy" title="내 데이터" meta={<>이 기기 <span className="num">{kb}KB</span></>} />
            <Item to="/me/licenses" title="오픈소스 고지" />
          </motion.ul>
        </div>

        <motion.section className={css.map} aria-labelledby="me-map" {...enter(2, calm)}>
          <div className={css.mapHead}>
            <h2 id="me-map">내 소리 지도</h2>
            <span>소리를 누르면 자세히 봐요</span>
          </div>
          <ul className={css.tiles}>
            {tiles.map((ph) => {
              const s = stateOf(ph.id);
              return (
                <li key={ph.id}>
                  <Link to={`/records/map?s=${ph.id}`} className={css.tile} data-s={s} aria-label={`${ph.label}, ${STATE_WORD[s]}`} viewTransition>
                    {ph.label}
                  </Link>
                </li>
              );
            })}
          </ul>
          <ul className={css.legend} aria-hidden>
            <li><i data-s="familiar" />익숙해짐</li>
            <li><i data-s="practicing" data-ring />연습 중</li>
            <li><i data-s="tile" />아직</li>
          </ul>
        </motion.section>
      </div>
    </div>
  );
}
