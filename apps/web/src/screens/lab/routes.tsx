import type { RouteObject } from 'react-router';

/**
 * Research kits for the owner's human-gated tasks (docs/03-owner-actions.md). Not in navigation; loaded on demand.
 * Development builds only (security review L7c): a production build has no /lab routes and drops their code.
 */
/** 오늘 화면 시안 셋(무대·줄 보드·코치): 사장님이 고르기 전까지 개발·데모 빌드에만 */
export const shell: RouteObject[] = import.meta.env.DEV
  ? [
      { path: '/concept', lazy: async () => ({ Component: (await import('./concepts/Index')).ConceptIndex }) },
      { path: '/concept/a', lazy: async () => ({ Component: (await import('./concepts/Stage')).ConceptStage }) },
      { path: '/concept/b', lazy: async () => ({ Component: (await import('./concepts/Board')).ConceptBoard }) },
      { path: '/concept/c', lazy: async () => ({ Component: (await import('./concepts/Coach')).ConceptCoach }) },
    ]
  : [];
export const full: RouteObject[] = import.meta.env.DEV
  ? [
      { path: '/lab/listen-test', lazy: async () => ({ Component: (await import('./ListenTest')).ListenTest }) },
      { path: '/lab/avatar', lazy: async () => ({ Component: (await import('./avatar/AvatarLab')).AvatarLab }) },
      { path: '/lab/*', lazy: async () => ({ Component: (await import('../RouteError')).NotFound }) },
    ]
  : [];
