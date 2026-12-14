// 앱이 부르는 서버 주소. 빌드 종류로 정해진다(vite.config.mjs 의 define).
//   npm run build:android                    → 운영(production): 비움 = 도메인 정해지면 vite.config.mjs 의 API_ORIGINS.production 에 넣는다
//   npm run build:android -- --mode staging  → https://liplab-dev.fly.dev
// 비워 두면 앱 화면과 같은 주소(개발 서버 CAP_SERVER_URL 모드)로 부른다.
export const API_ORIGIN = typeof __API_ORIGIN__ !== 'undefined' ? __API_ORIGIN__ : '';
// 전시용 빌드(--mode exhibit)만 true: 전시 모드(시안 기록·데모 자동 로그인). staging·emu·production 은 실제 서비스 모드(일반 가입/소셜 로그인, 시안 값 없음).
export const EXHIBIT_BUILD = typeof __EXHIBIT__ !== 'undefined' ? __EXHIBIT__ : false;
