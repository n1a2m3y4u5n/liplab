// 앱이 부르는 서버 주소. 빌드 종류로 정해진다(vite.config.mjs 의 define).
//   npm run build:android                    → 운영(production): 비움 = 도메인 정해지면 vite.config.mjs 의 API_ORIGINS.production 에 넣는다
//   npm run build:android -- --mode staging  → https://liplab-dev.fly.dev
// 비워 두면 앱 화면과 같은 주소(개발 서버 CAP_SERVER_URL 모드)로 부른다.
export const API_ORIGIN = typeof __API_ORIGIN__ !== 'undefined' ? __API_ORIGIN__ : '';
// 시험 빌드(staging·emu)만 true: 전시 모드로 시작해 로그인 없이 화면을 확인한다.
export const EXHIBIT_BUILD = typeof __EXHIBIT__ !== 'undefined' ? __EXHIBIT__ : false;
