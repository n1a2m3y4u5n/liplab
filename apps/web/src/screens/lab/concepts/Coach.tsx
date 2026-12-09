import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from '@phosphor-icons/react';
import { m as motion } from 'motion/react';
import { useCalm } from '../../../components/ui/useCalm';
import type { TrackId } from '../../../learn/core';
import { useConcept } from '../../today/data';
import { TrackLive } from '../../today/live';
import { ConceptBar } from './ConceptBar';
import css from './Coach.module.css';

/**
 * 시안 C '코치': 앱이 큰 글씨 말풍선 하나로 오늘 할 것을 권하고(이유도 그 말풍선 안에), 바로 밑 카드에서 들어 보거나
 * 입을 본다. 답 단추로 시작하거나 다른 학습으로 바꾼다. 바꾸면 말풍선이 새 제안으로 바뀌고(대화가 쌓이지 않는다),
 * 지나온 선택은 한 줄로 남는다. 청각장애인에게 익숙한 문자 대화의 모양.
 */
export function ConceptCoach() {
  const { learn, name, now, order, days, todayMin, goalMin } = useConcept();
  const calm = useCalm();
  const rec = learn.recommended;
  const [trail, setTrail] = useState<TrackId[]>([rec]);
  const cur = trail[trail.length - 1]!;
  const t = now[cur];
  const head = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (trail.length > 1) head.current?.focus();
  }, [trail]);

  const ask = (id: TrackId) => setTrail((ts) => [...ts.filter((x) => x !== id), id]);
  const enter = (i: number) =>
    calm ? {} : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.06 * i, duration: 0.36, ease: [0.22, 1, 0.36, 1] as const } };
  const first = trail.length === 1;

  return (
    <div className={css.page}>
      <ConceptBar at="c" />
      <div className={css.layout}>
        <div className={css.chat}>
          <ul className={css.places} aria-label="내 자리">
            {order.map((id) => {
              const n = now[id];
              const pct = n.total ? Math.round((n.done / n.total) * 100) : 0;
              return (
                <li key={id} data-on={cur === id || undefined}>
                  <b>{n.name}{cur === id && <span className="visually-hidden"> (지금)</span>}</b>
                  <small>{n.total ? `${n.done}/${n.total}` : '처음'}</small>
                  <span className={css.bar} aria-hidden><i style={{ width: `${pct}%` }} /></span>
                </li>
              );
            })}
          </ul>

          {trail.length > 1 && (
            <p className={css.trail}>
              <span className="visually-hidden">지나온 선택: </span>
              {trail.map((id, i) => (
                <span key={id}>{i > 0 && <span aria-hidden> → </span>}{now[id].name}</span>
              ))}
            </p>
          )}

          <motion.div key={cur} className={css.bot} {...enter(0)}>
            <h1 ref={head} tabIndex={-1} className={css.say}>
              {first ? (
                <>{name ? `${name}님, ` : ''}오늘은 <b>{t.title}</b>{josa(t.title)} 해 볼까요?</>
              ) : (
                <>좋아요. <b>{t.title}</b>부터 볼까요?</>
              )}
            </h1>
            <p className={css.why}>{t.why}</p>
            {(
              <p className={css.meta}>
                이번 주 <b>{days}</b>일째 · {todayMin >= goalMin ? <>오늘 <b>{todayMin}</b>분, 목표 채움</> : <>오늘 <b>{todayMin}</b>/{goalMin}분</>}
              </p>
            )}
          </motion.div>

          <motion.div key={`card-${cur}`} className={css.card} data-track={cur} {...enter(1)}>
            <div className={css.cardLive}><TrackLive id={cur} learn={learn} size="md" clockId={`coach-${cur}`} chips /></div>
            <p className={css.cardCap}>{capFor(cur)}</p>
          </motion.div>

          <div className={css.replies} role="group" aria-label="답하기">
            <Link to={t.to} className={css.yes} viewTransition>
              <span>좋아요, {t.go}</span>
              <ArrowRight size={18} weight="bold" aria-hidden />
            </Link>
            <div className={css.others} role="group" aria-label="다른 학습 할래요">
              <span className={css.othersLabel} aria-hidden>다른 학습</span>
              {order.filter((id) => id !== cur).map((id) => (
                <button key={id} type="button" className={css.other} onClick={() => ask(id)} aria-label={`${now[id].name} 할래요`}>
                  {now[id].name}
                </button>
              ))}
            </div>
          </div>
        </div>

        <aside className={css.side} aria-label="학습 종류 넷">
          <h2 className={css.sideTitle}>내 자리</h2>
          <ul className={css.sideList}>
            {order.map((id) => {
              const n = now[id];
              const pct = n.total ? Math.round((n.done / n.total) * 100) : 0;
              return (
                <li key={id}>
                  <button type="button" className={css.place} aria-pressed={cur === id} onClick={() => cur !== id && ask(id)}>
                    <b>{n.name}{id === rec && <span className={css.recTag}>추천</span>}</b>
                    <small>{n.where} · {n.total ? `${n.done}/${n.total}` : '처음'}</small>
                    <span className={css.bar} aria-hidden><i style={{ width: `${pct}%` }} /></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </div>
  );
}

/** 받침이 있으면 '을', 없으면 '를' */
function josa(w: string) {
  const c = w.charCodeAt(w.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return '를';
  return (c - 0xac00) % 28 ? '을' : '를';
}

function capFor(id: TrackId) {
  if (id === 'listen') return '두 글자를 눌러 들어 보고 첫소리 부분을 견줘 봐요.';
  if (id === 'lips') return '얼굴을 누르면 소리 없이 입만 움직여요. 아래 낱말을 골라 봐요.';
  if (id === 'speak') return '보라 띠 안에 목소리가 머물게 말해요. 그림은 본보기예요.';
  return '병원 접수에서 처음 듣게 될 말이에요. 밑줄 친 말이 열쇠예요.';
}
