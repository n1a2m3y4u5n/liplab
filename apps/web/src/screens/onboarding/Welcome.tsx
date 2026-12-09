import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLipClock } from '../../components/lips/Stage';
import { Mover } from '../../components/lips/Mover';
import { useClockTracks } from '../../components/lips/Transport';
import { syllableMoment } from '../../components/lips/tracks';
import { Link, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { useCalm } from '../../components/ui/useCalm';
import { ArrowRight, Pause, Play } from '@phosphor-icons/react';
import { Logo } from '../../components/Logo';
import { loadText } from '../../components/onboarding/checkAudio';
import { SpectralWave, spectralBars } from '../../components/onboarding/SpectralWave';
import { useMedia } from '../../components/onboarding/useMedia';
import { usePlayer } from '../../components/onboarding/usePlayer';
import css from './Welcome.module.css';

const GREETING = '안녕하세요 반가워요';
const EASE = [0.22, 1, 0.36, 1] as const;
const MIN = 180;
const MAX = 9000;
const pos = (hz: number) => ((Math.log10(hz) - Math.log10(MIN)) / (Math.log10(MAX) - Math.log10(MIN))) * 100;
const RULER = [250, 500, 1000, 2000, 4000, 8000];
const BANDS = [['low', 180, 900, '낮은 소리'], ['mid', 900, 3500, '중간 소리'], ['high', 3500, 9000, '높은 소리']] as const;

/**
 * What the app actually does, on the first screen: a real greeting, drawn as bars coloured by pitch (v4: no card
 * around it, one tinted stage, as big as the column allows).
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
      <div className={`${css.stage} sq`}>
        <p className={css.phrase}>‘{GREETING}’</p>
        <div className={css.wave}>
          <SpectralWave bars={bars} playback={pb} height={wide ? 240 : tablet ? 190 : 128} label={`‘${GREETING}’의 소리 모양`} />
        </div>
        <div className={css.ruler} aria-hidden>
          <div className={css.ticks}>
            {RULER.map((hz) => (
              <span key={hz} style={{ left: `${pos(hz)}%` }}><em className="num">{hz >= 1000 ? `${hz / 1000}k` : hz}</em></span>
            ))}
            <b>Hz</b>
          </div>
          <div className={css.bands}>
            {BANDS.map(([b, lo, hi, name]) => (
              <div key={b} data-b={b} style={{ width: `${pos(hi) - pos(lo)}%` }}><i /><span>{name}</span></div>
            ))}
          </div>
        </div>
        <div className={css.stageFoot}>
          <motion.button
            type="button"
            className={`${css.play} sq`}
            onClick={() => (playing ? stop() : buf && play(buf, -8))}
            disabled={!buf}
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 520, damping: 38 }}
          >
            {playing ? <Pause size={20} weight="fill" aria-hidden /> : <Play size={20} weight="fill" aria-hidden />}
            {playing ? '멈추기' : failed ? '소리를 불러오지 못했어요' : '인사 들어 보기'}
          </motion.button>
          <span className={css.voice}>기계 생성 음성, 여성 1</span>
          <span className="visually-hidden" role="status" aria-live="polite">{playing ? '재생 중' : ''}</span>
        </div>
      </div>
      <figcaption className={css.caption}>‘세’의 ㅅ처럼 쉬익 하는 높은 소리는 보라로, 모음처럼 울리는 낮은 소리는 주황으로 보여요.</figcaption>
    </figure>
  );
}

/* ── what else the app does: four small previews drawn like the real screens (pictures, not a list of words) ── */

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

/**
 * 독화 소개: 수업과 같은 말하는 입(개발·데모는 실사 3D 얼굴, 정식 빌드는 입술 선화)이 ‘우유’의 첫 모음 순간에 서 있고,
 * 누르면 한 번 말한다. 두상 캡처 사진은 쓰지 않는다(사장님 2026-12-09).
 */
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
  { pic: <ListenPic />, name: '듣고 고르기', line: '비슷한 소리를 듣고 골라요' },
  { pic: <LipsPic />, name: '독화', line: '소리 없이 말하는 입을 보고 알아들어요' },
  { pic: <SpeakPic />, name: '말하고 견줘 보기', line: '내 목소리 높낮이를 겹쳐 보고 참고 점수를 받아요' },
  { pic: <CardPic />, name: '대화 카드', line: '상대에게 큰 글자로 바로 보여 줘요' },
];

export function Welcome() {
  const reduce = useCalm();
  const fromPractice = useSearchParams()[0].get('from') === 'practice'; // sent here by Session: not set up yet
  const enter = (i: number) => ({
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { delay: 0.06 * i, duration: 0.56, ease: EASE },
  });

  // phone dock: shown until the in-page call to action is on screen (then one button, not two)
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
    <div className={css.page}>
      <header className={css.top}>
        <Logo height={26} />
        <Link to="/me/account?mode=login" className={css.account}>이미 계정이 있어요</Link>
      </header>

      <main className={css.main}>
        {/* phone: title, the sound, then the button (display: contents); desk: words and button left, the sound right */}
        <div className={css.lead}>
          <motion.section className={css.intro} aria-labelledby="welcome-title" {...enter(0)}>
            <h1 id="welcome-title" className={css.title}>소리가 보이는<br />연습실</h1>
            <p className={css.lede}>말소리를 모양과 색으로 보여 주며, 귀가 소리에 익숙해지도록 함께 연습해요.</p>
          </motion.section>

          <motion.div ref={ctaRef} className={css.cta} {...enter(2)}>
            {fromPractice && <p className={css.ask}>연습은 답에 맞춰 골라요. 먼저 2분만 물어볼게요</p>}
            <Link to="/onboarding/name" className={`${css.go} sq`} viewTransition>
              내 연습 시작점 찾기 <ArrowRight size={20} weight="bold" aria-hidden />
            </Link>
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
              <li key={f.name}>
                <div className={`${css.pic} sq`} aria-hidden>{f.pic}</div>
                <b>{f.name}</b>
                <span>{f.line}</span>
              </li>
            ))}
          </ul>
          <p className={css.not}>청력검사가 아니에요. 병원 진료나 수어를 대신하지 않아요.</p>
        </motion.section>
      </main>
      <footer className={css.dock} data-hide={ctaSeen || undefined} aria-hidden={ctaSeen || undefined}>
        <Link to="/onboarding/name" className={`${css.go} sq`} viewTransition tabIndex={ctaSeen ? -1 : undefined}>
          내 연습 시작점 찾기 <ArrowRight size={20} weight="bold" aria-hidden />
        </Link>
      </footer>
    </div>
  );
}
