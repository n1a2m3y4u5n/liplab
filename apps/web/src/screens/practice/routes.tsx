import type { RouteObject } from 'react-router';
import { Placeholder } from '../Placeholder';

/** Owned by the practice area. shell = inside AppShell; full = full-screen. Screens load lazily per route. */
export const shell: RouteObject[] = [
  { path: 'practice', lazy: async () => ({ Component: (await import('./PracticeHome')).PracticeHome }) },
  { path: 'practice/listen/:unit', lazy: async () => ({ Component: (await import('./UnitDetail')).UnitDetail }) },
  { path: 'practice/lips', lazy: async () => ({ Component: (await import('./Lips')).Lips }) },
  { path: 'practice/lips/:lesson', lazy: async () => ({ Component: (await import('./Lips')).Lips }) },
  { path: 'practice/speak', lazy: async () => ({ Component: (await import('./Speak')).Speak }) },
  { path: 'practice/speak/:unit', lazy: async () => ({ Component: (await import('./Speak')).Speak }) },
  { path: 'practice/situations', lazy: async () => ({ Component: (await import('./Situations')).Situations }) },
  { path: 'practice/situations/:pack', lazy: async () => ({ Component: (await import('./Situations')).Situations }) },
  { path: 'practice/review', lazy: async () => ({ Component: (await import('./Review')).Review }) },
  { path: 'practice/*', element: <Placeholder title="연습" /> },
];
export const full: RouteObject[] = [
  // same module as the lesson pages, so the entry gains no new chunk reference
  { path: '/practice/lips/:lesson/practice', lazy: async () => ({ Component: (await import('./Lips')).LipsPractice }) },
];
