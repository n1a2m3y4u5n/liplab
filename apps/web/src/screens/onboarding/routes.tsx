import type { RouteObject } from 'react-router';
import { Navigate } from 'react-router';
import { Placeholder } from '../Placeholder';

/**
 * Owned by the onboarding area: /welcome, /onboarding/:step, /check/:stage, /start — all full-screen.
 * Screens load through route-level `lazy`, so a broken screen only breaks its own route (and we get code splitting).
 */
export const shell: RouteObject[] = [];
export const full: RouteObject[] = [
  { path: '/welcome', lazy: async () => ({ Component: (await import('./Welcome')).Welcome }) },
  { path: '/onboarding', element: <Navigate to="/onboarding/name" replace /> },
  { path: '/onboarding/:step', lazy: async () => ({ Component: (await import('./Onboarding')).Onboarding }) },
  { path: '/check', element: <Navigate to="/check/0" replace /> },
  { path: '/check/:stage', lazy: async () => ({ Component: (await import('./Check')).Check }) },
  { path: '/start', lazy: async () => ({ Component: (await import('./Start')).Start }) },
  // account link placeholder from /welcome ("이미 계정이 있어요"); sign-up comes after the first session (IA §2.1)
  { path: '/auth/*', element: <Placeholder title="로그인" /> },
];
