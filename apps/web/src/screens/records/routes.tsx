import type { RouteObject } from 'react-router';
import { Navigate } from 'react-router';

/** Owned by the records area. shell = inside AppShell; full = full-screen. Each screen loads lazily. */
export const shell: RouteObject[] = [
  { path: 'records', lazy: async () => ({ Component: (await import('./RecordsHome')).RecordsHome }) },
  { path: 'records/map', lazy: async () => ({ Component: (await import('./RecordsMap')).RecordsMap }) },
  /** 흐름 자세히: 익숙해진 소리, 힘듦, 잡음 속 듣기, 실생활을 하나씩(결정 0017) */
  { path: 'records/trends', lazy: async () => ({ Component: (await import('./Trends')).Trends }) },
  { path: 'records/notes', lazy: async () => ({ Component: (await import('./Notes')).Notes }) },
  { path: 'records/*', element: <Navigate to="/records" replace /> },
];

/** The printable report sits outside the app chrome so it prints as one clean A4 sheet. */
export const full: RouteObject[] = [
  { path: 'records/report', lazy: async () => ({ Component: (await import('./Report')).Report }) },
];
