import { useRef } from 'react';
import { Link } from 'react-router';
import { ArrowRight, CaretLeft, CaretRight, Check, Lock } from '@phosphor-icons/react';
import { useCalm } from '../../../components/ui/useCalm';
import type { Item, TrackId } from '../../../learn/core';
import type { Learn } from '../../../learn/tracks';
import { useConcept, type TrackNow } from '../../today/data';
import { TrackLive } from '../../today/live';
import { ConceptBar } from './ConceptBar';
import css from './Board.module.css';

/**
 * 시안 B '줄 보드': 학습 종류 하나가 한 줄. 줄마다 맨 앞에 '지금 할 것'이 크게(그 자리에서 만져 보는 실제 재료),
 * 옆으로 다음 수업 넷이 이어진다. 화면 하나로 네 종류에서 내가 어디쯤인지와 다음이 무엇인지가 다 보인다.
 * 추천 줄이 맨 위이고, 그 줄의 시작 단추만 보라로 채운다.
 */
export function ConceptBoard() {
  const { learn, name, now, order, days, todayMin, goalMin } = useConcept();
  const r = now[order[0]!];
  return (
    <div className={css.page}>
      <ConceptBar at="b" />
      <header className={css.top}>
        <p className={css.hello}>{name ? `${name}님, ` : ''}오늘은</p>
        <h1 className={css.title}><em>{r.name}</em> {r.title}부터</h1>
        <p className={css.why}>{r.why}</p>
        <p className={css.meta}>
          <span>이번 주 <b>{days}</b>일</span>
          <span>{todayMin >= goalMin ? <>오늘 <b>{todayMin}</b>분, 목표 채움</> : <>오늘 <b>{todayMin}</b>/{goalMin}분</>}</span>
        </p>
      </header>
      <div className={css.rows}>
        {order.map((id, i) => (
          <TrackRow key={id} id={id} first={i === 0} learn={learn} n={now[id]} />
        ))}
      </div>
    </div>
  );
}

function TrackRow({ id, first, learn, n }: { id: TrackId; first: boolean; learn: Learn; n: TrackNow }) {
  const calm = useCalm();
  const list = useRef<HTMLOListElement>(null);
  const t = learn.tracks[id];
  const items = t.levels.flatMap((l) => l.items.map((it) => ({ it, lv: l.n })));
  const at = Math.max(0, items.findIndex((x) => x.it.key === t.next?.key));
  const after = items.slice(at + 1, at + 5);
  const pct = t.total ? Math.round((t.done / t.total) * 100) : 0;
  const slide = (dir: 1 | -1) => list.current?.scrollBy({ left: dir * 380, behavior: calm ? 'auto' : 'smooth' });
  return (
    <section className={css.row} data-track={id} data-first={first || undefined} aria-labelledby={`row-${id}`}>
      <div className={css.rowHead}>
        <h2 id={`row-${id}`} className={css.rowName}>{n.name}</h2>
        {first && <span className={css.rec}>오늘 추천</span>}
        <span className={css.rowWhere}>{n.where}</span>
        <span className={css.rowNum}>{t.total ? <><b>{t.done}</b>/{t.total}</> : '처음'}</span>
        <span className={css.rowProg} aria-hidden><i style={{ width: `${pct}%` }} /></span>
        <span className={css.slide}>
          <button type="button" onClick={() => slide(-1)} aria-label={`${n.name} 앞 수업 보기`}><CaretLeft size={18} weight="bold" aria-hidden /></button>
          <button type="button" onClick={() => slide(1)} aria-label={`${n.name} 다음 수업 보기`}><CaretRight size={18} weight="bold" aria-hidden /></button>
        </span>
      </div>
      <ol ref={list} className={css.cards}>
        <li className={css.now}>
          <span className={css.nowBand}>{first ? '지금 할 것' : '이어서'}</span>
          <div className={css.nowLive}><TrackLive id={id} learn={learn} clockId={`board-${id}`} /></div>
          <Link to={n.to} className={css.nowGo} viewTransition>
            <span className={css.nowText}>
              <b>{n.title}</b>
              <small>{n.line}</small>
            </span>
            <span className={css.nowArrow} aria-hidden><ArrowRight size={20} weight="bold" /></span>
          </Link>
        </li>
        {after.map(({ it, lv }) => <NextCard key={it.key} it={it} lv={lv} />)}
        <li className={css.all}>
          <Link to={`/practice?track=${id}`} className={css.allIn}>
            {n.name} 단계 전체 보기 <ArrowRight size={16} weight="bold" aria-hidden />
          </Link>
        </li>
      </ol>
    </section>
  );
}

function NextCard({ it, lv }: { it: Item; lv: number }) {
  const body = (
    <>
      <span className={css.cardLv}>{lv}단계</span>
      {it.tag ? <span className={css.cardTag}>{it.tag}</span> : <span className={css.cardTitleBig}>{it.title}</span>}
      <span className={css.cardFoot}>
        {it.tag && <b>{it.title}</b>}
        <small>
          {it.state === 'done' && <Check size={14} weight="bold" aria-hidden />}
          {it.state === 'soon' && <Lock size={14} weight="bold" aria-hidden />}
          {it.stateText}
        </small>
      </span>
    </>
  );
  return (
    <li className={css.card} data-state={it.state}>
      {it.to ? <Link to={it.to} className={css.cardIn} viewTransition>{body}</Link> : <div className={css.cardIn}>{body}</div>}
    </li>
  );
}
