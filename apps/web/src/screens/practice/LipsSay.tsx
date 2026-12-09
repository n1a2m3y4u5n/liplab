import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { ArrowClockwise, ArrowRight, Eye, EyeSlash, Pause, Play } from '@phosphor-icons/react';
import { syllableAt, type Track } from '@liplab/avatar-motion';
import { Mover } from '../../components/lips/Mover';
import { useLipClock } from '../../components/lips/Stage';
import { useClockTracks, type Speed } from '../../components/lips/Transport';
import type { LipClock } from '../../components/lips/clock';
import { SubHead } from '../../components/practice/SubHead';
import { Segmented } from '../../components/ui/Segmented';
import { SAY_MAX, SAY_OUT, SAY_PAIRS, cleanSay, hasDropped, recentSays, rememberSay } from '../../lips/say';
import { looksSame } from '../../lips/visemes';
import sub from '../../components/practice/sub.module.css';
import css from './LipsSay.module.css';

const SPEEDS = [
  { value: 0.5 as Speed, label: '천천히' },
  { value: 1 as Speed, label: '보통' },
];

/**
 * 음절마다 뒤에 띄어쓰기가 오는지: 적은 말의 띄어쓰기를 음절 줄에 되살린다(전문가 채점 2026-12-09: '번호표뽑으셨어요'처럼
 * 붙어 보였다). 음절 수가 글자 수와 다르면 띄우지 않는다.
 */
function gapsAfter(text: string, n: number): boolean[] {
  const out: boolean[] = [];
  for (const ch of text) {
    if (ch === ' ') { if (out.length) out[out.length - 1] = true; } else out.push(false);
  }
  return out.length === n ? out : Array<boolean>(n).fill(false);
}

/** 말하는 말: 지금 소리 나는 음절에 보라 밑줄(매 프레임 React 렌더 없이) */
function Spoken({ clock, track, text }: { clock: LipClock; track: Track; text: string }) {
  const syl = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    let last = -9;
    return clock.subscribe((t) => {
      const tt = Math.min(t, track.duration);
      const k = syllableAt(track, tt);
      const during = k >= 0 || (tt > track.speech[0] && tt < track.speech[1]);
      const key = during ? k : -2;
      if (key === last) return;
      last = key;
      syl.current.forEach((el, i) => el?.setAttribute('data-s', !during ? 'rest' : i === k ? 'now' : i < k ? 'done' : 'next'));
    });
  }, [clock, track]);
  const gaps = gapsAfter(text, track.syllables.length);
  return (
    <span className={css.spoken} lang="ko">
      {track.syllables.map((y, i) => (
        <span key={i} ref={(el) => { syl.current[i] = el; }} data-s="rest" data-gap={gaps[i] || undefined}>{y.text}</span>
      ))}
    </span>
  );
}

/**
 * 아무 말 입모양(결정 0020, 사장님 2026-12-09 "신박하고 실속있는 것들로"): 적은 말을 3D 얼굴이 소리 없이 말한다.
 * 동료 이름, 내릴 역, 병원에서 들을 말처럼 수업에 없는 말을 미리 봐 둔다. 두 말을 나란히 견주면 입으로 같아 보이는지도
 * 바로 알려 준다(물·불처럼 입으로는 같은 짝). 주소(?text=…&vs=…)로 다른 화면에서 말을 채워 열 수 있다.
 */
export function LipsSay() {
  const [params, setParams] = useSearchParams();
  const a = cleanSay(params.get('text') ?? '') || '안녕하세요';
  const b = cleanSay(params.get('vs') ?? '');
  const [two, setTwo] = useState(Boolean(b));
  const [draftA, setDraftA] = useState(a);
  const [draftB, setDraftB] = useState(b);
  const [recent, setRecent] = useState(recentSays);
  const words = two && b ? [a, b] : [a];
  const { clock, playing } = useLipClock('say');
  const [speed, setSpeed] = useState<Speed>(0.5);
  const tracks = useClockTracks(clock, words, speed);
  const [go, setGo] = useState(0);
  // 글자 가리기: 입을 먼저 읽고 글자는 눌러서 확인한다(인출 연습, 전문가 채점 2026-12-09). 새 말을 고르면 다시 가려진다
  const [hide, setHide] = useState(false);
  const [shown, setShown] = useState(false);
  const idA = useId();
  const idB = useId();
  // 새 말을 고르면 처음부터 한 번 보여 준다
  useEffect(() => {
    if (go > 0) clock.restart();
  }, [go, clock]);

  const show = (x: string, y = '') => {
    const ca = cleanSay(x);
    const cb = cleanSay(y);
    if (!ca) return;
    setDraftA(ca);
    setDraftB(cb);
    setTwo(Boolean(cb));
    setParams(cb ? { text: ca, vs: cb } : { text: ca }, { replace: true, preventScrollReset: true });
    rememberSay(ca);
    if (cb) rememberSay(cb);
    setRecent(recentSays());
    setGo((n) => n + 1);
    setShown(false);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    show(draftA, two ? draftB : '');
  };
  const atEnd = !playing && clock.t >= clock.duration - 1e-3 && go > 0;
  const pair = words.length === 2;
  const alike = pair && looksSame(words[0]!, words[1]!);
  const dropped = hasDropped(draftA) || (two && hasDropped(draftB));

  return (
    <div className={sub.page}>
      <div className={css.inner}>
        <SubHead back={{ to: '/practice?track=lips', label: '학습' }} title="아무 말 입모양" />
        <div className={css.grid}>
          <form className={css.form} onSubmit={submit}>
            <label htmlFor={idA} className={css.label}>볼 말</label>
            {/* 보내기는 칸 안 오른쪽 끝의 둥근 아이콘(결정 0020: 칸 밖 남색 채운 단추를 없앰, 대화·학습과 같은 부품).
                두 말일 때는 아래 '견줄 말' 칸 안에 둔다. 보기·다시 보기는 얼굴 아래 단추 하나가 맡는다 */}
            <div className={css.inputRow}>
              <input
                id={idA}
                className={css.input}
                value={draftA}
                maxLength={SAY_MAX + 10}
                onChange={(e) => setDraftA(e.target.value)}
                placeholder="예: 김민지 선생님"
                autoComplete="off"
                enterKeyHint="go"
                lang="ko"
              />
              {!two && (
                <button type="submit" className={css.go} aria-label="이 말로 보기">
                  <ArrowRight size={22} weight="bold" aria-hidden />
                </button>
              )}
            </div>
            {two && (
              <>
                <label htmlFor={idB} className={css.label}>견줄 말</label>
                <div className={css.inputRow}>
                  <input
                    id={idB}
                    className={css.input}
                    value={draftB}
                    maxLength={SAY_MAX + 10}
                    onChange={(e) => setDraftB(e.target.value)}
                    placeholder="예: 김민희 선생님"
                    autoComplete="off"
                    enterKeyHint="go"
                    lang="ko"
                  />
                  <button type="submit" className={css.go} aria-label="두 말로 보기">
                    <ArrowRight size={22} weight="bold" aria-hidden />
                  </button>
                </div>
              </>
            )}
            {dropped && <p className={css.warn} role="status">한글만 입모양으로 바꿔요. 숫자·영문·기호는 빼고 보여 줘요.</p>}
            <div className={css.formRow}>
              <button type="button" className={css.toggle} aria-pressed={two} onClick={() => setTwo((v) => !v)}>
                {two ? '한 말만 보기' : '두 말 견주기'}
              </button>
            </div>
          </form>
          <section className={css.stageCol} aria-label="말하는 얼굴">
            <div className={css.stage} data-two={pair || undefined}>
              {tracks.map((t, i) => (
                <figure key={`${words[i]}-${i}`} className={css.face}>
                  <div className={css.mover}>
                    <Mover clock={clock} track={t!} label={`‘${words[i]}’를 말하는 입`} size="fill" onTap={() => clock.restart()} />
                  </div>
                  <figcaption className={css.cap}>
                    {hide && !shown
                      ? <button type="button" className={css.reveal} onClick={() => setShown(true)}><Eye size={20} weight="bold" aria-hidden />글자 보기</button>
                      : <Spoken clock={clock} track={t!} text={words[i]!} />}
                  </figcaption>
                </figure>
              ))}
            </div>
            {pair && (
              <p className={css.verdict} data-same={alike || undefined} role="status">
                {alike ? '입으로는 거의 같아요. 말의 흐름이나 상황으로 가려야 해요.' : '입으로 달라 보여요. 차이 나는 순간을 천천히 봐요.'}
              </p>
            )}
            <div className={css.controls}>
              <button
                type="button"
                className={css.play}
                onClick={() => (atEnd ? clock.restart() : clock.toggle())}
              >
                {playing ? <Pause size={20} weight="fill" aria-hidden /> : atEnd ? <ArrowClockwise size={20} weight="bold" aria-hidden /> : <Play size={20} weight="fill" aria-hidden />}
                {playing ? '멈추기' : atEnd ? '다시 보기' : '보기'}
              </button>
              <Segmented label="빠르기" value={speed} options={SPEEDS} onChange={setSpeed} />
              <button type="button" className={css.hideBtn} aria-pressed={hide} onClick={() => { setHide((v) => !v); setShown(false); }}>
                <EyeSlash size={20} weight="bold" aria-hidden />글자 가리기
              </button>
            </div>
          </section>

          <div className={css.picksCol}>

            <section className={css.picks} aria-labelledby="say-pairs">
              <h2 id="say-pairs" className={css.pickTitle}>입으로 헷갈리는 짝</h2>
              <ul className={css.chips}>
                {SAY_PAIRS.map(([x, y]) => (
                  <li key={x}>
                    <button type="button" className={css.chip} onClick={() => show(x, y)}>
                      {x}<i aria-hidden>·</i>{y}
                      <span className="visually-hidden"> 견주기</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <section className={css.picks} aria-labelledby="say-out">
              <h2 id="say-out" className={css.pickTitle}>밖에서 자주 듣는 말</h2>
              <ul className={css.chips}>
                {SAY_OUT.map((w) => (
                  <li key={w}><button type="button" className={css.chip} onClick={() => show(w)}>{w}</button></li>
                ))}
              </ul>
            </section>
            {recent.length > 0 && (
              <section className={css.picks} aria-labelledby="say-recent">
                <h2 id="say-recent" className={css.pickTitle}>최근에 본 말</h2>
                <ul className={css.chips}>
                  {recent.map((w) => (
                    <li key={w}><button type="button" className={css.chip} data-quiet onClick={() => show(w)}>{w}</button></li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
