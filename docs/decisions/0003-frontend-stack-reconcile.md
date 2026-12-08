# 0003. 프런트엔드 스택: 05 문서와 실제 구현 맞추기

- 날짜: 2026-12-09
- 상태: 채택

## 맥락
05-architecture(에이전트 작성)는 TanStack Router·Zustand·React Aria Components·Style Dictionary를 골랐다. 같은 시기 화면 시안은 react-router 7·작은 자체 스토어·손으로 쓴 tokens.css로 먼저 만들어졌고, 영역별 화면 에이전트 4개가 그 위에서 동시에 작업 중이다.

## 선택지
1. 지금 TanStack Router로 옮긴다 — 타입 안전한 검색 매개변수는 좋지만, 진행 중인 4개 영역을 모두 다시 엮어야 한다.
2. **react-router 7(데이터 라우터)을 유지하고 나머지는 필요할 때 단계적으로 들인다.**

## 결정
- 라우터: react-router 7 `createBrowserRouter` 유지. 영역별 `screens/<영역>/routes.tsx`가 자기 라우트를 내보낸다(shell/full). `viewTransition`으로 페이지 전환. 경로 타입이 필요해지면 `react-router typegen`을 검토한다.
- 서버 상태: API 연결 시점에 TanStack Query + openapi-fetch를 들인다(05 그대로).
- 로컬 상태: `state/store.ts`(useSyncExternalStore + localStorage). 세션 진행이 엔진 리듀서로 커지면 Zustand로 바꾼다.
- 접근성 부품: 대화상자·슬라이더·콤보박스처럼 직접 만들면 틀리기 쉬운 것만 React Aria Components를 골라 쓴다. 단추·선택 목록은 기본 HTML 요소로 충분하다.
- 토큰: 지금은 `apps/web/src/styles/tokens.css`가 원본이다. 모션 시간은 03-brand-design 값(110/160/240/360/900ms)이 05의 값(120/200/320/600)보다 우선한다. 네이티브·3D가 숫자 토큰을 필요로 할 때 Style Dictionary(DTCG JSON → CSS + TS)로 옮기고, stylelint `declaration-strict-value`로 생값을 막는다.
- API 폴더는 `apps/api`(05와 같음). GOALS의 `services/api` 표기를 고친다.

## 결과
- 진행 중인 화면 작업을 멈추지 않는다.
- 05 문서의 §0·§2.1에 이 결정을 가리키는 주석을 단다.
