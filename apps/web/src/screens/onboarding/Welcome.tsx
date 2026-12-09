import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowRight, Pause, Play } from '@phosphor-icons/react';
import { useLipClock } from '../../components/lips/Stage';
import { Mover } from '../../components/lips/Mover';
import { useClockTracks } from '../../components/lips/Transport';
import { syllableMoment } from '../../components/lips/tracks';
import { Logo } from '../../components/Logo';
import { Button, ButtonLink } from '../../components/ui/Button';
import { useCalm } from '../../components/ui/useCalm';
import { loadText } from '../../components/onboarding/checkAudio';
import { SpectralWave, spectralBars } from '../../components/onboarding/SpectralWave';
import { useMedia } from '../../components/onboarding/useMedia';
import { usePlayer } from '../../components/onboarding/usePlayer';
import css from './Welcome.module.css';

const GREETING = '안녕하세요 반가워요';
const EASE = [0.22, 1, 0.36, 1] as const;
/** 막대 색의 뜻(막대 자체는 시간 순서의 소리 모양이라 Hz 눈금은 두지 않는다, 결정 0017) */
const BANDS = [['low', '낮은 소리'], ['mid', '중간 소리'], ['high', '높은 소리']] as const;

/**
 * 첫 화면의 소리 무대(v6 Framed Sheet):
 * 실제 인사말을 음향 높낮이 색 막대로 보여 주고 바로 들어 볼 수 있다.
 */
function Specimen() {
  const [buf, setBuf] = useState<AudioBuffer | null>(null);
  const [failed, setFailed] = useState(false);
  const { pb, playing, play, stop } = usePlayer();
  const tablet = useMedia('(min-width: 600px)');
  const wide = useMedia('(min-width: 1024px)');
  const bars = useMemo(() => (buf ? spectralBars(buf, wide ? 60 : tablet ? 72 : 48) : null), [buf, wide, tablet]);

  useEffect(() => {
    let live = true;
    loadText(GREETING, ['f1', 'm1'])
      .then((b) => live && setBuf(b))
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, []);

  return (
    <figure className={css.specimen} data-playing={playing || undefined}>
      <div className={css.stage}>
        <div className={css.stageHead}>
          <p className={css.phrase}>‘{GREETING}’</p>
          <span className={css.voice}>기계 생성 음성, 여성 1</span>
        </div>
        <div className={css.wave}>
          <SpectralWave bars={bars} playback={pb} height={wide ? 220 : tablet ? 180 : 128} label={`‘${GREETING}’의 소리 모양`} />
        </div>
        <div className={css.stageFoot}>
          <Button
            variant="secondary"
            size="md"
            icon={playing ? <Pause size={18} weight="fill" aria-hidden /> : <Play size={18} weight="fill" aria-hidden />}
            onClick={() => (playing ? stop() : buf && play(buf, -8))}
            disabled={!buf}
          >
            {playing ? '멈추기' : failed ? '소리를 불러오지 못했어요' : '인사 들어 보기'}
          </Button>
          <ul className={css.bands} aria-label="막대 색의 뜻">
            {BANDS.map(([b, name]) => (
              <li key={b} data-b={b}><i aria-hidden />{name}</li>
            ))}
          </ul>
          <span className="visually-hidden" role="status" aria-live="polite">{playing ? '재생 중' : ''}</span>
        </div>
      </div>
    </figure>
  );
}

/* ── 립랩에서 하는 일 4종 미리보기 ── */

const LISTEN_BARS = [0.35, 0.62, 0.9, 0.78, 0.55, 0.3, 0.2, 0.42, 0.7, 0.95, 0.8, 0.5, 0.28];
const LISTEN_BAND = ['high', 'high', 'high', 'mid', 'low', 'low', 'low', 'low', 'low', 'low', 'low', 'low', 'low'];

function ListenPic() {
  return (
    <div className={css.listenPic}>
      <div className={css.miniWave}>
        {LISTEN_BARS.map((h, i) => <i key={i} data-b={LISTEN_BAND[i]} style={{ height: `${h * 100}%` }} />)}
      </div>
      <div className={css.miniOpts}><span>사</span><span data-on>자</span><span>차</span></div>
    </div>
  );
}

function LipsPic() {
  const { clock, playing } = useLipClock('welcome');
  const [track] = useClockTracks(clock, ['우유'], 1);
  const still = useMemo(() => syllableMoment(track!, 0), [track]);
  useLayoutEffect(() => {
    if (!playing) clock.seek(still);
  }, [clock, still, playing]);
  return (
    <div className={css.lipsPic}>
      <Mover
        clock={clock}
        track={track!}
        size="fill"
        label="‘우유’를 말하는 입, 눌러서 보기"
        onTap={() => {
          if (playing) return;
          clock.seek(0);
          clock.play();
        }}
      />
      <span className={css.lipsChip}>우유</span>
    </div>
  );
}

function SpeakPic() {
  return (
    <div className={css.speakPic}>
      <svg viewBox="0 0 200 90" preserveAspectRatio="none">
        <path className={css.speakBand} d="M0 50 C30 38 55 28 85 32 S140 56 200 42 L200 68 C140 82 110 58 85 56 S30 66 0 74 Z" />
        <path className={css.speakLine} d="M6 64 C30 52 55 42 85 44 S138 64 176 56" />
      </svg>
      <span className={css.score}>참고 점수 <b className="num">82</b></span>
    </div>
  );
}

function CardPic() {
  return (
    <div className={css.cardPic}>
      <p>천천히<br />말해 주세요</p>
    </div>
  );
}

const FEATURES = [
  { pic: <ListenPic />, name: '듣기', line: '비슷한 소리를 듣고 골라요' },
  { pic: <LipsPic />, name: '독화', line: '소리 없이 말하는 입을 보고 알아들어요' },
  { pic: <SpeakPic />, name: '말하기', line: '내 목소리 높낮이를 눈으로 봐요' },
  { pic: <CardPic />, name: '대화 카드', line: '상대에게 큰 글자로 바로 보여 줘요' },
];

export function Welcome() {
  const reduce = useCalm();
  const fromPractice = useSearchParams()[0].get('from') === 'practice';
  const enter = (i: number) => ({
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    transition: { delay: 0.05 * i, duration: 0.4, ease: EASE },
  });

  const ctaRef = useRef<HTMLDivElement>(null);
  const [ctaSeen, setCtaSeen] = useState(false);
  useEffect(() => {
    const el = ctaRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setCtaSeen(!!e?.isIntersecting), { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div className={css.shell}>
      <div className={css.sheet}>
        <header className={css.top}>
          <div className={css.topInner}>
            <Logo height={24} />
            <ButtonLink to="/me/account?mode=login" variant="quiet" size="md">
              이미 계정이 있어요
            </ButtonLink>
          </div>
        </header>

        <main className={css.main}>
          <div className={css.lead}>
            <motion.section className={css.intro} aria-labelledby="welcome-title" {...enter(0)}>
              <h1 id="welcome-title" className={css.title}>소리가 보이는<br />연습실</h1>
              <p className={css.lede}>말소리를 모양과 색으로 보여 주며, 귀가 소리에 익숙해지도록 함께 연습해요.</p>
            </motion.section>

            <motion.div ref={ctaRef} className={css.cta} {...enter(2)}>
              {fromPractice && <p className={css.ask}>연습은 답에 맞춰 골라요. 먼저 2분만 물어볼게요</p>}
              <ButtonLink
                to="/onboarding/name"
                variant="primary"
                size="lg"
                className={css.go}
                iconEnd={<ArrowRight size={18} weight="bold" aria-hidden />}
                viewTransition
              >
                내 연습 시작점 찾기
              </ButtonLink>
              <p className={css.meta}>질문 <span className="num">11</span>개, <span className="num">2</span>분쯤 걸려요. 답은 이 기기에만 저장돼요.</p>
            </motion.div>
          </div>

          <motion.div className={css.specWrap} {...enter(1)}>
            <Specimen />
          </motion.div>

          <motion.section className={css.features} aria-labelledby="features-title" {...enter(3)}>
            <h2 id="features-title" className={css.featTitle}>립랩에서 하는 일</h2>
            <ul className={css.featList}>
              {FEATURES.map((f) => (
                <li key={f.name} className={css.feat}>
                  <div className={css.pic} aria-hidden>{f.pic}</div>
                  <p className={css.featText}><b>{f.name}</b> {f.line}</p>
                </li>
              ))}
            </ul>
            <p className={css.not}>청력검사가 아니에요. 병원 진료나 수어를 대신하지 않아요.</p>
          </motion.section>
        </main>
      </div>

      <footer className={css.dock} data-hide={ctaSeen || undefined} aria-hidden={ctaSeen || undefined}>
        <ButtonLink
          to="/onboarding/name"
          variant="primary"
          size="lg"
          block
          iconEnd={<ArrowRight size={18} weight="bold" aria-hidden />}
          viewTransition
          tabIndex={ctaSeen ? -1 : undefined}
        >
          내 연습 시작점 찾기
        </ButtonLink>
      </footer>
    </div>
  );
}
