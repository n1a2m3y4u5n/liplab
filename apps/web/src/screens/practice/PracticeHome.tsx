import { Link } from 'react-router';
import { motion } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { CaretRight } from '@phosphor-icons/react';
import { CONTRASTS, HOSPITAL, LIP_LESSONS, PACKS, SPEAK_UNITS, UNITS } from '../../data/curriculum';
import { DUE_TODAY, REVIEW, STATS, TODAY, addDays, daysBetween } from '../../data/history';
import { today } from '../../data/mock';
import { BAND_VAR } from '../../components/charts/useWidth';
import { ListenPath } from '../../components/practice/ListenPath';
import { Mouth } from '../../components/practice/Mouth';
import { PageHead } from '../../components/ui/PageHead';
import page from '../../components/practice/page.module.css';
import css from './PracticeHome.module.css';

const mastered = CONTRASTS.filter((x) => STATS[x.id].state === 'mastered').length;
const placed = CONTRASTS.filter((x) => STATS[x.id].state === 'placed').length;
const practicing = CONTRASTS.filter((x) => STATS[x.id].state === 'practicing').length;
const heard = HOSPITAL.phrases.filter((p) => p.heard > 0).length;
const seenLessons = LIP_LESSONS.filter((l) => l.seen).length;

function ListenTicks() {
  return (
    <span className={css.ticks} aria-hidden>
      {UNITS.map((u) => (
        <span key={u.id} className={css.tickGroup}>
          {CONTRASTS.filter((x) => x.unit === u.id).map((x) => (
            <i key={x.id} data-s={STATS[x.id].state} style={{ ['--c' as string]: BAND_VAR[x.band] }} />
          ))}
        </span>
      ))}
    </span>
  );
}

function Tracks() {
  const reduce = useCalm();
  return (
    <motion.ul className={css.tracks} aria-label="연습 트랙" {...enter(1, reduce)}>
      <li>
        <a href="#listen-path" className={css.track}>
          <span className={css.trackName}><b>듣기</b><span className={page.badge} data-tone="quiet">주 트랙</span></span>
          <span className={`${css.trackCount} mono`}>{mastered + placed}<i>/</i>{CONTRASTS.length}</span>
          <span className={css.trackDesc}>소리만 듣고 구별해요. 대조 단위 <b className="num">{mastered}</b>개 숙달, <b className="num">{practicing}</b>개 연습 중이에요.</span>
          <span className={css.trackViz}><ListenTicks /></span>
        </a>
      </li>
      <li>
        <Link to="/practice/lips/round" className={css.track}>
          <span className={css.trackName}><b>입모양</b><span className={page.badge} data-tone="quiet"><i />미리보기</span></span>
          <span className={`${css.trackCount} mono`}>{seenLessons}<i>/</i>{LIP_LESSONS.length}</span>
          <span className={css.trackDesc}>입술로 보이는 것과 안 보이는 것을 나눠 봐요.</span>
          <span className={`${css.trackViz} ${css.mouths}`} aria-hidden>
            {LIP_LESSONS.map((l) => (
              <span key={l.id} data-seen={l.seen || undefined}><Mouth jamo={l.jamo[0]} size={46} measure={false} label={false} face={false} /></span>
            ))}
          </span>
        </Link>
      </li>
      <li>
        <Link to="/practice/speak/S2" className={css.track}>
          <span className={css.trackName}><b>말하기</b><span className={page.badge} data-tone="quiet">선택 · 참고용</span></span>
          <span className={`${css.trackCount} mono`}>{SPEAK_UNITS.filter((s) => s.ready).length}<i>/</i>{SPEAK_UNITS.length}</span>
          <span className={css.trackDesc}>목소리 크기와 높낮이를 눈으로 보며 말해요.</span>
          <span className={`${css.trackViz} ${css.units}`} aria-hidden>
            {SPEAK_UNITS.map((s) => <i key={s.id} data-ready={s.ready || undefined} className="mono">{s.id}</i>)}
          </span>
        </Link>
      </li>
      <li>
        <Link to="/practice/situations/hospital" className={css.track}>
          <span className={css.trackName}><b>대화 준비</b></span>
          <span className={`${css.trackCount} mono`}>{PACKS.filter((p) => p.ready).length}<i>/</i>{PACKS.length}</span>
          <span className={css.trackDesc}>병원 팩 표현 <b className="num">{HOSPITAL.phrases.length}</b>개 중 <b className="num">{heard}</b>개를 들었어요.</span>
          <span className={`${css.trackViz} ${css.packs}`} aria-hidden>
            {PACKS.map((p) => (
              <i key={p.id} data-ready={p.ready || undefined} style={p.ready ? { ['--f' as string]: `${(heard / HOSPITAL.phrases.length) * 100}%` } : undefined} />
            ))}
          </span>
        </Link>
      </li>
    </motion.ul>
  );
}

function ReviewRow() {
  const reduce = useCalm();
  const counts = Array.from({ length: 14 }, (_, i) =>
    REVIEW.filter((c) => (i === 0 ? daysBetween(c.due, TODAY) >= 0 : daysBetween(c.due, addDays(TODAY, i)) === 0)).length);
  const max = Math.max(...counts);
  return (
    <motion.div {...enter(2, reduce)}>
      <Link to="/practice/review" className={`${css.review} sq`}>
        <span className={css.reviewText}>
          <b>복습 카드 <span className="num">{DUE_TODAY.length}</span>장</b>
          <small>오늘 연습 사이사이에 섞여 나와요</small>
        </span>
        <span className={css.reviewTicks} aria-label={`앞으로 14일 복습: 오늘 ${counts[0]}장`}>
          {counts.map((n, i) => <i key={i} data-today={i === 0 || undefined} style={{ height: `${Math.max(2, (n / max) * 28)}px` }} />)}
        </span>
        <CaretRight size={18} aria-hidden className={css.chev} />
      </Link>
    </motion.div>
  );
}

export function PracticeHome() {
  const reduce = useCalm();
  return (
    <div className={page.page}>
      <PageHead
        title="연습"
        lead={<>듣기가 주 트랙이에요. 단원은 앱이 추천하지만, <b>직접 골라도 돼요.</b></>}
      />
      <div className={css.grid}>
        <div className={css.colTracks}>
          <Tracks />
          <ReviewRow />
        </div>
        <motion.section id="listen-path" className={css.colPath} aria-labelledby="path-title" {...enter(3, reduce)}>
          <div className={page.blockHead}>
            <h2 id="path-title">듣기 길</h2>
            <span className={page.meta}>L0–L7 · 숙달 <b className="num">{mastered}</b> · 건너뜀 <b className="num">{placed}</b> · 전체 <b className="num">{CONTRASTS.length}</b> 대조 단위</span>
          </div>
          <ul className={css.legend} aria-label="표시 방법">
            <li><i data-s="mastered" />숙달</li>
            <li><i data-s="practicing" />연습 중</li>
            <li><i data-s="new" />아직</li>
            <li className={css.legendBands}><b /><b /><b />아래 색 = 그 소리의 높낮이</li>
          </ul>
          <ListenPath current="L3" focus={today.focus} focusIds={['s', 'j', 'ch']} />
        </motion.section>
      </div>
    </div>
  );
}
