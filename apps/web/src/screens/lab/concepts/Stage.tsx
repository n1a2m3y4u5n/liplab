import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from '@phosphor-icons/react';
import { useMedia } from '../../../components/onboarding/useMedia';
import { useCalm } from '../../../components/ui/useCalm';
import type { TrackId } from '../../../learn/core';
import { useConcept, type TrackNow } from '../../today/data';
import { TrackLive } from '../../today/live';
import { ConceptBar } from './ConceptBar';
import css from './Stage.module.css';

/**
 * 시안 A '무대': 오늘 할 것의 실제 재료가 화면의 주인공. 제목은 오늘 추천으로 고정하고 바로 밑에 왜 이걸 권하는지
 * 한 줄(페르소나 검토 2026-12-09). 학습 종류는 무대 아래 단추 넷으로 바꿔 '둘러보기'만 하고(휴대폰은 옆으로 밀어도 됨),
 * 시작 단추는 보고 있는 종류를 시작한다. 지금 무대만 살아 있고 옆 무대는 이름표만 비친다.
 */
export function ConceptStage() {
  const { learn, name, now, order, days, todayMin, goalMin } = useConcept();
  const wide = useMedia('(min-width: 1024px)');
  const calm = useCalm();
  const rec = learn.recommended;
  const [cur, setCur] = useState<TrackId>(order[0]!);
  const [status, setStatus] = useState('');
  const rail = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const t = now[cur];
  const r = now[rec];

  // 휴대폰: 사용자가 옆으로 밀어 멈추면 가운데 온 무대가 지금 종류. 스크롤이 실제로 일어났을 때만 본다
  // (교차 관찰은 화면 크기가 바뀌기만 해도 불려 엉뚱한 종류로 바뀌었다)
  useEffect(() => {
    const el = rail.current;
    if (!el || wide) return;
    let tm = 0;
    const settle = () => {
      const box = el.getBoundingClientRect();
      const mid = box.left + box.width / 2;
      let best: Element | null = null;
      let gap = Infinity;
      for (const k of el.querySelectorAll('[data-id]')) {
        const r = k.getBoundingClientRect();
        const d = Math.abs(r.left + r.width / 2 - mid);
        if (d < gap) [best, gap] = [k, d];
      }
      const id = best?.getAttribute('data-id') as TrackId | null;
      if (id) setCur(id);
    };
    const onScroll = () => {
      window.clearTimeout(tm);
      tm = window.setTimeout(settle, 120);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      window.clearTimeout(tm);
    };
  }, [wide]);

  const pick = (id: TrackId) => {
    setCur(id);
    setStatus(`${now[id].name}: ${now[id].title}`);
    if (!wide) rail.current?.querySelector<HTMLElement>(`[data-id="${id}"]`)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
  };

  return (
    <div className={css.page}>
      <ConceptBar at="a" />
      <header className={css.top}>
        {cur === rec ? (
          <p className={css.hello}>{name ? `${name}님, ` : ''}오늘은</p>
        ) : (
          <button
            type="button"
            className={css.back}
            onClick={() => {
              pick(rec);
              requestAnimationFrame(() => head.current?.focus());
            }}
          >
            오늘 추천: <b>{r.name} {r.title}</b>
            <span className={css.backGo}>돌아가기</span>
          </button>
        )}
        <h1 ref={head} tabIndex={-1} className={css.title}>{cur === rec ? r.title : `${t.name} · ${t.title}`}</h1>
        <p className={css.why}>{cur === rec ? t.why : t.line}</p>
        {cur === rec && (
          <p className={css.meta}>
            <span>이번 주 <b>{days}</b>일</span>
            <span>{todayMin >= goalMin ? <>오늘 <b>{todayMin}</b>분, 목표 채움</> : <>오늘 <b>{todayMin}</b>/{goalMin}분</>}</span>
          </p>
        )}
      </header>

      <div className={css.body}>
        <div className={css.stageCol}>
          {wide ? (
            <section className={css.stage} data-track={cur} aria-label={`${t.name} 미리보기`}>
              <StageHead t={t} />
              <div className={css.live}><TrackLive key={cur} id={cur} learn={learn} size="lg" clockId="stage-wide" chips /></div>
            </section>
          ) : (
            <div ref={rail} className={css.rail}>
              {order.map((id) => (
                <section key={id} data-id={id} className={css.stage} data-track={id} aria-label={`${now[id].name} 미리보기`} aria-hidden={id !== cur || undefined}>
                  <StageHead t={now[id]} />
                  {id === cur ? (
                    <div className={css.live}><TrackLive id={id} learn={learn} size="md" clockId={`stage-${id}`} chips /></div>
                  ) : (
                    <div className={css.poster} aria-hidden>
                      <b>{now[id].name}</b>
                      <span>{now[id].title}</span>
                    </div>
                  )}
                </section>
              ))}
            </div>
          )}

          <div className={css.modes} role="group" aria-label="학습 종류 둘러보기">
            {order.map((id) => (
              <button key={id} type="button" className={css.mode} aria-pressed={cur === id} onClick={() => pick(id)}>
                {now[id].name}
                {id === rec && <span className={css.modeRec}><span className="visually-hidden">, </span>추천</span>}
              </button>
            ))}
          </div>
          <p className="visually-hidden" aria-live="polite">{status}</p>

          {cur === rec && <p className={css.line}>{t.line}</p>}
          <Link to={t.to} className={css.go} viewTransition>
            <span>{t.go}</span>
            <ArrowRight size={20} weight="bold" aria-hidden />
          </Link>
          <p className={css.prog}>
            {t.name} {t.where}
            <span aria-hidden> · </span>
            {t.total ? <>익숙해진 수업 <b>{t.done}</b>/{t.total}</> : '처음 시작해요'}
          </p>
        </div>

        {wide && (
          <aside className={css.side} aria-label="학습 종류 넷">
            {order.map((id) => (
              <div key={id} className={css.mini} data-track={id} data-on={cur === id || undefined}>
                <div className={css.miniLive} inert><TrackLive id={id} learn={learn} size="sm" clockId={`mini-${id}`} /></div>
                <button type="button" className={css.miniText} aria-pressed={cur === id} onClick={() => pick(id)}>
                  <b>
                    {now[id].name}
                    {id === rec && <span className={css.miniRec}><span className="visually-hidden">, </span>추천</span>}
                  </b>
                  <small>{now[id].where} · {now[id].total ? `${now[id].done}/${now[id].total}` : '처음'}</small>
                </button>
              </div>
            ))}
          </aside>
        )}
      </div>
    </div>
  );
}

function StageHead({ t }: { t: TrackNow }) {
  return (
    <div className={css.stageHead}>
      <span className={css.where}><b>{t.name}</b> {t.where}</span>
    </div>
  );
}
