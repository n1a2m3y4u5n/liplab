import type { RouteObject } from 'react-router';

/**
 * Research kits for the owner's human-gated tasks (docs/03-owner-actions.md). Not in navigation; loaded on demand.
 * Development builds only (security review L7c): a production build has no /lab routes and drops their code.
 */
export const shell: RouteObject[] = [];
export const full: RouteObject[] = import.meta.env.DEV
  ? [
      { path: '/lab/listen-test', lazy: async () => ({ Component: (await import('./ListenTest')).ListenTest }) },
      { path: '/lab/avatar', lazy: async () => ({ Component: (await import('./avatar/AvatarLab')).AvatarLab }) },
      { path: '/lab/*', lazy: async () => ({ Component: (await import('../RouteError')).NotFound }) },
    ]
  : [];
