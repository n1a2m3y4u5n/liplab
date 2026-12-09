import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from '@phosphor-icons/react';
import { useMedia } from '../../components/onboarding/useMedia';
import { useCalm } from '../../components/ui/useCalm';
import { doneWord, type TrackId } from '../../learn/core';
import { josa } from '../../lib/josa';
import { listeningOnly, usePractice } from '../../state/practice';
import { useConcept, type NextReview, type TrackNow } from './data';
import { TrackLive } from './live';
import { EyesTools, HomeworkSlot, Reasons, RealLifeRow, WeekCard, hello } from './parts';
import css from './Today.module.css';

/**
 * 오늘 (결정 0019, 시안 A '무대'): 오늘 할 것의 실제 재료가 화면의 주인공이다. 제목은 오늘 추천, 바로 밑에 왜 이걸
 * 권하는지 한 줄. 학습 종류는 무대 아래 단추 넷으로 둘러보고(휴대폰은 옆으로 밀어도 된다), 시작 단추는 보고 있는 종류를
 * 시작한다. 다른 종류를 보는 동안에는 제목·설명·단추가 그 종류로 바뀌고 위에 '오늘 추천 … 돌아가기' 띠가 선다.
 * 그 아래(휴대폰)·옆(PC)에 이렇게 맞췄어요, 이번 주, 숙제, 실생활 체크.
 * h1이 맨 위(다른 탭 h1과 같은 높이, 휴대폰 로고 없음). 인사와 오늘 분, '돌아가기'는 이유 한 줄 아래 한 줄(전문가 3차 채점).
 * 오늘 목표를 채운 날은 매듭을 짓는다: 제목 '오늘 목표를 채웠어요', 다시 나올 짝 한 줄, 주 단추는 '복습 n짝 미리 듣기'
 * (없으면 '내일 할 것 보기'), '5분 더'는 테두리 단추로 내린다(학습과학 3차 채점).
 * 사장님 2026-12-09 "좀 혁신적인 UI면 좋겠는데 / 막 직관적으로 들어오는 구조는 아닌듯" → 시안 셋, 페르소나 7명 채점 세 번,
 * "우선 A로 가보자".
 */
export function Today() {
  const { learn, name, now, order, week, todayMin, goalMin, met, tomorrow, pairs } = useConcept();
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
  // 오늘 목표를 채운 날의 듣기 추천: 매듭(제목·예보·단추)
  const metDay = atRec && rec === 'listen' && met && !plan.first;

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

  // 이유 한 줄 아래 한 줄: 인사 + 오늘 분(추천을 보는 동안). 다른 종류를 보는 동안에는 '오늘 추천 … 돌아가기'
  const greet = metDay
    ? <>{name ? `${name}님, ` : ''}오늘 <b className="num">{todayMin}</b>분 연습했어요</>
    : <>
        {name ? `${name}님, ` : ''}{hello(sessions, plan.first, met)}
        {!plan.first && <>{' · '}오늘 <b className="num">{todayMin}</b>{met ? '' : `/${goalMin}`}분</>}
      </>;

  return (
    <div className={`${css.page} hub`}>
      <div className={css.body}>
        <section className={css.main} aria-labelledby="rec-title">
          <header className={css.top}>
            <h1 id="rec-title" ref={head} tabIndex={-1} className={css.title}>{metDay ? '오늘 목표를 채웠어요' : atRec ? r.title : `${t.name} · ${t.title}`}</h1>
            <p className={css.why}>{metDay ? restLine(tomorrow, r.title) : atRec ? t.why : t.line}</p>
            {atRec ? (
              <p className={css.meta}><span>{greet}</span></p>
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
          </header>

          {wide ? (
            <div className={css.stage} data-track={cur} role="group" aria-label={`${t.name} 미리보기`}>
              <StageHead t={t} count={cur === 'listen' ? pairs.step : null} />
              <div className={css.live}><TrackLive key={cur} id={cur} learn={learn} size="lg" clockId="today-wide" chips /></div>
            </div>
          ) : (
            <div ref={rail} className={css.rail}>
              {order.map((id) => (
                <div key={id} data-id={id} className={css.stage} data-track={id} role="group" aria-label={`${now[id].name} 미리보기`} aria-hidden={id !== cur || undefined}>
                  <StageHead t={now[id]} count={id === 'listen' ? pairs.step : null} />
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

          {/* 듣기는 무대의 '첫소리' 꺾쇠가 이미 그 말을 해서 무대 아래 설명 줄을 두지 않는다(디자이너 3차 채점) */}
          {atRec && t.id !== 'listen' && <p className={css.line}>{t.line}</p>}
          {metDay ? (
            <div className={css.acts}>
              <Link to={tomorrow ? '/practice/review' : '/practice?track=listen'} className={css.go} viewTransition>
                <span>{tomorrow ? <>복습 <span className="num">{tomorrow.n}</span>짝 미리 듣기</> : '내일 할 것 보기'}</span>
                <ArrowRight size={20} weight="bold" aria-hidden />
              </Link>
              <Link to={t.to} className={css.goMore} viewTransition>{t.go}</Link>
            </div>
          ) : (
            <Link to={t.to} className={css.go} viewTransition>
              <span>{t.go}</span>
              <ArrowRight size={20} weight="bold" aria-hidden />
            </Link>
          )}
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
            {atRec && rec === 'listen' && <div className={css.reasons}><Reasons plan={plan} tomorrow={tomorrow} /></div>}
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
                    {/* 한 줄: 이름(+추천) · 세는 것의 이름과 진도('익숙해진 수업 0/15'. 학습과학·리서처 3차 채점: 이름 없는 숫자) */}
                    <b>
                      {now[id].name}
                      {id === rec && <span className={css.miniRec}><span className="visually-hidden">, </span>추천</span>}
                    </b>
                    <span className="visually-hidden">, {now[id].where}, </span>
                    <span className={css.miniCount}>
                      {now[id].total ? <>{doneWord(id)} <b className="num">{now[id].done}</b>/{now[id].total}</> : '처음'}
                    </span>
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

/** 목표를 채운 날 제목 아래 한 줄: 다음에 다시 나올 짝(마침 화면 예보와 같은 계산), 없으면 내일 이어서 할 수업 */
function restLine(next: NextReview | null, title: string): string {
  if (!next) return `내일은 ‘${title}’${josa(title, '을', '를')} 이어서 해요. 오늘은 쉬어도 좋아요.`;
  const [a, b] = next.pair;
  return `${next.when} ‘${a}/${b}’${next.n > 1 ? ` 등 ${next.n}짝이` : '가'} 다시 나와요. 잊을 때쯤 다시 들어요.`;
}

/** 무대 머리 한 줄: 종류와 지금 단계. 듣기는 오른쪽에 지금 수업의 '익숙한 짝 1/3' */
function StageHead({ t, count }: { t: TrackNow; count: { familiar: number; total: number } | null }) {
  return (
    <div className={css.stageHead}>
      <span className={css.where}><b>{t.name}</b> {t.where}</span>
      {count && count.total > 0 && (
        <span className={css.stageCount}>익숙한 짝 <b className="num">{count.familiar}</b>/{count.total}</span>
      )}
    </div>
  );
}
