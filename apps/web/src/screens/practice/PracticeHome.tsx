import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowRight, CaretDown, Check } from '@phosphor-icons/react';
import { useMedia } from '../../components/onboarding/useMedia';
import { enter, useCalm } from '../../components/ui/useCalm';
import { TRACK_IDS, doneWord, type Item, type Level, type TrackId, type TrackView } from '../../learn/tracks';
import { SAY_OUT, SAY_PAIRS, cleanSay } from '../../lips/say';
import { looksSame } from '../../lips/visemes';
import { reviewCards } from '../../session/review';
import { useRecords } from '../../components/records/useRecords';
import { PHONEMES } from '../../data/phonemes';
import { PLACES } from '../../place/places';
import { usePractice } from '../../state/practice';
import { useConcept } from '../today/data';
import { TrackLive } from '../today/live';
import css from './PracticeHome.module.css';

/**
 * 학습 (결정 0018, 0020): 맨 위에서 학습 종류 넷(듣기·독화·말하기·상황 대화)을 테두리 단추로 고르고, 그 종류의 실제 재료가
 * 큰 무대로 선다. 무대 밑에 다음 수업 이름과 시작 단추 하나. 단계는 한 줄씩(번호 · 이름 · 진도), 지금 단계만 펼쳐 둔다.
 * 아래에 도구: 아무 말 입모양(적은 말을 3D 얼굴이 말한다), 두 말 견주기, 다시 볼 짝.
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

/* ── 단계 ─────────────────────────────────────────── */

/**
 * 진도는 그림(반쪽·빈 원·체크) 대신 글자로(전문가 채점 2026-12-09: 반쪽 원에 범례가 없어 뜻을 몰랐다).
 * 한 것은 '익숙해요'·'해 봤어요', 하는 중은 '하는 중 1/3', 처음은 비워 둔다.
 */
function stateWord(item: Item): string {
  if (item.state === 'done') return item.stateText === '익숙해짐' ? '익숙해요' : item.stateText;
  if (item.state === 'doing') { const f = item.stateText.match(/\d+\/\d+/); return f ? `하는 중 ${f[0]}` : '하는 중'; }
  return '';
}

/**
 * 수업 한 줄: 이름 · 소리 글자 · 오른쪽 값 하나(진도 글자, 추천이면 '추천'). 설명 문단은 두지 않는다(결정 0020:
 * 굵은 이름 뒤에 회색 까닭 문단이 붙던 것). 까닭은 읽기 프로그램에만 읽힌다.
 */
function ItemRow({ item, next }: { item: Item; next: boolean }) {
  const word = stateWord(item);
  const body = (
    <>
      <span className={css.itemTitle}>
        {next ? <b>{item.title}</b> : item.title}
        {item.tag && <span className={css.tag}><span className="visually-hidden">, 소리 </span>{item.tag}</span>}
        {next && item.detail && <span className="visually-hidden">, {item.detail}</span>}
      </span>
      {word
        ? <span className={css.itemState} data-state={item.state}>{item.state === 'done' && <Check size={16} weight="bold" aria-hidden />}{word}</span>
        : <span className="visually-hidden">, {item.stateText}</span>}
      {next && <b className={css.itemRec}>추천</b>}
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
    <li className={css.level} data-state={state} data-open={open || undefined}>
      <button type="button" className={css.levelHead} aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className={css.levelN} aria-hidden>{state === 'done' ? <Check size={18} weight="bold" /> : level.n}</span>
        <span className={css.levelTitle}>
          <span className="visually-hidden">{level.n}단계 </span>
          {level.title}
          {index === t.at && !level.soon && <span className="visually-hidden">, 추천</span>}
          {state === 'done' && <span className="visually-hidden">, 다 했어요</span>}
        </span>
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
    </li>
  );
}

function Path({ t, box }: { t: TrackView; box: RefObject<HTMLElement | null> }) {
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

function PairTile() {
  const [a, b] = SAY_PAIRS[0]!;
  const same = looksSame(a, b);
  return (
    <Link to={`/practice/lips/say?text=${encodeURIComponent(a)}&vs=${encodeURIComponent(b)}`} className={css.tile} data-tone="peach" viewTransition>
      <span className={css.tileBig} aria-hidden>{a}<i>·</i>{b}</span>
      {/* 큰 재료와 이름 한 줄만(전문가 채점 2026-12-09: 이름 뒤에 붙은 '입으로 같아요'가 설명 줄로 읽혔다) */}
      <span className={css.tileFoot}>
        <span className={css.tileName}>두 말 견주기</span>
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
        <span className={css.tileName}>다시 볼 짝</span>
        <span className={css.tileValue}>{pairs.length === 0 ? '아직 없어요' : due > 0 ? `오늘 ${due}개` : '오늘은 쉬어요'}</span>
      </span>
    </Link>
  );
}

/** 듣기: 내 소리 지도. 익숙한 소리는 채운 원, 연습 중은 테두리 원, 숫자는 익숙한 소리 수 */
function MapTile() {
  const rec = useRecords();
  const heard = PHONEMES.filter((p) => rec.stats[p.id]).slice(0, 10);
  return (
    <Link to="/records/map" className={css.tile} data-tone="lilac" data-wide viewTransition>
      <span className={css.mapRow} aria-hidden>
        <span className={css.tileBig}>{rec.totals.familiar}<small>/{PHONEMES.length}</small></span>
        <span className={css.glyphs}>
          {(heard.length ? heard : PHONEMES.slice(0, 8)).map((p) => (
            <i key={p.id} data-state={rec.stats[p.id]?.state ?? 'new'}>{p.label}</i>
          ))}
        </span>
      </span>
      <span className={css.tileFoot}>
        <span className={css.tileName}>내 소리 지도</span>
        <span className="visually-hidden">: 소리 {PHONEMES.length}개 중 {rec.totals.familiar}개 익숙해요</span>
      </span>
    </Link>
  );
}

/** 듣기: 소리 체크(잡음 속 숫자 셋). 다시 재면 듣기 단계가 맞춰진다 */
function CheckTile() {
  return (
    <Link to="/check" className={css.tile} data-tone="peach" viewTransition>
      <span className={css.tileBig} aria-hidden>4<i>·</i>7<i>·</i>2</span>
      <span className={css.tileFoot}>
        <span className={css.tileName}>소리 체크</span>
        <span className="visually-hidden">: 잡음 속 숫자 셋</span>
      </span>
    </Link>
  );
}

/** 독화: 모양 하나씩 보기(견줄 짝을 멈춰서 나란히) */
function ShapesTile() {
  return (
    <Link to="/practice/lips/round/shapes" className={css.tile} data-tone="sky" viewTransition>
      <span className={css.tileBig} aria-hidden>오<i>≠</i>우</span>
      <span className={css.tileFoot}>
        <span className={css.tileName}>모양 하나씩 보기</span>
        <span className="visually-hidden">: 멈춰서 견주기</span>
      </span>
    </Link>
  );
}

/** 말하기: 입모양 거울(카메라로 입 벌림을 잰다). 재료는 모음마다 입 벌림 막대 */
function MirrorTile() {
  return (
    <Link to="/practice/speak/mirror" className={css.tile} data-tone="mint" viewTransition>
      <span className={css.open} aria-hidden>
        {([['아', 0.95], ['어', 0.7], ['오', 0.5], ['이', 0.3]] as const).map(([v, h]) => (
          <span key={v}><i style={{ ['--h' as string]: h }} /><b>{v}</b></span>
        ))}
      </span>
      <span className={css.tileFoot}>
        <span className={css.tileName}>입모양 거울</span>
        <span className="visually-hidden">: 카메라로 내 입이 벌어진 정도를 재요. 영상은 저장하지 않아요</span>
      </span>
    </Link>
  );
}

/** 상황 대화: 어디 가세요? 아는 곳 여섯, 누르면 그곳 준비 */
function PlaceTile() {
  return (
    <section className={css.tile} data-tone="sky" data-wide aria-labelledby="tool-place">
      <h3 id="tool-place" className={css.tileName}>어디 가세요? 가기 전에 준비</h3>
      <ul className={css.sayPicks}>
        {PLACES.slice(0, 6).map((p) => (
          <li key={p.id}><Link to={`/cards/place?at=${p.id}`} viewTransition>{p.label}</Link></li>
        ))}
      </ul>
    </section>
  );
}

/** 상황 대화: 마주 보고 글로(위 반은 상대 쪽으로 뒤집힌 글) */
function AcrossTile() {
  return (
    <Link to="/cards/across" className={css.tile} data-tone="lilac" viewTransition>
      <span className={css.across} aria-hidden>
        <span data-them>몇 시에 오세요?</span>
        <span data-me>3시 반에 갈게요</span>
      </span>
      <span className={css.tileFoot}><span className={css.tileName}>마주 보고 글로</span></span>
    </Link>
  );
}

/** 상황 대화: 크게 보여 주기 */
function ShowTile() {
  const ask = '천천히 말씀해 주세요';
  return (
    <Link to={`/cards/show?text=${encodeURIComponent(ask)}`} className={css.tile} data-tone="peach" viewTransition>
      <span className={css.quote} aria-hidden>“{ask}”</span>
      <span className={css.tileFoot}><span className={css.tileName}>크게 보여 주기</span></span>
    </Link>
  );
}

/** 도구는 종류마다 다르다(전문가 채점 2026-12-09: 네 탭에 같은 도구가 되풀이됐다). 복습 짝은 듣기에만 */
function Tools({ id }: { id: TrackId }) {
  return (
    <section className={css.tools} aria-labelledby="tools-h">
      <h2 id="tools-h" className={css.groupTitle}>도구</h2>
      <div className={css.tiles}>
        {id === 'listen' && <><MapTile /><ReviewTile /><CheckTile /></>}
        {id === 'lips' && <><SayTile /><PairTile /><ShapesTile /></>}
        {id === 'speak' && <><SayTile /><MirrorTile /><PairTile /></>}
        {id === 'talk' && <><PlaceTile /><AcrossTile /><ShowTile /></>}
      </div>
    </section>
  );
}

/**
 * PC 빈자리(전문가 채점 2026-12-09: 학습 네 탭에서 한쪽 열이 180~250px 일찍 끝났다). 종류를 고를 때 한 번, 왼쪽 무대 칸과
 * 오른쪽 단계 칸의 높이를 재서 도구 자리를 고른다: 아래 한 줄('row'), 왼쪽 무대 밑('path'), 오른쪽 단계 밑('lead').
 * 두 열 끝의 차이가 가장 작은 자리. 단계를 펼칠 때마다 바꾸면 도구가 눈앞에서 옮겨 다니므로 종류가 바뀔 때만 잰다.
 */
type ToolsPlace = 'row' | 'path' | 'lead';
const TOOLS_H = 380; // 두 단 도구 묶음의 대략 높이(제목 + 타일 두 줄)
function useToolsPlace(id: TrackId, lead: RefObject<HTMLElement | null>, path: RefObject<HTMLElement | null>): ToolsPlace {
  const [place, setPlace] = useState<ToolsPlace>('row');
  useLayoutEffect(() => {
    const L = lead.current?.getBoundingClientRect().height ?? 0;
    const P = path.current?.getBoundingClientRect().height ?? 0;
    if (!L || !P) return;
    const gaps: [ToolsPlace, number][] = [['row', Math.abs(L - P)], ['path', Math.abs(L + TOOLS_H - P)], ['lead', Math.abs(L - P - TOOLS_H)]];
    setPlace(gaps.sort((a, b) => a[1] - b[1])[0]![0]);
  }, [id, lead, path]);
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
  const lead = useRef<HTMLElement>(null);
  const path = useRef<HTMLElement>(null);
  const long = useToolsPlace(id, lead, path);
  return (
    <div className={`${css.page} hub`}>
      <motion.header className={css.top} {...enter(0, reduce)}>
        <h1 className={css.title}>학습</h1>
      </motion.header>
      <TrackTabs value={id} rec={learn.recommended} names={names} onPick={pick} />
      <motion.div key={id} id="track-panel" role="tabpanel" aria-labelledby={`tab-${id}`} className={css.panel} data-long={long} {...enter(1, reduce)}>
        <section ref={lead} className={css.lead} aria-labelledby="track-next">
          <div className={css.stage} data-track={id}>
            <p className={css.stageHead}>
              <span className={css.where}><b>{t.name}</b> {n.where}</span>
              <span className={css.count}>{doneWord(t.id)} <b className="num">{t.done}</b> / {t.total}</span>
            </p>
            <div className={css.live}><TrackLive key={id} id={id} learn={learn} size={wide ? 'lg' : 'md'} clockId={`learn-${id}`} chips /></div>
          </div>
          <h2 id="track-next" className={css.next}>
            <span className="visually-hidden">다음 수업: </span>
            {id === 'listen' ? n.title : next?.lead ?? next?.title ?? n.title}
          </h2>
          <Link to={to} className={css.go} viewTransition>
            <span>{go}</span>
            <ArrowRight size={20} weight="bold" aria-hidden />
          </Link>
          {id === 'speak' && <p className={css.note}>녹음은 저장하지 않고 이 기기 밖으로 보내지 않아요. 점수는 참고 점수예요.</p>}
        </section>
        <Path t={t} box={path} />
        <Tools id={id} />
      </motion.div>
    </div>
  );
}
