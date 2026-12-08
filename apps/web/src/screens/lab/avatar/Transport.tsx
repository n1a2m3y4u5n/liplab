import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from '@phosphor-icons/react';
import { segmentAt, syllableAt, type Track } from '@liplab/avatar-motion';
import type { Player } from './player';
import css from './AvatarLab.module.css';

/** Which jamo of syllable k is sounding at t (onset/release → onset, glide/nucleus → vowel, coda → last). */
function jamoIndex(track: Track, k: number, t: number): number {
  if (k < 0) return -1;
  const seg = track.segments[segmentAt(track, t)];
  const syl = track.syllables[k]!;
  if (!seg || seg.syl !== k) return -1;
  const hasOnset = syl.jamo.length > 1 && track.segments.some((s) => s.syl === k && s.role === 'onset');
  if (seg.role === 'onset' || seg.role === 'release') return 0;
  if (seg.role === 'coda') return syl.jamo.length - 1;
  return hasOnset ? 1 : 0;
}

type Props = { track: Track; player: Player; playing: boolean; loopSyl: number | null; onPickSyllable: (k: number) => void };

/** Jamo caption (current syllable and jamo highlighted) + play button + scrubber with syllable ticks. */
export function Transport({ track, player, playing, loopSyl, onPickSyllable }: Props) {
  const [active, setActive] = useState({ syl: -1, jamo: -1 });
  const rangeRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const dur = track.duration;

  useEffect(
    () =>
      player.subscribe(({ t }) => {
        const tr = player.track;
        const k = syllableAt(tr, t);
        const j = jamoIndex(tr, k, t);
        setActive((a) => (a.syl === k && a.jamo === j ? a : { syl: k, jamo: j }));
        const r = rangeRef.current;
        if (r) {
          r.value = String(Math.round(t * 1000));
          r.setAttribute('aria-valuetext', `${t.toFixed(2)}초${k >= 0 ? `, ${tr.syllables[k]!.text}` : ''}`);
          r.style.setProperty('--p', `${(100 * t) / tr.duration}%`);
        }
        if (timeRef.current) timeRef.current.textContent = t.toFixed(2);
      }),
    [player],
  );

  const pron = track.syllables.map((s) => s.pron).join('');
  const written = track.syllables.map((s) => s.text).join('');

  return (
    <div className={css.transport}>
      <ol className={css.caption} aria-label="음절과 자모">
        {track.syllables.length === 0 && <li className={css.captionEmpty}>한글을 입력하면 음절과 자모가 여기에 나와요.</li>}
        {track.syllables.map((s, i) => {
          const on = active.syl === i;
          return (
            <li key={i}>
              <button
                type="button"
                className={css.syl}
                data-on={on || undefined}
                data-loop={loopSyl === i || undefined}
                aria-current={on ? 'true' : undefined}
                aria-describedby="avatar-syl-hint"
                onClick={() => onPickSyllable(i)}
              >
                <span className={css.sylText}>{s.text}</span>
                <span className="visually-hidden">{s.pron !== s.text ? `, 소리 ${s.pron}, 자모 ` : ', 자모 '}</span>
                <span className={css.jamo}>
                  {s.jamo.map((j, k) => (
                    <span key={k} data-on={(on && active.jamo === k) || undefined}>{j}</span>
                  ))}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <span id="avatar-syl-hint" className="visually-hidden">누르면 그 음절의 모음으로 이동해요</span>
      {pron !== written && pron && (
        <p className={css.pron}>
          소리 나는 대로 <b>[{pron}]</b>
        </p>
      )}
      <div className={css.playRow}>
        <button type="button" className={`${css.play} sq`} onClick={() => player.toggle()} aria-label={playing ? '일시정지' : '재생'}>
          {playing ? <Pause size={24} weight="fill" aria-hidden /> : <Play size={24} weight="fill" aria-hidden />}
        </button>
        <div className={css.scrub}>
          <div className={css.ticks} aria-hidden>
            <span className={css.rail} />
            <span className={css.speechBand} style={{ left: `${(100 * track.speech[0]) / dur}%`, width: `${(100 * (track.speech[1] - track.speech[0])) / dur}%` }} />
            {track.syllables.map((s, i) => (
              <span key={i} className={css.sylTick} style={{ left: `${(100 * s.start) / dur}%` }} data-on={active.syl === i || undefined} />
            ))}
            {track.syllables.length > 0 && <span className={css.sylTick} style={{ left: `${(100 * track.syllables.at(-1)!.end) / dur}%` }} />}
          </div>
          <input
            ref={rangeRef}
            type="range"
            className={css.range}
            min={0}
            max={Math.round(dur * 1000)}
            step={1}
            defaultValue={0}
            aria-label="재생 위치"
            onChange={(e) => {
              player.pause();
              player.seek(Number(e.currentTarget.value) / 1000);
            }}
            onKeyDown={(e) => {
              if (e.key === ' ') {
                e.preventDefault();
                player.toggle();
              } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.shiftKey) {
                // same 40 ms step as the page shortcut (the native step is 1 ms)
                e.preventDefault();
                player.nudge(e.key === 'ArrowRight' ? 0.04 : -0.04);
              }
            }}
          />
        </div>
        <span className={`${css.time} mono`} aria-hidden>
          <span ref={timeRef}>0.00</span> / {dur.toFixed(2)}초
        </span>
      </div>
    </div>
  );
}
