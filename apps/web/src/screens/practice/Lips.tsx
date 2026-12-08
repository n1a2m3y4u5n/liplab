import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { motion } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { ArrowClockwise, CaretRight, Pause, Play } from '@phosphor-icons/react';
import { LIP_LESSONS, MOUTH, type LipLesson, type MouthShape } from '../../data/curriculum';
import { Mouth, MouthProfile, PostureMeter, lerpShape } from '../../components/practice/Mouth';
import { PageHead } from '../../components/ui/PageHead';
import page from '../../components/practice/page.module.css';
import css from './Lips.module.css';

const EXAMPLE: Record<string, string> = {
  ㅁ: '마', ㅂ: '바', ㅍ: '파', ㅗ: '오', ㅜ: '우', ㅠ: '유', ㅣ: '이', ㅡ: '으', ㅔ: '에', ㅐ: '애',
  ㅏ: '아', ㅓ: '어', ㅅ: '사', ㅈ: '자', ㅊ: '차', ㄱ: '가', ㅋ: '카', ㅎ: '하', ㅇ: '앙',
};

function PreviewBadge() {
  return <span className={page.badge}><i />미리보기 · 언어재활사 검수 전</span>;
}

function LessonList({ current }: { current?: string }) {
  return (
    <ol className={css.lessons} aria-label="입모양 수업 6개">
      {LIP_LESSONS.map((l) => (
        <li key={l.id}>
          <Link to={`/practice/lips/${l.id}`} className={css.lesson} aria-current={current === l.id ? 'page' : undefined} viewTransition>
            <span className={`${css.lessonN} mono`}>{l.n}</span>
            <span className={css.lessonText}>
              <b>{l.title}</b>
              <small>{l.jamo.join(' · ')}{l.seen ? ' · 봤어요' : ''}</small>
            </span>
            <span className={css.lessonMouth} aria-hidden><Mouth jamo={l.jamo[l.id === 'round' ? 1 : 0]} size={54} measure={false} label={false} face={false} /></span>
            <CaretRight size={18} aria-hidden className={css.chev} />
          </Link>
        </li>
      ))}
    </ol>
  );
}

function Meters({ s, jamo }: { s: MouthShape; jamo: string }) {
  return (
    <div className={css.meters}>
      <PostureMeter label="벌림" value={s.closed ? 0 : s.open} />
      <PostureMeter label="둥글기" value={s.round} />
      <PostureMeter label="내밀기" value={s.protrude} />
      {jamo !== 'ㅠ' && <PostureMeter label="옆으로" value={Math.max(0, (s.width - 0.3) / 0.65)} />}
    </div>
  );
}

function Column({ l, jamo }: { l: LipLesson; jamo: string }) {
  const s = MOUTH[jamo];
  const glide = l.glide?.[jamo];
  return (
    <div className={css.col}>
      <div className={css.colHead}>
        <b className={css.big}>{jamo}</b>
        <span className={css.ex}>{EXAMPLE[jamo]}</span>
        {glide && <span className={css.glide}><span>{glide[0]}</span>→<span>{glide[1]}</span></span>}
      </div>
      <div className={css.views}>
        <Mouth jamo={jamo} ghost={glide ? MOUTH[glide[0]] : undefined} size={220} label={false} title={`${jamo} 앞모습${glide ? `, 점선은 시작 모양 ${glide[0]}` : ''}`} />
        <div className={css.profile}>
          <MouthProfile jamo={jamo} />
          <span>옆모습</span>
        </div>
      </div>
      <Meters s={s} jamo={jamo} />
      <p className={css.colNote}>{l.notes[jamo]}</p>
    </div>
  );
}

/** Keyframes for the placeholder player: rest → each jamo (glides pass through their start shape). */
function sequence(l: LipLesson) {
  const keys: { label: string; shape: MouthShape; hold: number }[] = [{ label: '쉼', shape: MOUTH.neutral, hold: 0.3 }];
  for (const j of l.jamo) {
    const glide = l.glide?.[j];
    if (glide) keys.push({ label: glide[0], shape: MOUTH[glide[0]], hold: 0.15 });
    keys.push({ label: j, shape: MOUTH[j], hold: 0.7 });
    keys.push({ label: '쉼', shape: MOUTH.neutral, hold: 0.25 });
  }
  return keys;
}
const MOVE = 0.42; // seconds between keys at 1×
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function Player({ l }: { l: LipLesson }) {
  const reduce = useCalm();
  const keys = useMemo(() => sequence(l), [l]);
  const [rate, setRate] = useState<0.5 | 0.75 | 1>(0.75);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const raf = useRef(0);
  // timeline: each key = move-in + hold
  const spans = keys.map((k, i) => ({ start: 0, move: i === 0 ? 0 : MOVE, hold: k.hold }));
  let acc = 0;
  spans.forEach((s) => { s.start = acc; acc += s.move + s.hold; });
  const total = acc;

  const shapeAt = useCallback((time: number) => {
    for (let i = spans.length - 1; i >= 0; i--) {
      if (time >= spans[i].start) {
        const into = time - spans[i].start;
        if (i > 0 && into < spans[i].move) return { shape: lerpShape(keys[i - 1].shape, keys[i].shape, ease(into / spans[i].move)), key: i };
        return { shape: keys[i].shape, key: i };
      }
    }
    return { shape: keys[0].shape, key: 0 };
  }, [keys, spans]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  useEffect(() => { cancelAnimationFrame(raf.current); setPlaying(false); setT(0); }, [l.id]);

  const play = () => {
    cancelAnimationFrame(raf.current);
    if (reduce) {
      // step through postures without tweening
      setPlaying(true);
      let i = 0;
      const step = () => {
        i++;
        if (i >= keys.length) { setPlaying(false); return; }
        setT(spans[i].start + spans[i].move);
        raf.current = window.setTimeout(step, (keys[i].hold + MOVE) * 1000 / rate) as unknown as number;
      };
      setT(0);
      raf.current = window.setTimeout(step, 400) as unknown as number;
      return;
    }
    setPlaying(true);
    const t0 = performance.now();
    const from = t >= total ? 0 : t;
    const tick = (now: number) => {
      const nt = from + ((now - t0) / 1000) * rate;
      if (nt >= total) { setT(total); setPlaying(false); return; }
      setT(nt);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  const pause = () => { cancelAnimationFrame(raf.current); clearTimeout(raf.current); setPlaying(false); };

  const { shape, key } = shapeAt(Math.min(t, total));
  const label = keys[key].label;
  return (
    <section className={`${css.player} sq`} aria-labelledby="player-h">
      <div className={css.playerHead}>
        <h2 id="player-h">움직임으로 보기</h2>
        <span className={page.badge} data-tone="quiet">2D 그림 · 소리 없음</span>
      </div>
      <div className={css.stage}>
        <div className={css.stageMouth}>
          <Mouth jamo={label === '쉼' ? 'ㅇ' : label} shape={shape} size={260} label={false} measure={false} title={`지금 모양: ${label}`} />
        </div>
        <div className={css.now} aria-live="polite">
          <b>{label === '쉼' ? '—' : label}</b>
          <span>{label === '쉼' ? '쉬는 입' : `${EXAMPLE[label] ?? ''}`}</span>
        </div>
      </div>
      <div className={css.timeline} aria-hidden>
        <span className={css.timeFill} style={{ transform: `scaleX(${Math.min(1, t / total)})` }} />
        {keys.map((k, i) => k.label !== '쉼' && (
          <span key={i} className={css.mark} data-on={key === i || undefined} style={{ left: `${((spans[i].start + spans[i].move) / total) * 100}%` }}>{k.label}</span>
        ))}
      </div>
      <div className={css.controls}>
        <motion.button
          type="button" className={`${css.playBtn} sq`} onClick={playing ? pause : play}
          whileTap={reduce ? undefined : { scale: 0.96 }} transition={{ type: 'spring', stiffness: 520, damping: 38 }}
        >
          {playing ? <Pause size={22} weight="fill" aria-hidden /> : t >= total ? <ArrowClockwise size={22} weight="bold" aria-hidden /> : <Play size={22} weight="fill" aria-hidden />}
          {playing ? '멈추기' : t >= total ? '한 번 더 보기' : '순서대로 보기'}
        </motion.button>
        <div className={page.seg} role="radiogroup" aria-label="빠르기">
          {([0.5, 0.75, 1] as const).map((r) => (
            <button key={r} type="button" role="radio" aria-checked={rate === r} onClick={() => setRate(r)} className="mono">{r}×</button>
          ))}
        </div>
      </div>
      <p className={page.note}>
        이 자리에 <b>3D 얼굴</b>이 들어와요. 언어재활사 검수와 알아보기 실험을 마치면 실제 얼굴이 같은 순서로 말해요. 지금 그림은 입모양 순서만 보여 주는 대략적인 모양이에요.
      </p>
    </section>
  );
}

export function Lips() {
  const { lesson: id } = useParams();
  const reduce = useCalm();
  const l = LIP_LESSONS.find((x) => x.id === id);
  const [pick, setPick] = useState(0);
  useEffect(() => setPick(0), [id]);

  if (!l) {
    return (
      <div className={page.page}>
        <PageHead back={{ to: '/practice', label: '연습' }} title="입모양 수업" lead="듣기의 힌트로 쓰는 '보는 법' 6가지예요. 모든 입모양에는 글자를 함께 보여 줘요." actions={<PreviewBadge />} />
        <div className={css.indexGrid}>
          <LessonList />
          <p className={`${page.note} ${css.indexNote}`}>입모양만으로 구별되지 않는 소리도 있어요. 6번 수업에서 그 한계를 솔직하게 다뤄요.</p>
        </div>
      </div>
    );
  }

  const j = l.jamo[Math.min(pick, l.jamo.length - 1)];
  return (
    <div className={page.page}>
      <PageHead
        back={{ to: '/practice/lips', label: '입모양 수업' }}
        code={`${l.n}/6`}
        title={<>{l.title} <span className={css.titleJamo}>{l.jamo.join('·')}</span></>}
        lead={l.summary}
        actions={<PreviewBadge />}
      />
      <div className={css.grid}>
        <aside className={css.side}>
          <LessonList current={l.id} />
        </aside>
        <div className={css.main}>
          {l.limit && <p className={`${css.limit} sq`}>{l.limit}</p>}

          {/* desktop/tablet: columns side by side */}
          <motion.section className={`${css.compare} sq`} data-n={l.jamo.length} aria-label={`${l.jamo.join(', ')} 나란히 비교`} {...enter(1, reduce)}>
            {l.jamo.map((x) => <Column key={x} l={l} jamo={x} />)}
          </motion.section>

          {/* phone: compact strip to compare, then one at a time */}
          <motion.section className={`${css.compact} sq`} aria-label={`${l.jamo.join(', ')} 나란히 비교`} {...enter(1, reduce)}>
            <div className={css.strip} role="tablist" aria-label="자세히 볼 소리">
              {l.jamo.map((x, i) => (
                <button key={x} type="button" role="tab" aria-selected={i === pick} className={css.stripItem} onClick={() => setPick(i)}>
                  <Mouth jamo={x} ghost={l.glide?.[x] ? MOUTH[l.glide[x][0]] : undefined} size={96} measure={false} label={false} face={false} />
                  <b>{x}</b>
                </button>
              ))}
            </div>
            <div className={css.detail} role="tabpanel">
              <Column l={l} jamo={j} />
            </div>
          </motion.section>

          <motion.div {...enter(2, reduce)}><Player l={l} /></motion.div>
        </div>
      </div>
    </div>
  );
}
