# 0001. 빌드 도구: Vite 7 + Rollup WASM (Smart App Control 대응)

- 날짜: 2026-12-09
- 상태: 채택

## 맥락
main-desk는 Windows Smart App Control(SAC)이 켜져 있다. 사용자 규칙상 SAC는 끄지 않는다. Vite 8(rolldown)과 Rollup의 네이티브 바이너리(.node)는 서명·평판이 없어 SAC가 "Application Control policy has blocked this file"로 막았다. esbuild와 lightningcss는 통과했다.

## 선택지
1. SAC 끄기 — 규칙 위반, 제외.
2. rolldown WASI 바인딩 강제 — Windows 경로 해석 실패(설정 파일 진입점을 못 찾음).
3. **Vite 7(esbuild + Rollup) + 루트 `overrides`로 rollup → `@rollup/wasm-node`** — 동작 확인.
4. 다른 PC(lab-*)에서 개발 서버 실행 — 화면 확인 루프가 느려짐.

## 결정
3번. 루트 package.json `"overrides": { "rollup": "npm:@rollup/wasm-node@^4" }`. Vite 8로 올리는 것은 rolldown 바이너리가 SAC를 통과하거나 WASI 경로 문제가 풀린 뒤에 다시 본다.

## 결과
- 개발 서버 정상(약 0.1초 기동). 빌드는 WASM Rollup이라 조금 느릴 수 있다.
- CI(GitHub Actions, Linux)는 영향 없음.

## 추가 (2026-12-09)
- **oxlint**도 네이티브 바인딩(`oxlint.win32-x64-msvc.node`)이 SAC에 막힌다. WASI 바인딩은 배포되지 않는다. 그래서 린트는 CI(Linux)에서만 돌고, 이 PC에서는 타입 검사와 단위 테스트(`npm run check`)로 확인한다.
- **Python**: SQLAlchemy의 Cython 확장(.pyd)도 막혀서 `--no-binary sqlalchemy`로 순수 Python 설치했다. pydantic-core·cryptography·argon2·httptools·watchfiles는 통과했다(서명된 휠).
- **TypeScript 7(tsgo)** 네이티브 실행 파일은 통과했다(서명됨).
- 새 네이티브 의존성을 들일 때는 설치 직후 import를 시험한다(CLAUDE.md).
