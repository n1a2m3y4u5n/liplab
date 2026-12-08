import { createStore } from '../../state/store';
import type { Profile } from '../../state/profile';

/** Question order (IA §2.1): about me → ears → practice. Conditional steps appear only when they apply. */
export type StepId =
  | 'name' | 'comm' | 'sign-first'
  | 'device' | 'onset' | 'memory' | 'hearing' | 'consent' | 'audiogram'
  | 'who' | 'reading' | 'goals' | 'minutes';

export const GROUP: Record<StepId, 0 | 1 | 2> = {
  name: 0, comm: 0, 'sign-first': 0,
  device: 1, onset: 1, memory: 1, hearing: 1, consent: 1, audiogram: 1,
  who: 2, reading: 2, goals: 2, minutes: 2,
};
export const GROUP_NAME = ['나에 대해', '듣기', '연습'] as const;

export const signFirst = (p: Profile) => p.comm === 'sign' || p.comm === 'text';

export function stepList(p: Profile): StepId[] {
  const s: StepId[] = ['name', 'comm'];
  if (signFirst(p)) s.push('sign-first');
  s.push('device', 'onset', 'memory', 'hearing', 'consent');
  if (p.healthConsent) s.push('audiogram');
  s.push('who', 'reading', 'goals', 'minutes');
  return s;
}

/** Answers the profile can't tell apart from "not answered yet" (e.g. isChild defaults to false). */
export const onbStore = createStore<{ who: 'self' | 'child' | null; wantsListening: boolean }>('liplab.onboarding.v1', {
  who: null,
  /** a sign/text-first user chose to continue with the listening questions and the sound check */
  wantsListening: false,
});

/** Where the last question leads: the sound check, unless sign/text-first and not opted in (IA §2.1). */
export const afterQuestions = (p: Profile) => (signFirst(p) && !onbStore.get().wantsListening ? '/start' : '/check/0');
export const useOnb = onbStore.use;
