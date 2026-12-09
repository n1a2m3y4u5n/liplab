import type { RouteObject } from 'react-router';

/**
 * Owned by the me area (profile, settings, family voice, links, shared view, plan, privacy) + the public recording page.
 * Screens load lazily so one area's half-written file never takes the whole app's module graph down.
 */
export const shell: RouteObject[] = [
  { path: 'me', lazy: async () => ({ Component: (await import('./MeHome')).MeHome }) },
  { path: 'me/profile', lazy: async () => ({ Component: (await import('./Profile')).Profile }) },
  /** 듣기 프로필의 '내 청력도' 넣기와 고치기(동의가 없으면 동의부터) */
  { path: 'me/audiogram', lazy: async () => ({ Component: (await import('./Audiogram')).Audiogram }) },
  { path: 'me/settings', lazy: async () => ({ Component: (await import('./Settings')).Settings }) },
  { path: 'me/family', lazy: async () => ({ Component: (await import('./Family')).Family }) },
  { path: 'me/links', lazy: async () => ({ Component: (await import('./Links')).Links }) },
  { path: 'me/plan', lazy: async () => ({ Component: (await import('./Plan')).Plan }) },
  { path: 'me/privacy', lazy: async () => ({ Component: (await import('./Privacy')).Privacy }) },
  { path: 'me/account', lazy: async () => ({ Component: (await import('./Account')).Account }) },
  { path: 'me/licenses', lazy: async () => ({ Component: (await import('./Licenses')).Licenses }) },
  /** a viewer's read-only look at what one learner allowed (therapist / guardian sharing, decision 0010) */
  { path: 'shared/:learnerId', lazy: async () => ({ Component: (await import('./Shared')).Shared }) },
];
export const full: RouteObject[] = [
  { path: '/v/:token', lazy: async () => ({ Component: (await import('./VoiceRecord')).VoiceRecord }) },
];
