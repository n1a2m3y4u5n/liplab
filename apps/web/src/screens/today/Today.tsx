import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from '@phosphor-icons/react';
import { Logo } from '../../components/Logo';
import { useMedia } from '../../components/onboarding/useMedia';
import { useCalm } from '../../components/ui/useCalm';
import { doneWord, type TrackId } from '../../learn/core';
import { listeningOnly, usePractice } from '../../state/practice';
import { useConcept, type TrackNow } from './data';
import { TrackLive } from './live';
import { EyesTools, HomeworkSlot, Reasons, RealLifeRow, WeekCard, hello } from './parts';
import css from './Today.module.css';

/**
 * 오늘 (결정 0019, 시안 A '무대'): 오늘 할 것의 실제 재료가 화면의 주인공이다. 제목은 오늘 추천, 바로 밑에 왜 이걸
 * 권하는지 한 줄. 학습 종류는 무대 아래 단추 넷으로 둘러보고(휴대폰은 옆으로 밀어도 된다), 시작 단추는 보고 있는 종류를
 * 시작한다. 다른 종류를 보는 동안에는 제목·설명·단추가 그 종류로 바뀌고 위에 '오늘 추천 … 돌아가기' 띠가 선다.
 * 그 아래(휴대폰)·옆(PC)에 이렇게 맞췄어요, 이번 주, 숙제, 실생활 체크.
 * 사장님 2026-12-09 "좀 혁신적인 UI면 좋겠는데 / 막 직관적으로 들어오는 구조는 아닌듯" → 시안 셋, 페르소나 7명 채점 세 번,
 * "우선 A로 가보자".
 */
export function Today() {
  const { learn, name, now, order, week, todayMin, goalMin, met } = useConcept();
  const sessions = usePractice((s) => s.sessions);
  const wide = useMedia('(min-width: 1024px)');
  const calm = useCalm();
  const { plan } = learn;
  const rec = learn.recommended;
  const [cur, setCur] = useState<TrackId>(rec);
  const [status, setStatus] = useState('');
  const rail = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const t = now[cur];
  const r = now[rec];
  const atRec = cur === rec;
  const heard = listeningOnly(sessions).length > 0;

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
        const b = k.getBoundingClientRect();
        const d = Math.abs(b.left + b.width / 2 - mid);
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

  const others = (
    <>
      <WeekCard days={week} showSounds={plan.listening || heard} />
      <HomeworkSlot />
      <RealLifeRow />
    </>
  );

  return (
    <div className={`${css.page} hub`}>
      <div className={css.bar}>
        <Logo height={24} />
      </div>
      <div className={css.body}>
        <section className={css.main} aria-labelledby="rec-title">
          <header className={css.top}>
            {atRec ? (
              <p className={css.hello}>{name ? `${name}님, ` : ''}{hello(sessions, plan.first, met)}</p>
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
            <h1 id="rec-title" ref={head} tabIndex={-1} className={css.title}>{atRec ? r.title : `${t.name} · ${t.title}`}</h1>
            <p className={css.why}>{atRec ? t.why : t.line}</p>
            {atRec && !plan.first && (
              <p className={css.meta}>
                <span>{todayMin >= goalMin ? <>오늘 <b>{todayMin}</b>분, 목표 채움</> : <>오늘 <b>{todayMin}</b>/{goalMin}분</>}</span>
              </p>
            )}
          </header>

          {wide ? (
            <div className={css.stage} data-track={cur} role="group" aria-label={`${t.name} 미리보기`}>
              <StageHead t={t} />
              <div className={css.live}><TrackLive key={cur} id={cur} learn={learn} size="lg" clockId="today-wide" chips /></div>
            </div>
          ) : (
            <div ref={rail} className={css.rail}>
              {order.map((id) => (
                <div key={id} data-id={id} className={css.stage} data-track={id} role="group" aria-label={`${now[id].name} 미리보기`} aria-hidden={id !== cur || undefined}>
                  <StageHead t={now[id]} />
                  {id === cur ? (
                    <div className={css.live}><TrackLive id={id} learn={learn} size="md" clockId={`today-${id}`} chips /></div>
                  ) : (
                    // 옆으로 엿보이는 카드도 실제 재료(작은 무대, 독화는 멈춘 3D 얼굴)를 그린다. 글자만 있는 회색 판으로 엿보였다(전문가 채점 2026-12-09)
                    <div className={css.live} data-peek inert><TrackLive id={id} learn={learn} size="sm" clockId={`today-peek-${id}`} /></div>
                  )}
                </div>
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

          {atRec && <p className={css.line}>{t.line}</p>}
          <Link to={t.to} className={css.go} viewTransition>
            <span>{t.go}</span>
            <ArrowRight size={20} weight="bold" aria-hidden />
          </Link>
          <p className={css.prog}>
            {t.name} {t.where}
            <span aria-hidden> · </span>
            {t.total ? <>{doneWord(t.id)} <b>{t.done}</b>/{t.total}</> : '처음 시작해요'}
            <Link to={`/practice?track=${cur}`} className={css.all}>{t.name} 단계 전체</Link>
          </p>

        </section>

        {/* 본문 아래 한 줄: '이렇게 맞췄어요' 또는 눈으로 먼저 쓸 도구 둘. PC에서는 두 칸 아래를 가로로 채운다
            (왼쪽 칸 안에 있을 때 오른쪽 칸보다 200px 길어 오른쪽 아래가 비었다, 전문가 채점 2026-12-09). 읽는 순서는 본문 바로 다음 */}
        {((atRec && rec === 'listen') || !plan.listening) && (
          <div className={css.below}>
            {atRec && rec === 'listen' && <div className={css.reasons}><Reasons plan={plan} /></div>}
            {!plan.listening && <div className={css.eyes}><EyesTools /></div>}
          </div>
        )}

        <aside className={css.side} aria-label="학습 종류와 이번 주">
          {wide && (
            <div className={css.minis} role="group" aria-label="학습 종류 넷">
              {order.map((id) => (
                <div key={id} className={css.mini} data-track={id} data-on={cur === id || undefined}>
                  <div className={css.miniLive} inert><TrackLive id={id} learn={learn} size="sm" clockId={`today-mini-${id}`} /></div>
                  <button type="button" className={css.miniText} aria-pressed={cur === id} onClick={() => pick(id)}>
                    {/* 한 줄: 이름(+추천) · 진도. 단계 이름은 고르면 무대 위에 보인다(사장님 "두꺼운 글씨 아래에 작은 글씨 설명 눈에 안 들어와") */}
                    <b>
                      {now[id].name}
                      {id === rec && <span className={css.miniRec}><span className="visually-hidden">, </span>추천</span>}
                    </b>
                    <span className="visually-hidden">, {now[id].where}, </span>
                    <span className={css.miniCount}>{now[id].total ? `${now[id].done}/${now[id].total}` : '처음'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
          {others}
        </aside>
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
