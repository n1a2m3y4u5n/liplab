import type { RouteObject } from 'react-router';

/**
 * Owned by the me area (profile, settings, family voice, links, plan, privacy) + the public recording page.
 * Screens load lazily so one area's half-written file never takes the whole app's module graph down.
 */
export const shell: RouteObject[] = [
  { path: 'me', lazy: async () => ({ Component: (await import('./MeHome')).MeHome }) },
  { path: 'me/profile', lazy: async () => ({ Component: (await import('./Profile')).Profile }) },
  { path: 'me/settings', lazy: async () => ({ Component: (await import('./Settings')).Settings }) },
  { path: 'me/family', lazy: async () => ({ Component: (await import('./Family')).Family }) },
  { path: 'me/links', lazy: async () => ({ Component: (await import('./Links')).Links }) },
  { path: 'me/plan', lazy: async () => ({ Component: (await import('./Plan')).Plan }) },
  { path: 'me/privacy', lazy: async () => ({ Component: (await import('./Privacy')).Privacy }) },
  { path: 'me/account', lazy: async () => ({ Component: (await import('./Account')).Account }) },
];
export const full: RouteObject[] = [
  { path: '/v/:token', lazy: async () => ({ Component: (await import('./VoiceRecord')).VoiceRecord }) },
];
