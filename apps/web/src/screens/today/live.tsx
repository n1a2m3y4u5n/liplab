import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SpeakerHigh } from '@phosphor-icons/react';
import { useLipClock } from '../../components/lips/Stage';
import { Mover } from '../../components/lips/Mover';
import { useClockTracks } from '../../components/lips/Transport';
import { syllableMoment } from '../../components/lips/tracks';
import { loadText } from '../../components/onboarding/checkAudio';
import { spectralBars, SpectralWave, type SpecBar } from '../../components/onboarding/SpectralWave';
import { usePlayer } from '../../components/onboarding/usePlayer';
import { useCalm } from '../../components/ui/useCalm';
import { LIP_LESSONS } from '../../data/curriculum';
import { SCENES, sceneById } from '../practice/scenes';
import type { TrackId } from '../../learn/core';
import type { Plan } from '../../session/plan';
import type { Learn } from '../../learn/tracks';
import { LIP_CONTENT } from '../../lips/content';
import { cleanSay } from '../../lips/say';
import css from './live.module.css';

/**
 * 세 시안(무대·줄 보드·코치)이 같이 쓰는 '살아 있는 미리보기'. 카드에 설명을 쓰는 대신 그 학습의 실제 재료를
 * 그 자리에서 만져 보게 한다: 듣기는 음절을 눌러 소리와 소리 모양, 독화는 실사 3D 얼굴(정식 빌드는 입술 선화),
 * 말하기는 목표 띠와 높낮이 선(본보기), 상황 대화는 병원에서 듣게 될 말.
 * 크기: lg(무대), md(카드), sm(작은 미리보기, 누를 것 없음)
 */
export type LiveSize = 'sm' | 'md' | 'lg';

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';

/** 글자 하나를 말할 음절: 자음은 ‘ㅏ’를 붙이고(ㅅ → 사), 모음은 ‘ㅇ’을 앞에(ㅗ → 오) */
export function syllableFor(jamo: string): string | null {
  const c = CHO.indexOf(jamo);
  if (c >= 0) return String.fromCharCode(0xac00 + c * 588);
  const v = JUNG.indexOf(jamo);
  if (v >= 0) return String.fromCharCode(0xac00 + 11 * 588 + v * 28);
  return null;
}

/** 오늘 듣기에서 구별할 음절: 지난번에 바꿔 들은 짝이 있으면 그 짝, 없으면 오늘 단계의 글자로 만든 음절 */
export function listenSylls({ plan }: { plan: Plan }): string[] {
  const c = plan.confusion;
  if (c) return [c.answer, c.picked];
  return plan.step.focus.split('·').map((s) => syllableFor(s.trim())).filter((s): s is string => !!s).slice(0, 3);
}

/** 독화에서 지금 볼 수업과 그 수업의 낱말 */
export function lipsNow(learn: Pick<Learn, 'tracks'>) {
  const key = learn.tracks.lips.next?.key ?? '';
  const lesson = LIP_LESSONS.find((l) => key.endsWith(`:${l.id}`)) ?? LIP_LESSONS[0]!;
  const words = LIP_CONTENT[lesson.id]?.words ?? ['우유'];
  return { lesson, word: words[0]!, words };
}

/** 상황 대화에서 다음 수업의 장면(병원 → 은행 → 회의 → 전화). 다 했으면 병원 */
export function talkNow(learn: Pick<Learn, 'tracks'>) {
  const id = (learn.tracks.talk.next?.key ?? '').replace(/^talk:/, '');
  return sceneById(id) ?? SCENES.hospital;
}

/** 소리 모양에서 첫소리(자음) 구간: 처음부터 낮은 소리(모음)가 또렷해지기 전까지, 전체에서의 비율 */
function onsetShare(bars: SpecBar[]): number {
  const i = bars.findIndex((b) => b.band === 'low' && b.h > 0.3);
  return i > 0 ? i / bars.length : 0;
}

/** 듣기: 음절마다 실제 소리 모양을 미리 그려 두고, 누르면 그 칸이 소리 나며 모양 위로 재생 선이 지나간다 */
/** marks: 첫소리 구간 꺾쇠(칸이 넉넉할 때만) */
export function ListenLive({ sylls, size = 'md', marks = false }: { sylls: string[]; size?: LiveSize; marks?: boolean }) {
  const { pb, playing, play } = usePlayer();
  const [cur, setCur] = useState<string | null>(null);
  const [bufs, setBufs] = useState<Record<string, AudioBuffer | null>>({});
  useEffect(() => {
    let live = true;
    for (const s of sylls)
      loadText(s, ['f1', 'm1'])
        .then((b) => live && setBufs((m) => ({ ...m, [s]: b })))
        .catch(() => live && setBufs((m) => ({ ...m, [s]: null })));
    return () => {
      live = false;
    };
  }, [sylls]);
  // 막대 수는 칸 크기에 맞춘다(좁은 칸에 28개면 막대가 1px로 얇아져 검게 보였다)
  const bins = size === 'lg' ? 32 : size === 'md' ? 20 : 14;
  const bars = useMemo(() => Object.fromEntries(Object.entries(bufs).map(([k, b]) => [k, b ? spectralBars(b, bins) : null])), [bufs, bins]);
  const hear = async (s: string) => {
    const b = bufs[s];
    if (!b) return;
    setCur(s);
    await play(b);
  };
  const small = size === 'sm';
  const waveH = size === 'lg' ? 96 : small ? 26 : 50;
  return (
    <div className={css.listen} data-size={size}>
      <div className={css.sylls} role={small ? undefined : 'group'} aria-label={small ? undefined : '두 소리를 눌러 들어 보기'}>
        {sylls.map((s) => {
          const b = bars[s];
          const on = b ? onsetShare(b) : 0;
          const inner = (
            <>
              <span className={css.sylWave} aria-hidden>
                {b ? <SpectralWave bars={b} playback={cur === s ? pb : null} height={waveH} label="" /> : <i className={css.sylWait} />}
                {marks && !small && on > 0.08 && on < 0.75 && (
                  <span className={css.onset} style={{ width: `${on * 100}%` }} />
                )}
              </span>
              <b className={css.sylText}>{s}</b>
              {marks && <SpeakerHigh className={css.sylIcon} size={20} weight="fill" aria-hidden />}
            </>
          );
          return small ? (
            <span key={s} className={css.syl}>{inner}</span>
          ) : (
            <button
              key={s}
              type="button"
              className={css.syl}
              data-on={(cur === s && playing) || undefined}
              disabled={bufs[s] === null}
              onClick={() => void hear(s)}
              aria-label={`‘${s}’ 들어 보기`}
            >
              {inner}
            </button>
          );
        })}
      </div>
      {!small && (
        <div className={css.listenFoot}>
          {/* 역할 없는 span의 aria-label은 읽히지 않는다(접근성 3차 채점, ARIA 1.2): 뜻은 숨은 글로, 보이는 범례는 숨긴다.
              항목마다 줄바꿈 없이, 좁으면 항목 단위로 다음 줄로(글자 200%) */}
          <span className={css.legend}>
            <span className="visually-hidden">소리 모양 색: 보라는 높은 소리, 노랑은 중간 소리, 주황은 낮은 소리</span>
            <span className={css.legendItem} aria-hidden><i data-b="high" />높은</span>
            <span className={css.legendItem} aria-hidden><i data-b="mid" />중간</span>
            <span className={css.legendItem} aria-hidden><i data-b="low" />낮은 소리</span>
          </span>
          <span>기계 생성 음성</span>
        </div>
      )}
    </div>
  );
}

/** 독화: 실사 3D 얼굴이 낱말의 첫 모음 순간에 서 있고, 누르면 한 번 말한다. 낱말이 여럿이면 아래 칩으로 골라 본다 */
export function LipsLive({ words, id, chips = false, still: stillOnly = false }: { words: string[]; id: string; chips?: boolean; still?: boolean }) {
  const { clock, playing } = useLipClock(id);
  const [word, setWord] = useState(words[0]!);
  const [track] = useClockTracks(clock, [word], 1);
  const still = useMemo(() => syllableMoment(track!, 0), [track]);
  const pending = useRef(false);
  useLayoutEffect(() => {
    if (!playing && !pending.current) clock.seek(still);
  }, [clock, still, playing]);
  useEffect(() => {
    if (!pending.current) return;
    pending.current = false;
    clock.seek(0);
    clock.play();
  }, [clock, track]);
  const say = (w: string) => {
    if (w === word) {
      if (playing) return;
      clock.seek(0);
      clock.play();
      return;
    }
    pending.current = true;
    setWord(w);
  };
  return (
    <div className={css.lips} data-chips={chips || undefined}>
      <div className={css.lipsFace}>
        <Mover clock={clock} track={track!} size="fill" made={chips} label={stillOnly ? `‘${word}’를 소리 없이 말하는 입` : `‘${word}’를 소리 없이 말하는 입, 눌러서 보기`} onTap={stillOnly ? undefined : () => say(word)} />
        {!chips && <span className={css.lipsWord} aria-hidden>{word}</span>}
        {chips && !playing && <span className={css.lipsHint} aria-hidden>눌러서 입 보기 · 소리 없음</span>}
      </div>
      {chips && (
        <div className={css.lipsChips} role="group" aria-label="낱말 골라 입 보기">
          {words.slice(0, 4).map((w) => (
            <button key={w} type="button" className={css.lipsChip} aria-pressed={w === word} onClick={() => say(w)}>
              {w}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** 말하기: 목표 크기 띠 안을 지나는 목소리 선. 본보기 그림이며, 누르면 선이 처음부터 다시 그려진다 */
export function SpeakLive({ size = 'md' }: { size?: LiveSize }) {
  const calm = useCalm();
  const [run, setRun] = useState(0);
  const pic = (
    <>
      {/* 띠를 키우고 본보기 선은 처음부터 끝까지 띠 안에(전문가 채점: 선이 띠 밖에서 시작해 '작게 말하라'로 읽혔다) */}
      <svg viewBox="0 0 320 140" preserveAspectRatio="none" aria-hidden>
        <rect x="0" y="28" width="320" height="84" rx="16" className={css.band} />
        <path key={run} d="M8 84 C40 80 58 60 92 56 S150 74 182 58 S246 44 312 54" pathLength={1} className={css.voice} data-draw={(!calm && run > 0) || undefined} />
        <circle cx="312" cy="54" r="6" className={css.dot} />
      </svg>
      <span className={css.speakTag}>알맞은 크기 띠</span>
      {size !== 'sm' && <span className={css.speakNote}>본보기 · 눌러서 다시 그리기</span>}
      {size !== 'sm' && <span className="visually-hidden">, 목소리 선이 띠 안을 지나요</span>}
    </>
  );
  if (size === 'sm') return <div className={css.speak} data-size={size}>{pic}</div>;
  return (
    <button type="button" className={css.speak} data-size={size} onClick={() => setRun((r) => r + 1)}>
      {/* 접근 이름은 보이는 글 그대로(음성 조작으로 부를 수 있게, WCAG 2.5.3) */}
      {pic}
    </button>
  );
}

/** 상황 대화 무대의 3D 얼굴: 그 말을 소리 없이 말한다. 멈춰 있을 때는 첫 음절 순간에 서 있고, 누르면 처음부터 */
function TalkFace({ text, id }: { text: string; id: string }) {
  const { clock, playing } = useLipClock(id);
  const [track] = useClockTracks(clock, [cleanSay(text)], 1);
  const still = useMemo(() => syllableMoment(track!, 0), [track]);
  useLayoutEffect(() => {
    if (!playing) clock.seek(still);
  }, [clock, still, playing]);
  return (
    <Mover clock={clock} track={track!} size="fill" label={`‘${text}’를 소리 없이 말하는 입, 눌러서 보기`} onTap={() => { clock.seek(0); clock.play(); }} />
  );
}

/**
 * 상황 대화: 다음 수업 장면에서 처음 듣는 말, 열쇠 낱말에 밑줄. 큰 무대에서는 3D 얼굴이 그 말을 한다(빈 무대를 재료로).
 * 전화 장면은 입이 안 보이므로 얼굴 없이 말만 크게 둔다. 예전에는 늘 병원 첫 문장이라 다음 수업이 회의일 때 아래 제목과 어긋났다.
 */
export function TalkLive({ learn, size = 'md', clockId }: { learn: Pick<Learn, 'tracks'>; size?: LiveSize; clockId?: string }) {
  const scene = talkNow(learn);
  const { text, key, part } = scene.phrases[0]!;
  const i = text.indexOf(key);
  const face = size !== 'sm' && !scene.call;
  return (
    <figure className={css.talk} data-size={size} data-face={face || undefined}>
      {face && <div className={css.talkFace}><TalkFace text={text} id={`${clockId ?? `talk-${size}`}-talk`} /></div>}
      <figcaption>{scene.title} {part}에서 듣게 될 말</figcaption>
      <p>
        “{text.slice(0, i)}<u>{key}</u>{text.slice(i + key.length)}”
      </p>
    </figure>
  );
}

/** 학습 종류 하나의 살아 있는 미리보기 */
export function TrackLive({ id, learn, size = 'md', clockId, chips }: { id: TrackId; learn: Pick<Learn, 'tracks' | 'plan'>; size?: LiveSize; clockId?: string; chips?: boolean }) {
  if (id === 'listen') return <ListenLive sylls={listenSylls(learn)} size={size} marks={chips || size === 'lg'} />;
  if (id === 'lips') return <LipsLive words={lipsNow(learn).words} id={clockId ?? `concept-${size}`} chips={chips} still={size === 'sm'} />;
  if (id === 'speak') return <SpeakLive size={size} />;
  return <TalkLive learn={learn} size={size} clockId={clockId} />;
}
