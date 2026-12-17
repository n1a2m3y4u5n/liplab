// 웹 소개 페이지(랜딩)를 빌드 결과(dist)에 넣는다. 앱(Capacitor)·OTA 빌드에는 넣지 않는다(vite.config.mjs 가 부름).
// 원본: scroll.html = 사장님 시안 _tools/design-lab/round5/landing5/ 를 build.ps1 로 만든 파일을 그대로 복사한 것.
//   시안을 고치면: landing5 에서 build.ps1 → scroll.html 을 이 폴더로 복사 → 앱 빌드.
// 여기서는 디자인·문구를 바꾸지 않는다. 운영에 필요한 것만 바꾼다:
//   - 인라인 <script> → assets/landing-<해시>.js (CSP script-src 'self' 를 무르지 않으려고)
//   - 글꼴·로고 ../brand/ → /brand/ (서버가 /brand/ 로 낸다)
//   - '시작하기' → /app#/auth (앱 로그인·가입 화면), 바닥 링크 → /terms /privacy /contact
//   - 머리: 검색·공유용 title·description·og 태그, 아이콘, 해시가 붙은 주소로 온 사람을 앱으로 보내는 작은 스크립트
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

// 문구는 랜딩 안에 있는 문장에서 가져왔다
const TITLE = '립랩 — 헷갈리면 입 모양을 보고 다시 귀로 들어요';
const DESC = '립랩은 듣기와 말하기를 연습하는 학습 도구예요. 어려운 소리만 골라서 연습해요. 한 번 연습은 5분이면 끝나요.';
const ORIGIN = 'https://liplab.app';

// 해시(#/auth/done 같은 앱 주소)를 달고 '/' 로 온 사람은 앱으로. 서버는 해시를 못 보므로 여기서 가른다.
const GUARD = "(function(){var h=location.hash;if(h&&h.length>1){location.replace('/app'+location.search+h);}})();\n";

const hash8 = (s) => createHash('sha256').update(s).digest('base64url').slice(0, 8);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function swap(html, from, to, all = false) {
  if (!html.includes(from)) throw new Error(`landing: 찾을 수 없음 ${from}`);
  return all ? html.split(from).join(to) : html.replace(from, to);
}

/** dist(out) 에 landing.html 과 assets/landing-*.js 를 쓴다. 돌려주는 값: 쓴 파일 이름들 */
export function buildLanding(out) {
  let html = readFileSync(join(HERE, 'scroll.html'), 'utf8').replace(/\r\n/g, '\n');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  if (scripts.length !== 1) throw new Error(`landing: 인라인 스크립트가 ${scripts.length}개(1개여야 함)`);
  const code = scripts[0][1];
  const main = `landing-${hash8(code)}.js`;
  const guard = `landing-guard-${hash8(GUARD)}.js`;
  mkdirSync(join(out, 'assets'), { recursive: true });
  writeFileSync(join(out, 'assets', main), code);
  writeFileSync(join(out, 'assets', guard), GUARD);
  html = html.replace(scripts[0][0], `<script src="/assets/${main}"></script>`);

  html = swap(html, 'url(../brand/assets/PretendardVariable.woff2)', 'url(/brand/assets/PretendardVariable.woff2)');
  html = swap(html, 'src="../brand/lockup-ko.svg"', 'src="/brand/lockup-ko.svg"', true);
  html = swap(html, '<a class="start" href="#">', '<a class="start" href="/app#/auth">');
  html = swap(html, '<a class="go2" href="#">', '<a class="go2" href="/app#/auth">');
  html = swap(html, '<li><a href="#">이용약관</a></li>', '<li><a href="/terms">이용약관</a></li>');
  html = swap(html, '<li><a href="#">개인정보 처리방침</a></li>', '<li><a href="/privacy">개인정보 처리방침</a></li>');
  html = swap(html, '<li><a href="#">문의하기</a></li>', '<li><a href="/contact">문의하기</a></li>');
  if (/href="#"/.test(html)) throw new Error('landing: 갈 곳 없는 링크(href="#")가 남음');

  const head = [
    `<script src="/assets/${guard}"></script>`,
    `<title>${esc(TITLE)}</title>`,
    `<meta name="description" content="${esc(DESC)}">`,
    `<link rel="canonical" href="${ORIGIN}/">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="립랩">',
    '<meta property="og:locale" content="ko_KR">',
    `<meta property="og:url" content="${ORIGIN}/">`,
    `<meta property="og:title" content="${esc(TITLE)}">`,
    `<meta property="og:description" content="${esc(DESC)}">`,
    `<meta property="og:image" content="${ORIGIN}/brand/og-image.png">`,
    '<meta name="twitter:card" content="summary_large_image">',
    '<link rel="icon" type="image/svg+xml" href="/brand/favicon.svg">',
    '<link rel="icon" type="image/png" sizes="32x32" href="/brand/favicon-32.png">',
    '<link rel="apple-touch-icon" sizes="180x180" href="/brand/app-icon-180.png">',
    '<link rel="preload" as="font" type="font/woff2" crossorigin href="/brand/assets/PretendardVariable.woff2">',
  ].join('\n');
  html = html.replace(/<title>[^<]*<\/title>/, head);
  if (!html.includes(guard)) throw new Error('landing: <title> 을 못 찾음');
  writeFileSync(join(out, 'landing.html'), html);
  return ['landing.html', `assets/${main}`, `assets/${guard}`];
}
