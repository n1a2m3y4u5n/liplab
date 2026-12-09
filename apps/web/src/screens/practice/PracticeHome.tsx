import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowsCounterClockwise, CaretDown, CaretRight, ChartLineUp, Check, NotePencil, Play, Pause, Sparkle } from '@phosphor-icons/react';
import { TrackIcon } from '../../components/learn/TrackIcon';
import { useLipClock } from '../../components/lips/Stage';
import { Mover } from '../../components/lips/Mover';
import { useClockTracks } from '../../components/lips/Transport';
import { Row, Rows } from '../../components/ui/Row';
import { enter, useCalm } from '../../components/ui/useCalm';
import { HOSPITAL, LIP_LESSONS } from '../../data/curriculum';
import { PHONEMES } from '../../data/phonemes';
import { TRACK_IDS, useLearn, type Item, type Learn, type Level, type TrackId, type TrackView } from '../../learn/tracks';
import { LIP_CONTENT } from '../../lips/content';
import { reviewCards } from '../../session/review';
import { phonemeMastery, usePractice } from '../../state/practice';
import { SITUATIONS, lastFor, useRealLife } from '../../state/reallife';
import css from './PracticeHome.module.css';

/**
 * 학습 (결정 0018): 맨 위에서 학습 종류 넷(듣기·독화·말하기·상황 대화)을 고르고, 아래에 그 종류의 단계를 길로 놓는다.
 * 잠긴 단계는 없다. 내 수준에 맞는 단계와 수업에만 '추천'을 붙이고, 지금 단계는 펼쳐 둔다. 다른 단계도 눌러 펼친다.
 * 사장님 2026-12-09 "각 탭의 디자인이 너무 구려.. UI랑 UX 둘 다 고려되지 않음", "독화는 왜 그림만 남은거임 3D 모델은
 * 사라지고", "특히 모델을 캡처해놓은 것들이 너무 ㅈ구려": 두상 캡처 사진을 걷고, 독화 머리에는 실시간 3D 얼굴을 둔다.
 */

/* ── 학습 종류 고르기(탭) ───────────────────────────── */

function TrackTabs({ value, learn, onPick }: { value: TrackId; learn: Learn; onPick: (id: TrackId) => void }) {
  const move = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = TRACK_IDS[(i + d + TRACK_IDS.length) % TRACK_IDS.length]!;
    onPick(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <div className={css.tabsWrap}>
      <div className={css.tabs} role="tablist" aria-label="학습 종류">
        {TRACK_IDS.map((id, i) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={id === value}
            aria-controls="track-panel"
            tabIndex={id === value ? 0 : -1}
            className={css.tab}
            onClick={() => onPick(id)}
            onKeyDown={(e) => move(e, i)}
          >
            <TrackIcon id={id} size={30} />
            <span className={css.tabName}>{learn.tracks[id].name}</span>
            {id === learn.recommended && <i className={css.tabDot} aria-label="추천" />}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ── 종류 머리: 무엇을 하는지, 진도, 실제로 보이는 것 하나 ─────── */

/** 독화: 실시간 3D 얼굴(개발·데모) 또는 입술 선화가 다음 수업의 낱말을 말한다. 누르면 다시 */
function LiveMouth({ lessonId }: { lessonId: string }) {
  const word = LIP_CONTENT[lessonId]?.words[0] ?? '바다';
  const { clock, playing } = useLipClock('learn');
  const [track] = useClockTracks(clock, [word], 1);
  const play = () => {
    if (clock.t >= track!.duration - 0.01) clock.restart();
    else clock.toggle();
  };
  return (
    <figure className={css.live}>
      <div className={css.liveStage}>
        <Mover clock={clock} track={track!} label={`‘${word}’를 말하는 입`} onTap={play} size="fill" />
      </div>
      <figcaption className={css.liveCap}>
        <button type="button" className={css.livePlay} onClick={play} aria-label={playing ? '멈추기' : `‘${word}’ 입모양 보기`}>
          {playing ? <Pause size={18} weight="fill" aria-hidden /> : <Play size={18} weight="fill" aria-hidden />}
        </button>
        <span><span><b>‘{word}’</b>를 말하는 입</span><small>소리 없이 입모양만, 눌러서 다시 보기</small></span>
      </figcaption>
    </figure>
  );
}

/** 듣기: 소리 20개가 어디까지 왔는지(익숙해짐 · 연습 중 · 아직) */
function SoundMap() {
  const sessions = usePractice((s) => s.sessions);
  const m = phonemeMastery(sessions);
  const fam = PHONEMES.filter((p) => m[p.id]?.state === 'familiar').length;
  return (
    <div className={css.sounds}>
      <ul className={css.soundGrid} aria-label={`소리 ${PHONEMES.length}개 중 익숙해진 소리 ${fam}개`}>
        {PHONEMES.map((p) => <li key={p.id} data-s={m[p.id]?.state ?? 'new'}>{p.label}</li>)}
      </ul>
      <p className={css.soundKey} aria-hidden><i data-s="familiar" />익숙해짐 <i data-s="practicing" />연습 중 <i data-s="new" />아직</p>
    </div>
  );
}

function TrackHead({ t, learn }: { t: TrackView; learn: Learn }) {
  const pct = (n: number) => (t.total ? (n / t.total) * 100 : 0);
  const nextLesson = LIP_LESSONS.find((l) => t.next?.key.endsWith(`:${l.id}`)) ?? LIP_LESSONS[0]!;
  return (
    <section className={css.head} aria-labelledby="track-name">
      <div className={css.headTop}>
        <TrackIcon id={t.id} size={52} />
        <div className={css.headText}>
          <h2 id="track-name" className={css.headName}>
            {t.name}
            {t.id === learn.recommended && <span className={css.recPill}><Sparkle size={12} weight="fill" aria-hidden />오늘 추천</span>}
          </h2>
          <p className={css.headWhat}>{t.what}</p>
        </div>
      </div>
      <div className={css.prog}>
        <div className={css.progText}>
          <span>{t.levels.length}단계 중 <b>{t.at + 1}단계</b></span>
          <span>익숙해진 수업 <b className="num">{t.done}</b> / {t.total}{t.doing > 0 && <> · 연습 중 <b className="num">{t.doing}</b></>}</span>
        </div>
        <span className={css.progBar} aria-hidden>
          <i style={{ width: `${pct(t.done)}%` }} />
          <i data-p style={{ width: `${pct(t.doing)}%` }} />
        </span>
      </div>
      {t.id === 'lips' && <LiveMouth lessonId={nextLesson.id} />}
      {t.id === 'listen' && <SoundMap />}
      {t.id === 'talk' && (
        <p className={css.bubble}><span>병원에서 듣는 말</span>{HOSPITAL.phrases[0]!.text}</p>
      )}
      {t.id === 'speak' && <p className={css.note}>녹음은 저장하지 않고, 이 기기 밖으로 보내지 않아요. 점수는 참고 점수예요.</p>}
    </section>
  );
}

/* ── 단계 길 ─────────────────────────────────────────── */

function ItemRow({ item, next }: { item: Item; next: boolean }) {
  const body = (
    <>
      <span className={css.itemDot} data-state={item.state} aria-hidden>
        {item.state === 'done' && <Check size={14} weight="bold" />}
      </span>
      <span className={css.itemBody}>
        <span className={css.itemTitle}>
          {item.title}
          {item.tag && <span className={css.tag}><span className="visually-hidden">, 소리 </span>{item.tag}</span>}
        </span>
        {item.detail && <span className={css.itemDetail}>{item.detail}</span>}
      </span>
      <span className={css.itemState}>
        {next ? <b className={css.itemRec}>추천</b> : item.stateText}
      </span>
      {item.to && <CaretRight size={16} weight="bold" aria-hidden className={css.chev} />}
    </>
  );
  return (
    <li>
      {item.to
        ? <Link to={item.to} className={css.item} data-next={next || undefined} viewTransition>{body}</Link>
        : <div className={css.item} data-off>{body}</div>}
    </li>
  );
}

function LevelRow({ level, index, t, open, onToggle }: { level: Level; index: number; t: TrackView; open: boolean; onToggle: () => void }) {
  const state = level.soon ? 'soon' : level.total > 0 && level.done === level.total ? 'done' : index === t.at ? 'current' : 'ahead';
  const id = `level-${t.id}-${level.n}`;
  return (
    <li className={css.level} data-state={state}>
      <span className={css.node} aria-hidden>{state === 'done' ? <Check size={16} weight="bold" /> : level.n}</span>
      <div className={css.levelCard} data-open={open || undefined}>
        <button type="button" className={css.levelHead} aria-expanded={open} aria-controls={id} onClick={onToggle}>
          <span className={css.levelText}>
            <span className={css.levelN}>{level.n}단계{state === 'done' && ' · 다 했어요'}</span>
            <span className={css.levelTitle}>{level.title}</span>
          </span>
          {index === t.at && !level.soon && <span className={css.levelRec}>추천</span>}
          <span className={css.levelCount}>{level.soon ? '곧 열려요' : level.total ? `${level.done}/${level.total}` : ''}</span>
          <CaretDown size={18} weight="bold" aria-hidden className={css.caret} />
        </button>
        {open && (
          <div id={id} className={css.levelBody}>
            <p className={css.levelWhat}>{level.what}</p>
            <ul className={css.items}>
              {level.items.map((it) => <ItemRow key={it.key} item={it} next={it.key === t.next?.key} />)}
            </ul>
          </div>
        )}
      </div>
    </li>
  );
}

function Path({ t }: { t: TrackView }) {
  const [open, setOpen] = useState<Set<number>>(() => new Set([t.at]));
  // 종류를 바꾸면 그 종류의 지금 단계만 펼친다
  useEffect(() => setOpen(new Set([t.at])), [t.id, t.at]);
  const toggle = (i: number) => setOpen((s) => {
    const n = new Set(s);
    if (n.has(i)) n.delete(i);
    else n.add(i);
    return n;
  });
  return (
    <section className={css.pathWrap} aria-labelledby="path-h">
      <h2 id="path-h" className={css.groupTitle}>단계</h2>
      <ol className={css.path}>
        {t.levels.map((l, i) => <LevelRow key={l.n} level={l} index={i} t={t} open={open.has(i)} onToggle={() => toggle(i)} />)}
      </ol>
    </section>
  );
}

/* ── 함께 쓰는 도구 ──────────────────────────────────── */

function Tools() {
  const sessions = usePractice((s) => s.sessions);
  const entries = useRealLife((s) => s.entries);
  const last = lastFor(entries);
  const { cards, due } = useMemo(() => {
    const all = reviewCards(sessions);
    const now = Date.now();
    return { cards: all.length, due: all.filter((c) => c.card.due <= now).length };
  }, [sessions]);
  return (
    <section className={css.tools} aria-labelledby="tools-h">
      <h2 id="tools-h" className={css.groupTitle}>함께 쓰는 도구</h2>
      <Rows>
        <Row
          to="/practice/review"
          icon={<ArrowsCounterClockwise size={22} weight="bold" aria-hidden />}
          tone="purple"
          title="다시 볼 짝"
          description={cards === 0 ? '틀린 짝이 생기면 여기 모여요' : due > 0 ? `오늘 볼 짝 ${due}개` : `모은 짝 ${cards}개, 오늘은 쉬어요`}
        />
        <Row
          to="/reallife"
          icon={<NotePencil size={22} weight="fill" aria-hidden />}
          tone="orange"
          title="실생활 체크"
          description={last ? `${SITUATIONS[last.situation].label}, 지난번 ${last.rating}/5` : '앱 밖에서 어땠는지 1분 기록'}
        />
        <Row to="/records" icon={<ChartLineUp size={22} weight="bold" aria-hidden />} tone="blue" title="내 기록" description="소리마다 맞힌 기록과 지난 연습" />
      </Rows>
    </section>
  );
}

export function PracticeHome() {
  const reduce = useCalm();
  const learn = useLearn();
  const [params, setParams] = useSearchParams();
  const asked = params.get('track');
  const id: TrackId = (TRACK_IDS as string[]).includes(asked ?? '') ? (asked as TrackId) : learn.recommended;
  const t = learn.tracks[id];
  const pick = (v: TrackId) => setParams({ track: v }, { replace: true, preventScrollReset: true });
  return (
    <div className={`${css.page} hub`} data-grey>
      <motion.header className={css.top} {...enter(0, reduce)}>
        <h1 className={css.title}>학습</h1>
        <p className={css.lead}>내 수준에 맞는 자리에 ‘추천’을 붙였어요. 다른 종류, 다른 단계도 언제든 골라요.</p>
      </motion.header>
      <TrackTabs value={id} learn={learn} onPick={pick} />
      <motion.div key={id} id="track-panel" role="tabpanel" aria-labelledby={`tab-${id}`} className={css.panel} {...enter(1, reduce)}>
        <TrackHead t={t} learn={learn} />
        <Path t={t} />
        <Tools />
      </motion.div>
    </div>
  );
}
