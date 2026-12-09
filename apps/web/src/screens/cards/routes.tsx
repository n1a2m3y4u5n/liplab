import type { RouteObject } from 'react-router';

/**
 * Owned by the cards area. shell = inside AppShell; full = full-screen (show mode, public together card).
 * Screens load lazily so a broken file in one area never takes the whole app's module graph down.
 */
export const shell: RouteObject[] = [
  { path: 'cards', lazy: async () => ({ Component: (await import('./CardsHome')).CardsHome }) },
  { path: 'cards/all', lazy: async () => ({ Component: (await import('./CardsAll')).CardsAll }) },
  { path: 'cards/new', lazy: async () => ({ Component: (await import('./CardEditor')).CardEditor }) },
  { path: 'cards/together', lazy: async () => ({ Component: (await import('./Together')).Together }) },
  { path: 'cards/place', lazy: async () => ({ Component: (await import('./Place')).Place }) },
  { path: 'cards/seat', lazy: async () => ({ Component: (await import('./Seat')).Seat }) },
  { path: 'cards/:id/edit', lazy: async () => ({ Component: (await import('./CardEditor')).CardEditor }) },
];
export const full: RouteObject[] = [
  // free text from the 대화 say-box: /cards/show?text=… (nothing saved, nothing counted)
  { path: '/cards/show', lazy: async () => ({ Component: (await import('./ShowMode')).ShowMode }) },
  { path: '/cards/show/:id', lazy: async () => ({ Component: (await import('./ShowMode')).ShowMode }) },
  { path: '/t/:token', lazy: async () => ({ Component: (await import('./PublicTogether')).PublicTogether }) },
  // 마주 보고 글로(결정 0020): 탁자 위에서 위쪽 반을 뒤집어 상대와 글로 주고받는다. 탭 막대 없이 화면 전체
  { path: '/cards/across', lazy: async () => ({ Component: (await import('./Across')).Across }) },
];
