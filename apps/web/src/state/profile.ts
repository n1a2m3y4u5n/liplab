import { createStore } from './store';

/** Hearing profile (02-learning-design §1). Health data: the server stores it encrypted; local until sign-up. */
export type Comm = 'speech' | 'sign' | 'both' | 'text';
export type Device = 'none' | 'ha-one' | 'ha-both' | 'ci-one' | 'ci-both' | 'bimodal' | 'other';
export type Onset = 'birth' | 'prelingual' | 'postlingual' | 'recent' | 'unknown';
export type Memory = 'yes' | 'some' | 'little';
export type Reading = 'fluent' | 'slow' | 'not-yet';
export type Goal = 'family' | 'phone' | 'meeting' | 'noise' | 'public' | 'speaking' | 'music' | 'just';
export type Band = 0 | 1 | 2 | 3 | 4;
/** How sound reaches the ear during the check. Streaming straight to a HA/CI runs the processor's noise reduction. */
export type ListenRoute = 'speaker' | 'ha-stream' | 'ci-stream' | 'wired' | 'external' | 'unknown';
export const isStreamRoute = (r: ListenRoute | null) => r === 'ha-stream' || r === 'ci-stream';

export type Profile = {
  onboarded: boolean;
  label: string | null; // self-chosen 호칭, or null = no label
  comm: Comm | null;
  device: Device | null;
  ciActivated: string | null; // ISO date
  onset: Onset | null;
  memory: Memory | null;
  selfRating: 1 | 2 | 3 | 4 | 5 | null; // 1 = hard even 1:1 in quiet … 5 = fine in noisy groups
  audiogram: { hz: number; left?: number; right?: number }[] | null;
  healthConsent: boolean;
  reading: Reading | null;
  isChild: boolean;
  goals: Goal[];
  minutes: 5 | 10 | 15;
  /** when onboarding finished (ms); the home week leaves days before it blank */
  onboardedAt?: number;
  check: {
    doneAt: string | null;
    route: ListenRoute | null; // listening route chosen on the first check screen; comfortable gain is keyed by it
    detected: number | null; // Ling-6 detected (0..6)
    discrimination: number | null; // 0..1
    words: number | null; // 0..1
    dinSrt: number | null; // relative dB SNR
  };
  band: Band | null;
};

export const initialProfile: Profile = {
  onboarded: false,
  label: null,
  comm: null,
  device: null,
  ciActivated: null,
  onset: null,
  memory: null,
  selfRating: null,
  audiogram: null,
  healthConsent: false,
  reading: null,
  isChild: false,
  goals: [],
  minutes: 10,
  check: { doneAt: null, route: null, detected: null, discrimination: null, words: null, dinSrt: null },
  band: null,
};

export const profileStore = createStore<Profile>('liplab.profile.v1', initialProfile);
export const useProfile = profileStore.use;

/**
 * 시작점 이름 = 학습 탭 듣기 단계 이름(learn/core LISTEN_LEVELS). 시작점에서 처음 하는 수업이 그 단계 안에 있다
 * (언어재활사·학습과학 3차 채점: '낱말·문장부터'라더니 첫 연습은 자음 ㅁ·ㅅ·ㄷ였다). 4는 같은 자음 단계를 잡음 속에서.
 */
export const BAND_NAME: Record<Band, string> = {
  0: '눈으로 먼저',
  1: '소리 알아차리기',
  2: '모음',
  3: '자음',
  4: '잡음 속 자음',
};

/** 02-learning-design §3: prior from self-report, corrected by the check; if they disagree, start at the lower one. */
export function estimateBand(p: Profile): Band {
  const c = p.check;
  if ((p.comm === 'sign' || p.comm === 'text') && (c.detected === null || c.detected <= 2)) return 0;
  const prior = (p.selfRating ? Math.max(1, Math.min(4, p.selfRating - 1)) : 2) as Band;
  if (c.detected === null) return prior;
  let fromCheck: Band;
  if (c.detected <= 2) fromCheck = 0;
  else if ((c.discrimination ?? 0) < 0.6) fromCheck = 1;
  else if ((c.words ?? 0) < 0.5) fromCheck = 2;
  else if ((c.words ?? 0) < 0.8) fromCheck = 3;
  else fromCheck = 4;
  // dinSrt is deliberately not an input: it never raises the band. With a direct-streaming route
  // (isStreamRoute) the processor's noise reduction distorts speech-in-noise, so it is shown as 참고용 only.
  return Math.min(fromCheck, prior) as Band;
}

/**
 * The line drawn on the sound map: better ear per frequency (dB HL, clamped 0–80), or undefined with < 2 points.
 * Pure twin of `betterEar` in components/onboarding/AudiogramEditor so screens outside onboarding don't pull that chunk.
 */
export function hearingLine(points: Profile['audiogram']): { hz: number; db: number }[] | undefined {
  if (!points) return undefined;
  const out = points
    .map((p) => {
      const vals = [p.left, p.right].filter((v): v is number => v !== undefined);
      return vals.length ? { hz: p.hz, db: Math.max(0, Math.min(80, Math.min(...vals))) } : null;
    })
    .filter((p): p is { hz: number; db: number } => !!p);
  return out.length >= 2 ? out : undefined;
}
