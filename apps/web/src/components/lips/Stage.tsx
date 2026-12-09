import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { emptyParams, evaluate, syllableAt, type Track } from '@liplab/avatar-motion';
import { posture, type MouthParams } from '../../lips/geometry';
import { useCalm } from '../ui/useCalm';
import { LipClock } from './clock';
import { MouthFront, MouthSide, type FaceHandle } from './Face';
import { Face3D, hasWebGL, type Camera3D } from './Face3D';
import { Head3DMover, want3d } from './head3d';
import { segmentAt, segmentJamo, segmentNote, syllableMoment } from './tracks';
import css from './Stage.module.css';

/** A clock owned by a component: stops when the component goes away; `playing` re-renders on play/pause only. */
export function useLipClock(name = '') {
  const [clock] = useState(() => new LipClock());
  useEffect(() => {
    // DEV: screenshot flows find a mounted clock by name and seek it to engine-computed moments (_tools/shot/flow-lips.mjs)
    if (import.meta.env.DEV && name) ((globalThis as { __lips?: Record<string, LipClock> }).__lips ??= {})[name] = clock;
    return () => clock.dispose();
  }, [clock, name]);
  const playing = useSyncExternalStore(clock.onState, clock.isPlaying, () => false);
  const looping = useSyncExternalStore(clock.onState, clock.isLooping, () => false);
  return { clock, playing, looping };
}

const METERS = [
  { key: 'open', label: '벌림' },
  { key: 'round', label: '둥글기' },
  { key: 'protrude', label: '내밀기' },
  { key: 'spread', label: '옆으로' },
] as const;

type StageProps = {
  clock: LipClock;
  track: Track;
  /** what the picture shows, for screen readers ("'바다'를 말하는 입, 앞모습과 옆모습") */
  label: string;
  /** front + side (default) or front only */
  view?: 'both' | 'front';
  size?: 'lg' | 'md';
  /** the word under the mouth, the sounding syllable marked, and a plain note of what to look at */
  caption?: 'full' | 'word' | 'none';
  /** live 5-step meters (벌림 · 둥글기 · 내밀기 · 옆으로) */
  meters?: boolean;
  /** hide the written word (practice: the learner reads the lips, not the caption) */
  hideWord?: boolean;
  /** a name above the stage in comparisons ('정답', '고른 것') */
  tag?: string;
  /** phone width: front view only (two mouths side by side in practice feedback) */
  narrowFront?: boolean;
  /** player controls inside the stage, between the caption and the meters (kept within reach on a phone) */
  children?: ReactNode;
  /** a click on the picture plays / pauses (pointer convenience; the keyboard path is the play button) */
  tapToPlay?: () => void;
  /** the drawing (default) or the procedural 3D head (미리보기), with its camera */
  face?: '2d' | '3d';
  camera?: Camera3D;
};

/**
 * One mouth on a clock: every frame evaluates the track and redraws both views through their handles. Captions and
 * meters change only when what they show changes (syllable, segment, meter step), never with a React render.
 */
export function LipStage({ clock, track, label, view = 'both', size = 'lg', caption = 'full', meters = false, hideWord = false, tag, narrowFront = false, children, tapToPlay, face = '2d', camera = 'front' }: StageProps) {
  const calm = useCalm();
  // 3D needs WebGL; without it (or if the context is lost) the drawing comes back with a short note
  const [can3d, setCan3d] = useState(true);
  const show3d = face === '3d' && can3d && hasWebGL();
  // 실사 3D 얼굴(메타휴먼)이 있으면 선화 대신 그것으로 보인다(사장님 2026-12-09 "독화는 왜 그림만 남은거임").
  // 준비될 때까지는 선화를 보이고, 실패하면 선화가 남는다. 옆모습 그림은 3D에서는 쓰지 않는다.
  const [mh, setMh] = useState<'off' | 'loading' | 'ready'>(() => (face !== '3d' && want3d() ? 'loading' : 'off'));
  const front = useRef<FaceHandle>(null);
  const side = useRef<FaceHandle>(null);
  const root = useRef<HTMLElement>(null);
  const syl = useRef<(HTMLSpanElement | null)[]>([]);
  const jamo = useRef<HTMLElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  const meterEls = useRef<(HTMLElement | null)[]>([]);
  // the first picture (and the still frame before playing): wherever the clock already is
  const initial = useMemo(() => evaluate(track, Math.min(clock.t, track.duration)), [track, clock]);

  useEffect(() => {
    const out = emptyParams();
    let lastSyl = -9;
    let lastSeg = -9;
    let lastMeter = '';
    const off = clock.subscribe((t) => {
      const tt = Math.min(t, track.duration);
      evaluate(track, tt, out);
      front.current?.draw(out);
      side.current?.draw(out);
      if (caption !== 'none') {
        const k = syllableAt(track, tt);
        const after = tt >= track.speech[1];
        if (k !== lastSyl) {
          // before and after the word every syllable is plain ink; while it sounds, the one being said is marked
          const during = k >= 0 || (tt > track.speech[0] && !after);
          syl.current.forEach((el, i) => el?.setAttribute('data-s', !during ? 'rest' : i === k ? 'now' : i < k ? 'done' : 'next'));
          lastSyl = k;
        }
        if (caption === 'full') {
          const si = segmentAt(track, tt);
          if (si !== lastSeg) {
            const s = track.segments[si];
            const j = segmentJamo(s);
            if (jamo.current) {
              jamo.current.textContent = j ?? '';
              jamo.current.toggleAttribute('hidden', !j);
            }
            if (note.current) note.current.textContent = segmentNote(s) ?? (tt < track.speech[0] ? '입을 다물고 시작해요' : '입을 다물고 끝나요');
            lastSeg = si;
          }
        }
      }
      if (meters) {
        const m = posture(out);
        const steps = METERS.map((x) => step(m[x.key]));
        const key = steps.join('');
        if (key !== lastMeter) {
          steps.forEach((n, i) => {
            const el = meterEls.current[i];
            if (!el) return;
            el.setAttribute('data-n', String(n));
            el.setAttribute('aria-valuenow', String(n));
            el.setAttribute('aria-valuetext', `${METERS[i]!.label} 5단계 중 ${n}`);
          });
          lastMeter = key;
        }
      }
    });
    const unobserve = root.current ? clock.observe(root.current) : () => undefined;
    return () => {
      off();
      unobserve();
    };
    // show3d: the drawing remounts when the learner comes back to it and needs this frame drawn
  }, [clock, track, caption, meters, show3d]);

  return (
    <figure ref={root} className={css.stage} data-size={size} data-view={view} data-narrow={narrowFront ? 'front' : undefined} data-face={show3d || mh !== 'off' ? '3d' : undefined} aria-label={label}>
      {tag && <span className={css.tag}>{tag}</span>}
      <div className={css.views} onClick={tapToPlay} data-tap={tapToPlay ? '' : undefined}>
        {show3d ? (
          <Face3D clock={clock} track={track} camera={camera} calm={calm} onUnavailable={() => setCan3d(false)} />
        ) : mh !== 'off' && Head3DMover ? (
          <div className={css.front} data-mh>
            {mh !== 'ready' && <MouthFront params={initial} handle={front} />}
            <Suspense fallback={null}>
              <Head3DMover clock={clock} track={track} onState={(s) => setMh(s === 'ready' ? 'ready' : 'off')} />
            </Suspense>
          </div>
        ) : (
          <>
            <div className={css.front}>
              <MouthFront params={initial} handle={front} />
            </div>
            {view === 'both' && (
              <div className={css.side}>
                <MouthSide params={initial} handle={side} />
                <span className={css.sideLabel} aria-hidden>옆모습</span>
              </div>
            )}
          </>
        )}
      </div>
      {face === '3d' && !show3d && <p className={css.note3d}>이 기기에서는 3D 얼굴을 그릴 수 없어서 그림으로 보여 줘요.</p>}
      {caption !== 'none' && (
        <figcaption className={css.caption}>
          {!hideWord && (
            <span className={css.word} lang="ko">
              {track.syllables.map((y, i) => (
                <span key={i} ref={(el) => { syl.current[i] = el; }} data-s="rest">{y.text}</span>
              ))}
            </span>
          )}
          {caption === 'full' && (
            <span className={css.now} aria-hidden>
              <b ref={jamo} className={css.jamo} hidden />
              <span ref={note}>입을 다물고 시작해요</span>
            </span>
          )}
        </figcaption>
      )}
      {children}
      {meters && <Meters params={initial} refs={meterEls} />}
    </figure>
  );
}

const step = (v: number) => Math.max(1, Math.min(5, Math.round(v * 4) + 1));

/** Four 5-step meters of the mouth's posture (벌림 · 둥글기 · 내밀기 · 옆으로). Static unless a stage passes `refs`. */
export function Meters({ params, refs }: { params: MouthParams; refs?: { current: (HTMLElement | null)[] } }) {
  const m = posture(params);
  return (
    <div className={css.meters}>
      {METERS.map((x, i) => {
        const n = step(m[x.key]);
        return (
          <span
            key={x.key}
            ref={refs ? (el) => { refs.current[i] = el; } : undefined}
            className={css.meter}
            role="meter"
            aria-label={x.label}
            aria-valuemin={1}
            aria-valuemax={5}
            aria-valuenow={n}
            aria-valuetext={`${x.label} 5단계 중 ${n}`}
            data-n={n}
          >
            <span>{x.label}</span>
            <span className={css.meterTicks} aria-hidden><i /><i /><i /><i /><i /></span>
          </span>
        );
      })}
    </div>
  );
}

/**
 * The tick motif as a timeline: one tall tick per syllable at the moment its vowel shows best, a hairline that fills
 * as the word plays. A picture only (stepping is the 앞 음절 / 다음 음절 buttons: short words put two syllables closer
 * than a finger). Updates by transform only.
 */
export function SyllableRuler({ clock, track }: { clock: LipClock; track: Track }) {
  const fill = useRef<HTMLSpanElement>(null);
  useEffect(
    () =>
      clock.subscribe((t) => {
        if (fill.current) fill.current.style.transform = `scaleX(${Math.min(1, t / Math.max(0.01, track.duration)).toFixed(4)})`;
      }),
    [clock, track],
  );
  return (
    <div className={css.ruler} aria-hidden>
      <span className={css.rail}>
        <span ref={fill} className={css.fill} />
      </span>
      {track.syllables.map((y, k) => (
        <span key={k} className={css.tick} style={{ left: `${(syllableMoment(track, k) / track.duration) * 100}%` }}>
          <i />
          <span>{y.text}</span>
        </span>
      ))}
    </div>
  );
}

/** Previous / next syllable from the clock's current time (−1 / +1). */
export function stepSyllable(clock: LipClock, track: Track, dir: -1 | 1): number {
  const t = clock.t;
  const marks = track.syllables.map((_, k) => syllableMoment(track, k));
  let k = dir > 0 ? marks.findIndex((m) => m > t + 0.01) : marks.map((m, i) => [m, i] as const).filter(([m]) => m < t - 0.01).at(-1)?.[1] ?? -1;
  if (k < 0) k = dir > 0 ? 0 : marks.length - 1;
  clock.pause();
  clock.seek(marks[k]!);
  return k;
}
