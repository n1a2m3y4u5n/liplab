import { Navigate, type RouteObject } from 'react-router';

/**
 * Research kits for the owner's human-gated tasks (docs/03-owner-actions.md). Not in navigation; loaded on demand.
 * Development builds only (security review L7c): a production build has no /lab routes and drops their code.
 */
/** 오늘 화면 시안 셋(무대·줄 보드·코치)은 사장님이 A(무대)를 골라 '오늘'이 되었다(결정 0019·0020). 옛 시안 주소는 오늘로 */
export const shell: RouteObject[] = import.meta.env.DEV ? [{ path: '/concept/*', element: <Navigate to="/" replace /> }] : [];
export const full: RouteObject[] = import.meta.env.DEV
  ? [
      { path: '/lab/listen-test', lazy: async () => ({ Component: (await import('./ListenTest')).ListenTest }) },
      { path: '/lab/avatar', lazy: async () => ({ Component: (await import('./avatar/AvatarLab')).AvatarLab }) },
      { path: '/lab/*', lazy: async () => ({ Component: (await import('../RouteError')).NotFound }) },
    ]
  : [];
