import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowRight, CaretDown, Check } from '@phosphor-icons/react';
import { useMedia } from '../../components/onboarding/useMedia';
import { enter, useCalm } from '../../components/ui/useCalm';
import { TRACK_IDS, type Item, type Level, type TrackId, type TrackView } from '../../learn/tracks';
import { NOT_CARE } from '../../listen/notice';
import { fmtDot } from '../../lib/dates';
import { SAY_OUT, SAY_PAIRS, cleanSay } from '../../lips/say';
import { looksSame } from '../../lips/visemes';
import { reviewCards } from '../../session/review';
import { useRecords } from '../../components/records/useRecords';
import { PHONEMES } from '../../data/phonemes';
import { usePractice } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { MASTERY_RULE } from '../../state/records';
import { useConcept } from '../today/data';
import { TrackLive } from '../today/live';
import css from './PracticeHome.module.css';

/**
 * 학습 (결정 0018, 0020): 맨 위에서 학습 종류 넷(듣기·독화·말하기·상황 대화)을 테두리 단추로 고르고, 그 종류의 무대가 선다.
 * 무대 밑에 다음 수업 이름과 시작 단추 하나. 단계는 한 줄씩(번호 · 이름 · 진도), 지금 단계만 펼쳐 둔다. 아래에 도구.
 * - 무대(UX 리서처 3차 채점 3번): 듣기·말하기는 그 종류의 지도(지금 단계의 수업 칸, 지금 칸, 남은 수). 오늘 화면의 소/조
 *   무대와 다르다. 독화·상황 대화는 실시간 3D 얼굴이 그 수업의 말을 한다(독화는 3D 얼굴이 주인공).
 * - 진도 숫자에는 세는 것의 이름을 붙인다(학습과학 3차 채점 1·4번): '익숙해진 수업 0/15', '익숙한 짝 0/3'.
 * 사장님 2026-12-09 "두꺼운 글씨 아래에 작은 글씨 설명 눈에 ㅈㄴ 안들어와", "좀 심플하고 엣지있고 트렌디하고 꽉 차는",
 * "'함께쓰는도구' 살짝 짜치는 것도 있는데 좀 신박하고 실속있는 것들로".
 */

/* ── 학습 종류 고르기 ─────────────────────────────── */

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
            {names[id]}
            {id === rec && <span className={css.tabRec}><span className="visually-hidden">, </span>추천</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ── 무대 ─────────────────────────────────────────── */

const pctOf = (x: number) => Math.round(x * 100);
/** 지금 단계에서 아직 익숙하지 않은(해 보지 않은) 수업 수 */
const leftIn = (lv: Level) => lv.items.filter((i) => i.counts && i.state !== 'done').length;

/** 무대 머리: 종류 · 지금 단계 · 남은 수업, 오른쪽에 진도(세는 것의 이름까지) */
function StageHead({ t }: { t: TrackView }) {
  const lv = t.levels[t.at]!;
  const left = leftIn(lv);
  return (
    <p className={css.stageHead}>
      <span className={css.where}>
        <b>{t.name}</b> {lv.n}단계 {lv.title}
        <span className={css.left}> · {left ? <>남은 수업 <span className="num">{left}</span>개</> : '다 했어요'}</span>
      </span>
      <span className={css.count}>{t.word} <b className="num">{t.done}</b> / {t.total}</span>
    </p>
  );
}

/** 말하기 수업마다 그 수업의 재료를 작게(크기 띠, 높낮이 선, 박자 칸, 모음 자리, 문장 높낮이) */
function SpeakMark({ id }: { id: string }) {
  if (id === 'speak:S1') {
    return (
      <svg viewBox="0 0 120 44" className={css.draw} aria-hidden>
        <rect x="0" y="10" width="120" height="24" rx="8" className={css.drawBand} />
        <path d="M4 26 C24 24 34 16 52 17 S84 26 116 18" className={css.drawLine} />
      </svg>
    );
  }
  if (id === 'speak:S2') {
    return (
      <svg viewBox="0 0 120 44" className={css.draw} aria-hidden>
        <path d="M4 30 C30 30 40 28 52 22 S58 8 62 6" className={css.drawLine} />
        <path d="M66 12 C88 12 98 14 106 22 S112 36 116 38" className={css.drawLine} data-soft />
      </svg>
    );
  }
  if (id === 'speak:S3') {
    return (
      <span className={css.beats} aria-hidden>
        {[0.55, 0.8, 0.6, 0.7, 1].map((h, i) => <i key={i} style={{ ['--h' as string]: h }} />)}
      </span>
    );
  }
  if (id === 'speak:S4') {
    return (
      <svg viewBox="0 0 120 44" className={css.draw} aria-hidden>
        <path d="M16 8 L104 8 L60 38 Z" className={css.drawTri} />
        {([['ㅣ', 16, 8], ['ㅜ', 104, 8], ['ㅏ', 60, 38]] as const).map(([v, x, y]) => (
          <g key={v}><circle cx={x} cy={y} r="7" className={css.drawDot} /><text x={x} y={y + 0.5} className={css.drawText}>{v}</text></g>
        ))}
      </svg>
    );
  }
  return <span className={css.sentence} aria-hidden>다시 한 번 말씀해 주세요</span>;
}

/** 칸을 줄로 나눈다: 지금 칸은 한 줄을 다 쓰고, 앞뒤 칸은 한 줄에 셋까지 고르게(넷이면 둘·둘). 순서는 그대로 */
function mapRows(cells: Item[], now: Item | null): Item[][] {
  const rows: Item[][] = [];
  const spread = (part: Item[]) => {
    if (!part.length) return;
    const n = Math.ceil(part.length / 3);
    const per = Math.ceil(part.length / n);
    for (let i = 0; i < part.length; i += per) rows.push(part.slice(i, i + per));
  };
  const at = now ? cells.findIndex((c) => c.key === now.key) : -1;
  if (at < 0) spread(cells);
  else {
    spread(cells.slice(0, at));
    rows.push([cells[at]!]);
    spread(cells.slice(at + 1));
  }
  return rows;
}

/** 칸 아래 진도 막대: 짝(듣기)·연습(듣기 단원)·해낸 날(말하기) 수만큼 마디, 익숙한 만큼 채운다 */
function Bar({ got, of }: { got: number; of: number }) {
  return (
    <span className={css.bar}>
      {Array.from({ length: of }, (_, i) => <i key={i} data-on={i < got || undefined} />)}
    </span>
  );
}

/**
 * 지도 무대(UX 리서처 3차 채점 3번): 듣기는 지금 단계의 수업, 말하기는 수업 다섯을 칸으로. 칸마다 실제 재료(소리 글자,
 * 말하기 그림)와 진도 막대. 지금 칸은 한 줄을 다 쓰고 짝 글자마다 상태(익숙한 짝은 보라)와 이름·진도 한 줄.
 * 아래 단계 목록과 같은 곳으로 가므로 칸은 키보드 순서에서 빼고(tabIndex -1), 읽기 프로그램에는 한 문장으로 알린다.
 */
function MapStage({ t, cells, now, draw }: { t: TrackView; cells: Item[]; now: Item | null; draw?: (item: Item) => ReactNode }) {
  const lv = t.levels[t.at]!;
  const rows = mapRows(cells, now);
  const familiar = cells.filter((c) => c.state === 'done').length;
  const tracks = rows.map((r) => (r.length === 1 && r[0]!.key === now?.key ? 'var(--row-now)' : 'var(--row)')).join(' ');
  return (
    <div className={css.map}>
      <p className="visually-hidden">
        {t.id === 'speak' ? '말하기 수업' : `${lv.n}단계 ${lv.title} 수업`} {cells.length}개 중 익숙한 수업 {familiar}개{now ? `, 지금은 ${now.title}` : ''}
      </p>
      <ol className={css.cells} style={{ gridTemplateRows: tracks }} aria-hidden>
        {rows.flatMap((row) => row.map((it) => {
          const isNow = it.key === now?.key;
          const of = it.of ?? 0;
          return (
            <li key={it.key} style={{ ['--span' as string]: 6 / row.length } as CSSProperties}>
              <Link to={it.to ?? '/practice'} tabIndex={-1} className={css.cell} data-now={isNow || undefined} data-done={it.state === 'done' || undefined} viewTransition>
                <span className={css.cellTop}>
                  <span className={css.cellMark}>{draw ? draw(it) : it.mark}</span>
                  {isNow ? <span className={css.cellNow}>지금</span> : it.state === 'done' && <Check size={20} weight="bold" className={css.cellCheck} />}
                </span>
                {isNow && it.parts && (
                  <span className={css.parts}>
                    {it.parts.map((p) => (
                      <span key={p.label} data-state={p.state}>{p.state === 'done' && <Check size={14} weight="bold" />}{p.label}</span>
                    ))}
                  </span>
                )}
                <span className={css.cellFoot}>
                  <span className={css.cellName}>{it.title}</span>
                  {isNow && it.value && <span className={css.cellVal}>{it.value}</span>}
                </span>
                {!(isNow && it.parts) && of > 0 && <Bar got={it.got ?? 0} of={of} />}
              </Link>
            </li>
          );
        }))}
      </ol>
    </div>
  );
}

function Stage({ t, learn, wide }: { t: TrackView; learn: ReturnType<typeof useConcept>['learn']; wide: boolean }) {
  const map = t.id === 'listen' || t.id === 'speak';
  let body: ReactNode;
  if (t.id === 'listen') {
    const lv = t.levels[t.at]!;
    body = <MapStage t={t} cells={lv.items.filter((i) => i.counts)} now={t.next} />;
  } else if (t.id === 'speak') {
    body = <MapStage t={t} cells={t.levels.flatMap((l) => l.items).filter((i) => i.counts)} now={t.next} draw={(it) => <SpeakMark id={it.key} />} />;
  } else {
    body = <div className={css.live}><TrackLive key={t.id} id={t.id} learn={learn} size={wide ? 'lg' : 'md'} clockId={`learn-${t.id}`} chips /></div>;
  }
  return (
    <div className={css.stage} data-track={t.id} data-map={map || undefined}>
      <StageHead t={t} />
      {body}
    </div>
  );
}

/* ── 단계 ─────────────────────────────────────────── */

/**
 * 수업 한 줄: 이름 · 소리 글자 · 오른쪽 값 하나(세는 것의 이름까지: '익숙한 짝 1/3', '익숙해요'), 추천이면 '추천'.
 * 설명 문단은 두지 않는다(결정 0020). 까닭은 읽기 프로그램에만 읽힌다.
 */
function ItemRow({ item, next }: { item: Item; next: boolean }) {
  const word = item.value ?? (item.state === 'soon' ? item.stateText : '');
  const body = (
    <>
      <span className={css.itemTitle}>
        {next ? <b>{item.title}</b> : item.title}
        {item.tag && <span className={css.tag}><span className="visually-hidden">, 소리 </span>{item.tag}</span>}
        {next && item.detail && <span className="visually-hidden">, {item.detail}</span>}
      </span>
      {(word || next) && (
        <span className={css.itemEnd}>
          {word
            ? <span className={css.itemState} data-state={item.state}>{item.state === 'done' && <Check size={16} weight="bold" aria-hidden />}{word}</span>
            : <span className="visually-hidden">, {item.stateText}</span>}
          {next && <b className={css.itemRec}>추천</b>}
        </span>
      )}
      {!word && !next && <span className="visually-hidden">, {item.stateText}</span>}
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

/** 펼친 듣기 단계의 한 줄: 그 단계에서 첫 시도가 가장 낮은 짝과 기준(학습과학 3차 채점 4번) */
function lowLine(level: Level): string | null {
  const lows = level.items.filter((i) => i.low && i.state !== 'done').map((i) => i.low!);
  const low = lows.sort((a, b) => a.acc - b.acc)[0];
  return low ? `가장 낮은 짝 ${low.label} ${pctOf(low.acc)}% · 기준 ${pctOf(MASTERY_RULE.threshold)}%` : null;
}

function LevelRow({ level, index, t, open, onToggle }: { level: Level; index: number; t: TrackView; open: boolean; onToggle: () => void }) {
  const state = level.soon ? 'soon' : level.total > 0 && level.done === level.total ? 'done' : index === t.at ? 'current' : 'ahead';
  const id = `level-${t.id}-${level.n}`;
  const low = lowLine(level);
  return (
    <li className={css.level} data-state={state} data-open={open || undefined}>
      <button type="button" className={css.levelHead} aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className={css.levelN} aria-hidden>{state === 'done' ? <Check size={18} weight="bold" /> : level.n}</span>
        <span className={css.levelTitle}>
          <span className="visually-hidden">{level.n}단계 </span>
          {level.title}
          {index === t.at && !level.soon && <span className="visually-hidden">, 추천</span>}
          {state === 'done' && <span className="visually-hidden">, 다 했어요</span>}
        </span>
        <span className={css.levelEnd}>
          <span className={css.levelCount}>
            {level.soon ? '곧 열려요' : level.total ? <>{level.word} <span className="num">{level.done}/{level.total}</span></> : ''}
          </span>
          <CaretDown size={18} weight="bold" aria-hidden className={css.caret} />
        </span>
      </button>
      {open && (
        <div id={id} className={css.levelBody}>
          <p className={css.levelWhat}>{low ?? level.what}</p>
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
 * 다음 단계도 펼친다(목록이 너무 짧아 PC 오른쪽 칸이 일찍 끝나지 않게). 듣기는 여섯 단계라 하나만.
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

function Path({ t, box }: { t: TrackView; box: RefObject<HTMLElement | null> }) {
  const [open, setOpen] = useState<Set<number>>(() => firstOpen(t));
  // 종류나 지금 단계가 바뀌면 다시 지금 단계부터 펼친다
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
    <section ref={box} className={css.pathWrap} aria-labelledby="path-h">
      <h2 id="path-h" className={css.groupTitle}>단계</h2>
      <ol className={css.path}>
        {t.levels.map((l, i) => <LevelRow key={l.n} level={l} index={i} t={t} open={open.has(i)} onToggle={() => toggle(i)} />)}
      </ol>
    </section>
  );
}

/* ── 도구 ─────────────────────────────────────────── */

/** 아무 말 입모양: 타일 안의 입력칸에 적고 바로 연다. 보내기는 칸 안 오른쪽 끝의 둥근 아이콘(결정 0020: 남색 채운 단추 없앰) */
function SayTile() {
  const nav = useNavigate();
  const [v, setV] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const w = cleanSay(v);
    nav(w ? `/practice/lips/say?text=${encodeURIComponent(w)}` : '/practice/lips/say', { viewTransition: true });
  };
  return (
    <form className={css.tile} data-tone="lilac" data-wide onSubmit={submit} aria-labelledby="tool-say">
      <h3 id="tool-say" className={css.tileName}>아무 말 입모양</h3>
      <ul className={css.sayPicks} aria-label="밖에서 자주 듣는 말">
        {SAY_OUT.slice(0, 3).map((w) => (
          <li key={w}><Link to={`/practice/lips/say?text=${encodeURIComponent(w)}`} viewTransition>{w}</Link></li>
        ))}
      </ul>
      <div className={css.sayRow}>
        <input
          className={css.sayInput}
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder="동료 이름, 내릴 역…"
          aria-label="3D 얼굴이 말할 말"
          autoComplete="off"
          enterKeyHint="go"
          lang="ko"
        />
        <button type="submit" className={css.sayGo} aria-label="입모양 보기">
          <ArrowRight size={22} weight="bold" aria-hidden />
        </button>
      </div>
    </form>
  );
}

/* 도구 이름이 하는 일을 말한다(UX 리서처 3차 채점 1번: 뜻이 숨은 글에만 있었다). 큰 재료 + 이름 한 줄 */

function PairTile() {
  const [a, b] = SAY_PAIRS[0]!;
  const same = looksSame(a, b);
  return (
    <Link to={`/practice/lips/say?text=${encodeURIComponent(a)}&vs=${encodeURIComponent(b)}`} className={css.tile} data-tone="peach" viewTransition>
      <span className={css.tileBig} aria-hidden>{a}<i>·</i>{b}</span>
      <span className={css.tileFoot}>
        <span className={css.tileName}>두 말 입모양 견주기</span>
        <span className="visually-hidden">: {a}와 {b}는 입으로 {same ? '거의 같아요' : '달라요'}</span>
      </span>
    </Link>
  );
}

function ReviewTile() {
  const sessions = usePractice((s) => s.sessions);
  const { pairs, due } = useMemo(() => {
    const all = reviewCards(sessions);
    const now = Date.now();
    return { pairs: all.map((c) => c.pair), due: all.filter((c) => c.card.due <= now).length };
  }, [sessions]);
  return (
    <Link to="/practice/review" className={css.tile} data-tone="sky" viewTransition>
      {pairs.length ? (
        <span className={css.tilePairs} aria-hidden>
          {pairs.slice(0, 3).map(([x, y]) => <span key={`${x}${y}`}>{x}<i>⇄</i>{y}</span>)}
        </span>
      ) : (
        <span className={css.tileBig} data-empty aria-hidden>0<small>짝</small></span>
      )}
      <span className={css.tileFoot}>
        <span className={css.tileName}>다시 들을 짝</span>
        <span className={css.tileValue}>{pairs.length === 0 ? '아직 없어요' : due > 0 ? `오늘 ${due}개` : '오늘은 쉬어요'}</span>
      </span>
    </Link>
  );
}

/** 듣기: 내 소리 지도. 소리 스무 개를 낮은 소리부터 다(UX 리서처 3차: 아홉 개만 보이며 2/20이라 썼다) */
function MapTile() {
  const rec = useRecords();
  return (
    <Link to="/records/map" className={css.tile} data-tone="lilac" data-wide viewTransition>
      <span className={css.mapRow} aria-hidden>
        <span className={css.tileBig}>{rec.totals.familiar}<small>/{PHONEMES.length}</small></span>
        <span className={css.glyphs}>
          {PHONEMES.map((p) => <i key={p.id} data-state={rec.stats[p.id]?.state ?? 'new'}>{p.label}</i>)}
        </span>
      </span>
      <span className={css.tileFoot}>
        <span className={css.tileName}>내 소리 지도</span>
        <span className="visually-hidden">: 소리 {PHONEMES.length}개 중 {rec.totals.familiar}개 익숙해요</span>
      </span>
    </Link>
  );
}

/** 듣기: 소리 체크(잡음 속 숫자 듣기). 큰 글자는 지난 결과의 날짜, 안 했으면 '아직 안 했어요'(지어낸 숫자 없이) */
function CheckTile() {
  const doneAt = useProfile((p) => p.check.doneAt);
  const at = doneAt ? new Date(doneAt) : null;
  const days = at ? Math.floor((Date.now() - at.getTime()) / 86_400_000) : null;
  return (
    <Link to="/check" className={css.tile} data-tone="peach" viewTransition>
      {at
        ? <span className={css.tileBig}><span className="num">{fmtDot(at)}</span><small>에 했어요</small></span>
        : <span className={css.tileBig} data-empty data-text>아직 안 했어요</span>}
      <span className={css.tileFoot}>
        <span className={css.tileName}>잡음 속 숫자 듣기</span>
        {days !== null && days >= 28 && <span className={css.tileValue}>다시 해 볼 때</span>}
      </span>
    </Link>
  );
}

/** 독화: 멈춰서 견줄 짝을 나란히 */
function ShapesTile() {
  return (
    <Link to="/practice/lips/round/shapes" className={css.tile} data-tone="sky" viewTransition>
      <span className={css.tileBig} aria-hidden>오<i>≠</i>우</span>
      <span className={css.tileFoot}><span className={css.tileName}>멈춰서 입모양 견주기</span></span>
    </Link>
  );
}

/** 말하기: 카메라로 입 벌림을 잰다. 재료는 모음마다 입 벌림 막대 */
function MirrorTile() {
  return (
    <Link to="/practice/speak/mirror" className={css.tile} data-tone="mint" data-wide viewTransition>
      <span className={css.open} aria-hidden>
        {([['아', 0.95], ['어', 0.7], ['오', 0.5], ['우', 0.4], ['이', 0.3]] as const).map(([v, h]) => (
          <span key={v}><i style={{ ['--h' as string]: h }} /><b>{v}</b></span>
        ))}
      </span>
      <span className={css.tileFoot}>
        <span className={css.tileName}>카메라로 입 벌림 보기</span>
        <span className="visually-hidden">: 영상은 저장하지 않아요</span>
      </span>
    </Link>
  );
}

/** 상황 대화: 도구는 대화 탭에 있다. 같은 타일을 되풀이하지 않고 입구 한 줄(UX 리서처 3차 채점 3번) */
function TalkToolsLine() {
  return (
    <Link to="/cards" className={css.toolsLine} viewTransition>
      <span>대화 탭 도구 <span className="num">3</span>개</span>
      <span className="visually-hidden">: 가기 전에 준비, 마주 보고 글로, 크게 보여 주기</span>
      <ArrowRight size={20} weight="bold" aria-hidden />
    </Link>
  );
}

/** 도구는 종류마다 다르다: 듣기는 소리 지도·다시 들을 짝·소리 체크, 독화는 입모양 도구, 말하기는 카메라, 상황 대화는 입구 한 줄 */
function Tools({ id, box }: { id: TrackId; box: RefObject<HTMLElement | null> }) {
  return (
    <section ref={box} className={css.tools} data-track={id} aria-labelledby="tools-h">
      <h2 id="tools-h" className={css.groupTitle}>도구</h2>
      {id === 'talk' ? <TalkToolsLine /> : (
        <div className={css.tiles} data-n={id === 'speak' ? 1 : 3}>
          {id === 'listen' && <><MapTile /><ReviewTile /><CheckTile /></>}
          {id === 'lips' && <><SayTile /><PairTile /><ShapesTile /></>}
          {id === 'speak' && <MirrorTile />}
        </div>
      )}
    </section>
  );
}

/**
 * PC 빈자리(디자이너 3차 채점 2번: 어림값 TOOLS_H로 자리를 골라 한쪽 열이 100~200px 일찍 끝났다). 종류를 고를 때 한 번,
 * 실제로 도구를 세 자리(아래 한 줄 'row', 왼쪽 무대 밑 'path', 오른쪽 단계 밑 'lead')에 놓아 보고 두 열 끝을 잰다.
 * 짧은 쪽 열은 늘어난다: 왼쪽은 무대가 CSS 최대 키까지, 'lead'에서 오른쪽이 짧으면 도구 타일이 TILE_GROW까지. 그 안의
 * 차이는 빈자리가 아니고, 넘거나 늘어날 수 없는 쪽(단계 목록)이 짧으면 빈자리로 센다. 단계를 펼칠 때마다 다시 재면 도구가
 * 눈앞에서 옮겨 다니므로 종류가 바뀔 때만 잰다.
 */
type ToolsPlace = 'row' | 'path' | 'lead';
const TILE_GROW = 160;
function useToolsPlace(id: TrackId, wide: boolean, panel: RefObject<HTMLElement | null>, lead: RefObject<HTMLElement | null>, path: RefObject<HTMLElement | null>, tools: RefObject<HTMLElement | null>): ToolsPlace {
  const [place, setPlace] = useState<ToolsPlace>('row');
  useLayoutEffect(() => {
    const el = panel.current;
    if (!wide || !el || !lead.current || !path.current || !tools.current) return;
    el.dataset.measure = '';
    const stage = lead.current.querySelector<HTMLElement>('[data-track]');
    const max = stage ? parseFloat(getComputedStyle(stage).maxHeight) : NaN;
    const gap = (over: number, room: number) => (over <= room ? over * 0.05 : room * 0.05 + (over - room) * 4);
    const cost = (p: ToolsPlace) => {
      el.dataset.long = p;
      const room = Number.isFinite(max) && stage ? Math.max(0, max - stage.getBoundingClientRect().height) : 0;
      const L = lead.current!.getBoundingClientRect().bottom;
      const P = path.current!.getBoundingClientRect().bottom;
      const T = tools.current!.getBoundingClientRect().bottom;
      const [left, right] = p === 'row' ? [L, P] : p === 'path' ? [T, P] : [L, T];
      const d = right - left; // 0보다 크면 왼쪽(무대)이 늘어나야 한다
      // 도구가 하나뿐이면(말하기 카메라, 상황 대화 입구 한 줄) 아래 한 줄을 다 쓰면 오른쪽이 비어 보인다
      const lone = p === 'row' && (id === 'speak' || id === 'talk') ? 60 : 0;
      if (d >= 0) return lone + gap(d, room);
      return lone + (p === 'lead' ? gap(-d, TILE_GROW) : -d * 4);
    };
    const best = (['row', 'path', 'lead'] as const).map((p) => [p, cost(p)] as const).sort((a, b) => a[1] - b[1])[0]![0];
    delete el.dataset.measure;
    el.dataset.long = best;
    setPlace(best);
  }, [id, wide, panel, lead, path, tools]);
  return place;
}

export function PracticeHome() {
  const reduce = useCalm();
  const wide = useMedia('(min-width: 1024px)');
  const { learn, now } = useConcept();
  const [params, setParams] = useSearchParams();
  const asked = params.get('track');
  const id: TrackId = (TRACK_IDS as string[]).includes(asked ?? '') ? (asked as TrackId) : learn.recommended;
  const t = learn.tracks[id];
  const n = now[id];
  const next = t.next;
  const names = Object.fromEntries(TRACK_IDS.map((k) => [k, learn.tracks[k].name])) as Record<TrackId, string>;
  const pick = (v: TrackId) => setParams({ track: v }, { replace: true, preventScrollReset: true });
  // 시작 단추: 듣기는 오늘 연습(추천 단계의 추천 수업), 나머지는 그 종류의 다음 수업
  const to = id === 'listen' ? n.to : next?.to ?? n.to;
  const go = id === 'listen' ? n.go : next ? next.go ?? `${next.title} 시작` : n.go;
  const panel = useRef<HTMLDivElement>(null);
  const lead = useRef<HTMLElement>(null);
  const path = useRef<HTMLElement>(null);
  const tools = useRef<HTMLElement>(null);
  const long = useToolsPlace(id, wide, panel, lead, path, tools);
  return (
    <div className={`${css.page} hub`}>
      <motion.header className={css.top} {...enter(0, reduce)}>
        <h1 className={css.title}>학습</h1>
      </motion.header>
      <TrackTabs value={id} rec={learn.recommended} names={names} onPick={pick} />
      <motion.div ref={panel} key={id} id="track-panel" role="tabpanel" aria-labelledby={`tab-${id}`} className={css.panel} data-long={long} {...enter(1, reduce)}>
        <section ref={lead} className={css.lead} aria-labelledby="track-next">
          <Stage t={t} learn={learn} wide={wide} />
          <h2 id="track-next" className={css.next}>
            <span className="visually-hidden">다음 수업: </span>
            {id === 'listen' ? n.title : next?.lead ?? next?.title ?? n.title}
          </h2>
          <Link to={to} className={css.go} viewTransition>
            <span>{go}</span>
            <ArrowRight size={20} weight="bold" aria-hidden />
          </Link>
          {id === 'listen' && <p className={css.note}>{NOT_CARE}</p>}
          {id === 'speak' && <p className={css.note}>녹음은 저장하지 않고 이 기기 밖으로 보내지 않아요. 점수는 참고 점수예요.</p>}
        </section>
        <Path t={t} box={path} />
        <Tools id={id} box={tools} />
      </motion.div>
    </div>
  );
}
