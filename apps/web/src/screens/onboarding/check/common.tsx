import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { unlock } from '../../../audio/engine';
import { Doka, type DokaState } from '../../../components/Doka';
import type { SilenceReason } from '../../../components/onboarding/SilenceHelper';
import { checkStore } from '../../../components/onboarding/checkStore';
import { loadText, type Voice } from '../../../components/onboarding/checkAudio';
import { spectralBars, type SpecBar } from '../../../components/onboarding/SpectralWave';
import { estimateBand, profileStore, type Profile } from '../../../state/profile';
import css from '../Check.module.css';

export type StageProps = {
  /** 'next' → following stage; 'start' → finish the check and show the start point */
  onDone: (to: 'next' | 'start') => void;
  /** 0..1 progress inside the stage, for the stage ruler */
  onProgress: (f: number) => void;
};

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const STAGE_NAMES = ['준비', '알아차리기', '구별', '낱말', '소음 속 숫자'] as const;

/** Write the summary, stamp the time, compute the band (02 §3). */
export function finishCheck(stopped: 'no-sound' | 'detect' | 'words' | 'user' | null = null) {
  if (stopped) checkStore.set({ stopped });
  profileStore.set((s: Profile) => {
    const measured = s.check.detected !== null;
    const check = { ...s.check, route: s.check.route ?? null, doneAt: measured ? new Date().toISOString() : s.check.doneAt };
    return { check, band: estimateBand({ ...s, check }) };
  });
}

/**
 * Silence guard (premortem: device reality). Trips when the AudioContext won't run, or after three
 * answers in a row that look like silence. The caller puts those trials back; they never count as wrong.
 * "잘 들려요" disarms it for the rest of the stage so a real listener isn't asked again and again.
 */
export function useSilenceGuard() {
  const [open, setOpen] = useState<SilenceReason | null>(null);
  const armed = useRef(true);
  const streak = useRef(0);
  /** report one trial; returns true when the guard trips */
  const report = useCallback((silentLooking: boolean) => {
    if (!silentLooking) { streak.current = 0; return false; }
    streak.current += 1;
    if (armed.current && streak.current >= 3) {
      streak.current = 0;
      setOpen('misses');
      return true;
    }
    return false;
  }, []);
  const blocked = useCallback(() => setOpen('context'), []);
  const dismiss = useCallback(() => { armed.current = false; streak.current = 0; setOpen(null); }, []);
  const retry = useCallback(async () => { await unlock().catch(() => {}); streak.current = 0; setOpen(null); }, []);
  return { open, report, blocked, dismiss, retry };
}

export function TrialTicks({ total, index, label }: { total: number; index: number; label: string }) {
  return (
    <div className={css.trialTicks} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={index}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} data-s={i < index ? 'done' : i === index ? 'now' : 'next'} />
      ))}
      <span className="mono">{Math.min(index + 1, total)}<b>/</b>{total}</span>
    </div>
  );
}

/** The listening pad: DOKA on the rim, the sound's shape, its state words, then controls. */
export function Pad({ doka, band = 'high', active, status, wave, children, foot }: {
  doka: DokaState; band?: 'low' | 'mid' | 'high'; active?: boolean; status: ReactNode; wave: ReactNode; children?: ReactNode; foot?: ReactNode;
}) {
  return (
    <div className={`${css.pad} sq`} data-active={active || undefined}>
      <div className={css.padHead}>
        <span className={css.dokaSpot}><Doka state={doka} band={band} size={64} /></span>
        {status}
      </div>
      <div className={css.waveWell}>{wave}</div>
      {children && <div className={css.padControls}>{children}</div>}
      {foot && <p className={css.voice}>{foot}</p>}
    </div>
  );
}

export function StageHead({ title, why, extra }: { title: string; why: ReactNode; extra?: ReactNode }) {
  return (
    <div className={css.head}>
      <h1 tabIndex={-1} className={css.title}>{title}</h1>
      <p className={css.why}>{why}</p>
      {extra}
    </div>
  );
}

export type Clip = { buf: AudioBuffer; bars: SpecBar[] };

/** Decode a set of texts once (voice fallback order), with their coloured envelopes. */
export function useClips(texts: string[], voices: Voice[], bins = 36) {
  const [clips, setClips] = useState<Record<string, Clip>>({});
  const [failed, setFailed] = useState(false);
  const key = texts.join('|');
  useEffect(() => {
    let live = true;
    Promise.all([...new Set(texts)].map((t) => loadText(t, voices).then((buf) => [t, { buf, bars: spectralBars(buf, bins) }] as const)))
      .then((pairs) => live && setClips(Object.fromEntries(pairs)))
      .catch(() => live && setFailed(true));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const ready = texts.every((t) => clips[t]);
  return { clips, ready, failed };
}
