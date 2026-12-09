import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { CaretRight } from '../../components/icons/lite';
import { useRecords } from '../../components/records/useRecords';
import { Segmented } from '../../components/ui/Segmented';
import { enter, useCalm } from '../../components/ui/useCalm';
import { PHONEMES } from '../../data/phonemes';
import { familiarPairs, optionsSpan, pairMastery } from '../../learn/pairs';
import { fmtDay, fromIso } from '../../lib/dates';
import { pctOf } from '../../lib/stats';
import { useAuth } from '../../state/auth';
import { byDateDesc, useEarNotes, type NoteKind } from '../../state/notes';
import type { PhonemeMastery } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { settingsStore, useSettings, type Settings } from '../../state/settings';
import { isCI } from '../../components/onboarding/labels';
import { linkCountsFor, sharingStore } from '../../state/sharing';
import { useSyncStatus } from '../../state/sync';
import { MiniMap, Tile } from '../records/Tile';
import tile from '../records/Tile.module.css';
import { WeekBars } from '../records/WeekBars';
import { VOICE_SENTENCES, daysSince, profileTags } from './data';
import { useMe, useVoiceSessions } from './meStore';
import css from './MeHome.module.css';

type State = PhonemeMastery['state'];
const STATE_WORD: Record<State, string> = { familiar: '익숙해요', practicing: '연습 중', new: '아직' };
const ORDER: Record<State, number> = { familiar: 0, practicing: 1, new: 2 };
const NOTE_KIND: Record<NoteKind, string> = { situation: '상황', fatigue: '피로', mapping: '조절', device: '기기' };
/** 글자 크기 네 칸(보기 설정과 같은 값) */
const SCALES: Settings['textScale'][] = [1, 1.125, 1.25, 1.5];
/** 괄호 안은 한 덩어리로(휴대폰에서 '(고음' / '+3)'으로 갈라졌다) */
const keepParens = (t: string) => t.replace(/\(([^)]*)\)/g, (m) => m.replace(/ /g, '\u00a0'));
/** a sound check is suggested again after this many days */
const CHECK_CYCLE = 28;
/** 가족 목소리 타일의 소리 모양: 짧은 말 한 마디의 크기 흐름(높낮이 %) */
const WAVE = [18, 34, 58, 82, 64, 40, 72, 96, 78, 52, 30, 46, 66, 44, 24, 14];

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
 * 나 탭(결정 0020): 흰 바탕, 제목 '나'(다른 탭 h1과 같은 높이, 휴대폰 로고 없음). 이름 한 줄, 글자 크기 한 줄,
 * '지금까지' 숫자 셋(연습한 날, 익숙한 짝, 보기 수 2→3)과 처음에 바로 맞힌 % 한 줄 → 기능 타일(색 면에 실제 재료: 내 소리 지도 20칸,
 * 실제 숫자가 든 미니 보고서, 가족 목소리의 소리 모양, 내 귀 노트 첫 줄) → 이번 주 막대(연습 기록으로) → 설정 한 줄 목록.
 * PC(1200 이상)는 두 단: 왼쪽은 나·숫자·타일·목록, 오른쪽은 소리 지도 20칸과 이번 주 막대. 두 단 높이를 맞춘다.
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
  const wk = rec.cal.weeks[rec.cal.weeks.length - 1]!;
  const first = pctOf(t.firstCorrect, t.items);
  // 대표 숫자: 늘어나는 것(익숙한 짝, 고르는 보기 수). 처음에 바로 맞힌 %는 80% 근처에 머물게 맞춰져 작게 둔다(언어재활사 3차 채점)
  const pairs = useMemo(() => familiarPairs(pairMastery(rec.sessions)), [rec.sessions]);
  const span = useMemo(() => optionsSpan(rec.sessions), [rec.sessions]);
  const grew = span !== null && span.to > span.from;
  const lastNote = useMemo(() => [...notes].sort(byDateDesc)[0], [notes]);
  const owner = p.label?.trim() || null;

  // real values only: what this device knows
  const checkDays = p.check.doneAt ? daysSince(p.check.doneAt) : null;
  const checkValue = checkDays === null ? '아직 안 했어요' : checkDays >= CHECK_CYCLE ? '다시 해 볼 때' : checkDays === 0 ? '오늘' : `${checkDays}일 전`;
  const voiceValue = voices.length ? `가족 ${voices.length}명` : me.invites.length ? `초대 ${me.invites.length}명` : null;
  // what the last visit to 연결 saw; nothing until this device has asked the server (never a guessed '없음')
  const linkValue = !signedIn ? '가입하면 써요' : !links ? undefined : links.pending ? `요청 ${links.pending}건` : links.active ? `${links.active}명과 연결` : '연결 없음';
  const syncValue = !signedIn ? '이 기기에만' : sync.pending ? `${sync.pending}개 대기` : '백업됨';

  // 보이는 글이 곧 이름(aria-label을 따로 두지 않는다, WCAG 2.5.3)
  const week = (
    <Link to="/records" className={css.week} viewTransition>
      <span className={css.weekHead}>
        <b className={css.h2}>연습 기록</b>
        <span className={css.weekVal}>이번 주 <b className="num">{wk.practiced}</b>일, <b className="num">{wk.minutes}</b>분</span>
        <CaretRight size={18} weight="bold" aria-hidden className={css.chev} />
      </span>
      <span className={css.weekPlot}>
        <WeekBars days={wk.days} todayIdx={rec.cal.todayIdx} dailyGoal={p.minutes} hidden compact />
      </span>
      <span className={css.goalKey}><i aria-hidden />하루 목표 {p.minutes}분</span>
    </Link>
  );

  return (
    <div className={`${css.page} hub`}>
      <h1 className={css.title}>나</h1>

      <div className={css.grid}>
        <div className={css.main}>
          <motion.section className={`${css.card} ${css.o1}`} aria-labelledby="me-sum" {...enter(0, calm)}>
            <Who />
            <TextSize />
            <div className={css.sum}>
              <h2 id="me-sum" className={css.h2}>지금까지</h2>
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
              {first !== null && (
                <p className={css.firstLine}>처음에 바로 맞힘 <b className="num">{first}%</b>, 80% 안팎이면 알맞아요</p>
              )}
            </div>
          </motion.section>

          <motion.ul className={`${css.tiles} ${css.o2}`} aria-label="내 기록과 도구" {...enter(1, calm)}>
            <li className={css.mapTile}>
              <Tile to="/records/map" name="내 소리 지도" tone="lilac" label={`내 소리 지도, 소리 ${total}개 중 ${t.familiar}개 익숙해요`}>
                <span className={tile.big}>{t.familiar}<small>/{total} 익숙해요</small></span>
                <MiniMap stateOf={stateOf} letters />
              </Tile>
            </li>
            <li>
              <Tile to="/records/report" name="병원에 보여 줄 보고서" tone="sky" label="병원에 보여 줄 보고서, 연습 기록 한 장">
                <span className={css.paper}>
                  <span className={css.paperHead}>{owner ? `${owner} 님` : '듣기'} 연습 기록</span>
                  {t.sessions ? (
                    <span className={css.paperNums}>
                      <span><b className="num">{t.days}</b>일</span>
                      <span><b className="num">{t.minutes}</b>분</span>
                    </span>
                  ) : <span className={css.paperNone}>아직 연습 전</span>}
                  <span className={css.paperBar}><i style={{ width: `${(t.familiar / total) * 100}%` }} /></span>
                  <span className={css.paperLines}><i /><i /></span>
                </span>
              </Tile>
            </li>
            <li>
              <Tile to="/me/family" name="가족 목소리로 연습" tone="peach" label={`가족 목소리로 연습${voiceValue ? `, ${voiceValue}` : ''}`}>
                <span className={css.bubble}>{VOICE_SENTENCES[0]}</span>
                <span className={css.wave}>{WAVE.map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</span>
                {voiceValue && <span className={tile.chip}>{voiceValue}</span>}
              </Tile>
            </li>
            <li>
              <Tile to="/records/notes" name="내 귀 노트" tone="mint" label={notes.length ? `내 귀 노트, 노트 ${notes.length}개, 마지막 노트 ${lastNote!.title}` : '내 귀 노트, 첫 노트 쓰기'}>
                {lastNote ? (
                  <span className={css.note}>
                    {/* 인공와우 사용자에게는 '조절' 대신 늘 쓰는 말 '맵핑'(귀 노트와 같은 이름) */}
                    {/* 날짜는 '12월 1일'(점 찍은 '12.01'은 못 읽었다, 시니어 3차 채점) */}
                    <span className={css.noteTop}><span className="num">{fmtDay(fromIso(lastNote.date))}</span> {lastNote.kind === 'mapping' && isCI(p.device) ? '맵핑' : NOTE_KIND[lastNote.kind]}</span>
                    <b className={css.noteTitle}>{keepParens(lastNote.title)}</b>
                  </span>
                ) : (
                  <span className={css.note} data-empty>
                    <span className={css.noteTop}>첫 노트</span>
                    <b className={css.noteTitle}>들린 곳, 피곤한 날을 한 줄로</b>
                  </span>
                )}
                {notes.length > 1 && <span className={tile.chip}>노트 {notes.length}개</span>}
              </Tile>
            </li>
          </motion.ul>

          {/* 휴대폰은 이번 주를 타일 다음에 둔다. 보이는 순서와 읽는 순서가 같도록 같은 판을 이 자리에 한 번 더 그리고,
              PC에서는 오른쪽 칸의 것만 보인다(접근성 검토 2026-12-09: CSS order로 옮겨 포커스가 맨 끝에 갔다, WCAG 1.3.2·2.4.3) */}
          <motion.div className={`${css.weekWrap} ${css.weekMain}`} {...enter(2, calm)}>{week}</motion.div>

          <motion.ul className={`${css.list} ${css.o4}`} aria-label="듣기와 보기" {...enter(3, calm)}>
            <Item to="/check/0" title={checkDays === null ? '소리 체크 하기' : '소리 체크 다시 하기'} meta={checkValue} />
            {/* 쉬운 이름(시니어 3차 채점). '소리 체크'는 '검사'로 바꾸지 않는다: 청력검사가 아니라고 늘 말해 온 기능이다 */}
            <Item to="/me/settings" title="글씨 크기·화면" />
          </motion.ul>

          <motion.ul className={`${css.list} ${css.o5}`} aria-label="계정과 앱" {...enter(4, calm)}>
            <Item to="/me/links" title="선생님·보호자 연결" meta={linkValue} />
            <Item to="/me/account" title="가입·기록 옮기기" meta={syncValue} />
            <Item to="/me/plan" title="요금" meta="지금은 무료" />
            <Item to="/me/privacy" title="내 기록 받기·지우기" />
            <Item to="/me/licenses" title="만든 데 쓴 프로그램" />
          </motion.ul>
        </div>

        <div className={css.side}>
          <motion.section className={css.map} aria-labelledby="me-map" {...enter(1, calm)}>
            <div className={css.mapHead}>
              <h2 id="me-map" className={css.h2}>내 소리 지도</h2>
              <Link to="/records/map" className={css.mapAll} viewTransition>
                <span>익숙해요 <b className="num">{t.familiar}</b>/{total}</span>
                <CaretRight size={16} weight="bold" aria-hidden />
              </Link>
            </div>
            <ul className={css.sounds}>
              {order.map((ph) => {
                const s = stateOf(ph.id);
                return (
                  <li key={ph.id}>
                    <Link to={`/records/map?s=${ph.id}`} className={css.sound} data-s={s} aria-label={`${ph.label}, ${STATE_WORD[s]}`} viewTransition>
                      {ph.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <ul className={css.legend} aria-hidden>
              <li><i data-s="familiar" />익숙해요</li>
              <li><i data-s="practicing" />연습 중</li>
              <li><i data-s="new" />아직</li>
            </ul>
          </motion.section>

          <motion.div className={`${css.weekWrap} ${css.weekSide}`} {...enter(2, calm)}>{week}</motion.div>
        </div>
      </div>
    </div>
  );
}
