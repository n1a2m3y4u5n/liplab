import type { RouteObject } from 'react-router';
import { Navigate } from 'react-router';

/** Owned by the practice area. shell = inside AppShell; full = full-screen. Screens load lazily per route. */
export const shell: RouteObject[] = [
  { path: 'practice', lazy: async () => ({ Component: (await import('./PracticeHome')).PracticeHome }) },
  { path: 'practice/listen/:unit', lazy: async () => ({ Component: (await import('./UnitDetail')).UnitDetail }) },
  // the listening units built so far (L0 생활 소리, L1 말소리의 모양, L4 낱말, L5 구·문장, L6 실생활, L7 숫자): static
  // paths outrank ':unit', so the others (L2, L3) keep UnitDetail. Same list as units/status.ts BUILT_UNITS.
  ...(['L0', 'L1', 'L4', 'L5', 'L6', 'L7'] as const).map((u): RouteObject => ({
    path: `practice/listen/${u}`,
    lazy: async () => {
      const { UnitHome } = await import('./units/UnitHome');
      return { Component: () => <UnitHome unit={u} /> };
    },
  })),
  // 독화 수업 목록은 학습 탭의 독화로 옮겼다(결정 0018)
  { path: 'practice/lips', element: <Navigate to="/practice?track=lips" replace /> },
  // 아무 말 입모양(결정 0020): 적은 말을 3D 얼굴이 소리 없이 말한다. 정적 경로라 ':lesson'보다 먼저 맞는다
  { path: 'practice/lips/say', lazy: async () => ({ Component: (await import('./LipsSay')).LipsSay }) },
  { path: 'practice/lips/:lesson', lazy: async () => ({ Component: (await import('./Lips')).Lips }) },
  // 멈춰서 입모양 견주기(한 모양씩 + 나란히 비교, 학습 탭 타일과 같은 이름): 수업 화면을 사진 한 장·주 버튼 하나로 덜어 내고 옮겨 온 하위 화면
  { path: 'practice/lips/:lesson/shapes', lazy: async () => ({ Component: (await import('./Lips')).LipShapes }) },
  { path: 'practice/speak', lazy: async () => ({ Component: (await import('./Speak')).Speak }) },
  { path: 'practice/speak/mirror', lazy: async () => ({ Component: (await import('./Mirror')).Mirror }) },
  { path: 'practice/speak/:unit', lazy: async () => ({ Component: (await import('./Speak')).Speak }) },
  // 상황 연습 목록은 학습 탭의 상황 대화로 옮겼다(결정 0018). 장소 화면(:pack)은 그대로
  { path: 'practice/situations', element: <Navigate to="/practice?track=talk" replace /> },
  { path: 'practice/situations/:pack', lazy: async () => ({ Component: (await import('./Situations')).Situations }) },
  { path: 'practice/review', lazy: async () => ({ Component: (await import('./Review')).Review }) },
  { path: 'practice/*', element: <Navigate to="/practice" replace /> },
];
export const full: RouteObject[] = [
  // same module as the lesson pages, so the entry gains no new chunk reference
  { path: '/practice/lips/:lesson/practice', lazy: async () => ({ Component: (await import('./Lips')).LipsPractice }) },
  { path: '/practice/listen/:unit/practice', lazy: async () => ({ Component: (await import('./units/UnitPractice')).UnitPractice }) },
];
