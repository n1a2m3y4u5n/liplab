import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowRight, CaretDown } from '@phosphor-icons/react';
import { CaretRight } from '../../components/icons/lite';
import { useRecords } from '../../components/records/useRecords';
import { Line, Lines } from '../../components/ui/Lines';
import { enter, useCalm } from '../../components/ui/useCalm';
import { PHONEMES } from '../../data/phonemes';
import { TRACK_IDS, type Item, type Level, type TrackId, type TrackView } from '../../learn/tracks';
import { fmtDot } from '../../lib/dates';
import { SAY_PAIRS } from '../../lips/say';
import { NOT_CARE } from '../../listen/notice';
import { reviewCards } from '../../session/review';
import { usePractice } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { MASTERY_RULE } from '../../state/records';
import { useConcept } from '../today/data';
import { TrackLive } from '../today/live';
import css from './PracticeHome.module.css';

/**
 * 학습(디자인 v5, 결정 0023): 위쪽 한 줄 종류 고르기(듣기·독화·말하기·상황 대화) → 고른 종류의 지금 수업
 * (제목 → 까닭 한 줄 → 회색 재료 판 하나 → 주 단추 하나) → 줄 목록(단계 사다리·도구).
 * 파스텔 판, 지도 안의 상자·가짜 미니 그림, 추천 알약 배지, 도구 색 타일, DOM 측정 자리바꿈을 걷어 냈다.
 * PC(1024px 이상)는 본보기 '오늘'과 같은 두 칸(1.25fr : 1fr): 왼쪽 재료 판(sticky), 오른쪽 주 단추와 줄 목록.
 */

/* ── 종류 고르기(한 줄) ─────────────────────────────── */

function TrackTabs({ value, rec, names, onPick }: { value: TrackId; rec: TrackId; names: Record<TrackId, string>; onPick: (id: TrackId) => void }) {
  const move = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = TRACK_IDS[(i + d + TRACK_IDS.length) % TRACK_IDS.length]!;
    onPick(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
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
          {names[id]}
          {id === rec && <span className="visually-hidden">, 추천</span>}
        </button>
      ))}
    </div>
  );
}

/* ── 단계 사다리와 수업 줄(Lines 문법) ─────────────── */

const pctOf = (x: number) => Math.round(x * 100);

/** 펼친 듣기 단계에서 첫 시도가 가장 낮은 짝과 기준 */
function lowLine(level: Level): string | null {
  const lows = level.items.filter((i) => i.low && i.state !== 'done').map((i) => i.low!);
  const low = lows.sort((a, b) => a.acc - b.acc)[0];
  return low ? `가장 낮은 짝 ${low.label} ${pctOf(low.acc)}% · 기준 ${pctOf(MASTERY_RULE.threshold)}%` : null;
}

function ItemRow({ item, next }: { item: Item; next: boolean }) {
  const word = item.value ?? (item.state === 'soon' ? item.stateText : '');
  const body = (
    <>
      <span className={css.itemTitle}>
        <span>{item.title}</span>
        {item.tag && <span className={css.tag}><span className="visually-hidden">, 소리 </span>{item.tag}</span>}
        {next && item.detail && <span className="visually-hidden">, {item.detail}</span>}
      </span>
      {(word || next) && (
        <span className={css.itemMeta}>
          {word ? (
            <span className={css.itemVal} data-state={item.state}>
              <span className="visually-hidden">, </span>
              {word}
            </span>
          ) : (
            <span className="visually-hidden">, {item.stateText}</span>
          )}
          {next && (
            <span className={css.itemRec}>
              {word ? <><span aria-hidden> · </span><span className="visually-hidden">, </span></> : <span className="visually-hidden">, </span>}
              추천
            </span>
          )}
        </span>
      )}
      {!word && !next && <span className="visually-hidden">, {item.stateText}</span>}
      {item.to && <CaretRight size={18} weight="bold" aria-hidden className={css.chev} />}
    </>
  );
  return (
    <li>
      {item.to ? (
        <Link to={item.to} className={css.item} data-next={next || undefined} viewTransition>
          {body}
        </Link>
      ) : (
        <div className={css.item} data-off>
          {body}
        </div>
      )}
    </li>
  );
}

function LevelRow({ level, index, t, open, onToggle }: { level: Level; index: number; t: TrackView; open: boolean; onToggle: () => void }) {
  const state = level.soon ? 'soon' : level.total > 0 && level.done === level.total ? 'done' : index === t.at ? 'current' : 'ahead';
  const id = `level-${t.id}-${level.n}`;
  const low = lowLine(level);
  return (
    <li className={css.level} data-state={state} data-open={open || undefined}>
      <button type="button" className={css.levelHead} aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className={css.levelTitle}>
          <span className="num">{level.n}</span>단계 {level.title}
          {index === t.at && !level.soon && <span className="visually-hidden">, 추천</span>}
          {state === 'done' && <span className="visually-hidden">, 다 했어요</span>}
        </span>
        <span className={css.levelMeta} data-off={level.soon || undefined}>
          {level.soon ? '곧 열려요' : level.total ? <>{level.word} <span className="num">{level.done}/{level.total}</span></> : ''}
        </span>
        <CaretDown size={18} weight="bold" aria-hidden className={css.caret} />
      </button>
      {open && (
        <div id={id} className={css.levelBody}>
          {low && <p className={css.lowLine}>{low}</p>}
          <ul className={css.items}>
            {level.items.map((it) => <ItemRow key={it.key} item={it} next={it.key === t.next?.key} />)}
          </ul>
        </div>
      )}
    </li>
  );
}

/**
 * 처음 펼칠 단계: 지금 단계 하나. 단계가 셋뿐이고 수업이 적은 말하기·상황 대화는 지금 단계의 수업이 넷보다 적으면
 * 다음 단계도 펼친다. 듣기·독화는 하나만.
 */
function firstOpen(t: TrackView): Set<number> {
  if (t.id === 'listen' || t.id === 'lips') return new Set([t.at]);
  const open = new Set<number>();
  let items = 0;
  for (let i = t.at; i < t.levels.length && items < 4; i++) {
    if (t.levels[i]!.soon && open.size) break;
    open.add(i);
    items += t.levels[i]!.items.length;
  }
  return open;
}

function Path({ t }: { t: TrackView }) {
  const [open, setOpen] = useState<Set<number>>(() => firstOpen(t));
  const was = useRef(`${t.id}:${t.at}`);
  useEffect(() => {
    if (was.current === `${t.id}:${t.at}`) return;
    was.current = `${t.id}:${t.at}`;
    setOpen(firstOpen(t));
  }, [t]);
  const toggle = (i: number) => setOpen((s) => {
    const n = new Set(s);
    if (n.has(i)) n.delete(i);
    else n.add(i);
    return n;
  });
  return (
    <section className={css.sec} aria-labelledby="path-h">
      <h2 id="path-h" className={css.h2}>단계</h2>
      <ol className={css.path}>
        {t.levels.map((l, i) => <LevelRow key={l.n} level={l} index={i} t={t} open={open.has(i)} onToggle={() => toggle(i)} />)}
      </ol>
    </section>
  );
}

/* ── 도구(Lines/Line) ───────────────────────────────── */

function ListenTools() {
  const rec = useRecords();
  const sessions = usePractice((s) => s.sessions);
  const doneAt = useProfile((p) => p.check.doneAt);
  const { total, due } = useMemo(() => {
    const all = reviewCards(sessions);
    const now = Date.now();
    return { total: all.length, due: all.filter((c) => c.card.due <= now).length };
  }, [sessions]);
  const at = doneAt ? new Date(doneAt) : null;
  const days = at ? Math.floor((Date.now() - at.getTime()) / 86_400_000) : null;
  const checkMeta = !at
    ? '아직 안 했어요'
    : days !== null && days >= 28
      ? '다시 해 볼 때'
      : <><span className="num">{fmtDot(at)}</span>에 했어요</>;
  const reviewMeta = total === 0 ? '아직 없어요' : due > 0 ? <>오늘 <span className="num">{due}</span>개</> : '오늘은 쉬어요';
  return (
    <Lines title="도구" id="tools-h">
      <Line to="/records/map" title="내 소리 지도" meta={<><span className="num">{rec.totals.familiar}</span>/{PHONEMES.length} 익숙해요</>} />
      <Line to="/practice/review" title="다시 들을 짝" meta={reviewMeta} />
      <Line to="/check" title="잡음 속 숫자 듣기" meta={checkMeta} />
    </Lines>
  );
}

function LipsTools() {
  const [a, b] = SAY_PAIRS[0]!;
  return (
    <Lines title="도구" id="tools-h">
      <Line to="/practice/lips/say" title="아무 말 입모양" meta="직접 적고 보기" />
      <Line to={`/practice/lips/say?text=${encodeURIComponent(a)}&vs=${encodeURIComponent(b)}`} title="두 말 입모양 견주기" meta={`${a} · ${b}`} />
      <Line to="/practice/lips/round/shapes" title="멈춰서 입모양 견주기" meta="한 모양씩" />
    </Lines>
  );
}

function Tools({ id }: { id: TrackId }) {
  if (id === 'listen') return <ListenTools />;
  if (id === 'lips') return <LipsTools />;
  if (id === 'speak') {
    return (
      <Lines title="도구" id="tools-h">
        <Line to="/practice/speak/mirror" title="카메라로 입 벌림 보기" meta="저장 안 함" />
      </Lines>
    );
  }
  return (
    <Lines title="도구" id="tools-h">
      <Line to="/cards" title="대화 탭 도구" meta={<><span className="num">3</span>개</>} />
    </Lines>
  );
}

/* ── 화면 ───────────────────────────────────────────── */

export function PracticeHome() {
  const calm = useCalm();
  const { learn, now } = useConcept();
  const [params, setParams] = useSearchParams();
  const asked = params.get('track');
  const id: TrackId = (TRACK_IDS as string[]).includes(asked ?? '') ? (asked as TrackId) : learn.recommended;
  const t = learn.tracks[id];
  const n = now[id];
  const next = t.next;
  const lv = t.levels[t.at]!;
  const names = Object.fromEntries(TRACK_IDS.map((k) => [k, learn.tracks[k].name])) as Record<TrackId, string>;
  const pick = (v: TrackId) => setParams({ track: v }, { replace: true, preventScrollReset: true });

  const lessonTitle = id === 'listen' ? n.title : next?.lead ?? next?.title ?? n.title;
  const to = id === 'listen' ? n.to : next?.to ?? n.to;
  const go = id === 'listen' ? n.go : next ? next.go ?? `${next.title} 시작` : n.go;

  return (
    <div className={`${css.page} hub`}>
      <div className={css.headBar}>
        <h1 className={css.pageTitle}>학습</h1>
        <TrackTabs value={id} rec={learn.recommended} names={names} onPick={pick} />
      </div>

      <div key={id} id="track-panel" role="tabpanel" aria-labelledby={`tab-${id}`} className={css.panel}>
        <header className={css.top}>
          <h2 id="track-next" className={css.lessonTitle}>
            <span className="visually-hidden">다음 수업: </span>
            {lessonTitle}
          </h2>
          <p className={css.why}>{n.why}</p>
        </header>

        <div className={css.grid}>
          <motion.section className={css.stage} data-track={id} aria-label={`${t.name} 미리보기`} {...enter(0, calm)}>
            <p className={css.stageHead}>
              <span className={css.where}><b>{t.name}</b> {lv.n}단계 {lv.title}</span>
              <span className={css.count}>{t.word} <b className="num">{t.done}</b> / {t.total}</span>
            </p>
            <div className={css.live}>
              <TrackLive key={id} id={id} learn={learn} size="lg" clockId={`learn-${id}`} chips />
            </div>
          </motion.section>

          <div className={css.side}>
            <motion.div className={css.acts} {...enter(1, calm)}>
              <Link to={to} className={css.go} viewTransition>
                <span>{go}</span>
                <ArrowRight size={20} weight="bold" aria-hidden />
              </Link>
              {id === 'listen' && <p className={css.note}>{NOT_CARE}</p>}
              {id === 'speak' && <p className={css.note}>녹음은 저장하지 않고 이 기기 밖으로 보내지 않아요. 점수는 참고 점수예요.</p>}
            </motion.div>

            <motion.div className={css.lists} {...enter(2, calm)}>
              <Path t={t} />
              <Tools id={id} />
            </motion.div>
          </div>
        </div>
      </div>
    </div>
  );
}
