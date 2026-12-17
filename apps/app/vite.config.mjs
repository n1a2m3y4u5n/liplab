// 립랩 앱(apps/app/web) 빌드·개발 서버.
// 화면 코드는 빌드 없이도 도는 일반 자바스크립트 모듈이다. 빌드는 묶고·줄이고·파일 이름에 해시를 붙여 apps/app/dist 로 낸다.
//   npm run dev      → http://127.0.0.1:5173  (/api·/dev-model·/dev-tts 등은 127.0.0.1:5180 데모 서버로 넘김)
//   npm run build    → apps/app/dist (.gz·.br 도 같이 만든다)
//   npm run preview  → dist 를 띄워 본다(넘기는 경로는 dev 와 같음)
// 3D 얼굴(GLB)·합성 음성은 dist 에 넣지 않는다. 앱은 /dev-model/·/dev-tts/ 로 부르고 서버가 따로 낸다.
import { defineConfig } from 'vite';
import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync, constants as zc } from 'node:zlib';
import { execSync } from 'node:child_process';
import { buildLanding } from './landing/build-landing.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = resolve(HERE, 'web');
const DIST = resolve(HERE, 'dist');
const UP = process.env.LIPLAB_API_UP || 'http://127.0.0.1:5180';

// 화면 코드가 실행 중에 주소 문자열로 부르는 파일(묶음에 안 들어간다) → 그대로 복사
const RUNTIME_FILES = [
  'brand',                       // 로고: './brand/lockup-ko.svg' 등(글꼴 brand/assets 는 CSS 가 묶어 해시 이름으로 내므로 복사하지 않는다)
  'screens/p9-extra.css',
  'screens/practice-extra.css',
];

// 서버로 넘기는 경로. Origin 을 서버 주소로 바꿔야 API CSRF 검사를 지난다(같은 출처로 보이게).
const proxyTo = () => ({
  target: UP,
  changeOrigin: true,
  configure(proxy) {
    proxy.on('proxyReq', (req) => {
      if (req.getHeader('origin')) req.setHeader('origin', UP);
      if (req.getHeader('referer')) req.setHeader('referer', `${UP}/`);
    });
  },
});
// 키가 '/' 로 시작하면 Vite 는 앞부분만 맞춰 본다('/api' 가 '/api-client.js' 까지 잡는다). '^' 로 시작하는 정규식으로 폴더 경로만 넘긴다.
const PROXY = Object.fromEntries(['api', 'dev-model', 'dev-tts', 'dev-sound', 'dev-lips', 'notice-img'].map((p) => [`^/${p}/`, proxyTo()]));
// 약관·개인정보 처리방침·로그인 전 문의(앱 껍데기 없는 서버 페이지)와 그 CSS·글꼴. /terms 처럼 끝에 / 가 없는 주소도 넘긴다.
PROXY['^/(terms|privacy|contact)([/?]|$)'] = proxyTo();
PROXY['^/(legal|account)/'] = proxyTo();

// index.html 의 <link rel=stylesheet> 는 하나로 묶인다. 몇몇 화면 코드는
// document.querySelector('link[href*="x.css"]') 로 "이미 실렸나"를 보고 없으면 다시 넣는다.
// 묶은 뒤에도 같은 판단이 되도록, 내려받지 않는 표시용 <link rel="x-bundled"> 를 남긴다.
// 원본 파일 이름은 묶기 전(pre)에 모으고, 표시는 묶은 뒤(post)에 붙인다(그 사이 Vite 가 link 를 지운다).
function keepCssMarkers() {
  let names = [];
  return [
    {
      name: 'liplab-css-markers-collect',
      apply: 'build',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          names = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
          return html;
        },
      },
    },
    {
      name: 'liplab-css-markers-write',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          const marks = names.map((h) => `  <link rel="x-bundled" href="${h}" />`).join('\n');
          return html.replace('</head>', `${marks}\n</head>`);
        },
      },
    },
  ];
}

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

// 실행 중에 부르는 파일 복사 + 압축본(.gz·.br) 만들기
function finishDist() {
  let out = DIST; // --outDir 로 다른 폴더(화면 묶음 zip 용 dist-ota)에 빌드해도 그 폴더를 마무리한다
  return {
    name: 'liplab-finish-dist',
    apply: 'build',
    configResolved(cfg) { out = resolve(cfg.root, cfg.build.outDir); },
    closeBundle() {
      for (const rel of RUNTIME_FILES) {
        const from = join(WEB, rel);
        if (existsSync(from)) cpSync(from, join(out, rel), { recursive: true, filter: (src) => !/[\\/]brand[\\/]assets([\\/]|$)/.test(src) });
      }
      // 웹 소개 페이지(liplab.app 에 처음 온 PC 손님이 보는 첫 화면). 앱·OTA 묶음(LIPLAB_APP_BUILD=1)과 전시 빌드에는 넣지 않는다.
      if (process.env.LIPLAB_APP_BUILD !== '1' && process.env.LIPLAB_EXHIBIT_CFG !== '1') buildLanding(out);
      for (const f of walk(out)) {
        if (!/\.(js|css|html|svg|json|txt)$/.test(f)) continue;
        const buf = readFileSync(f);
        if (buf.length < 1024) continue;
        writeFileSync(`${f}.gz`, gzipSync(buf, { level: 9 }));
        writeFileSync(`${f}.br`, brotliCompressSync(buf, { params: { [zc.BROTLI_PARAM_QUALITY]: 11 } }));
      }
    },
  };
}

// 앱(Capacitor) 빌드에서만(tools/build-android.mjs 가 LIPLAB_APP_BUILD=1 로 부름): index.html 의 3D 얼굴 미리 불러오기를 뺀다.
// 앱 화면은 기기 안 주소에서 열려 /dev-model/… 미리 불러오기가 404 로 끝나고, 3D 는 저장본(native/assets.js)으로 따로 받는다. 웹 빌드는 그대로.
function appOnlyHtml() {
  return {
    name: 'liplab-app-only-html',
    transformIndexHtml(html) {
      // 전시 설정 파일은 전시 빌드에만 있다: 그 밖의 빌드는 부르는 줄 자체를 뺀다(404·MIME 경고 방지)
      if (process.env.LIPLAB_EXHIBIT_CFG !== '1') html = html.replace(/[ \t]*<script src="\.\/exhibit-config\.js"><\/script>\r?\n?/, '');
      if (process.env.LIPLAB_APP_BUILD !== '1') return html;
      return html.replace(/[ \t]*<link rel="preload"[^>]*href="\/dev-[^"]*"[^>]*>\r?\n?/g, '');
    },
  };
}

// 앱(Capacitor) 빌드 종류별 서버 주소 — web/native/config.js 가 읽는다. 웹 빌드에서는 쓰이지 않는다.
// home: 집 서버(desk) 데모 — Cloudflare Tunnel 로 공개한 주소(liplab.app). 화면도 같은 서버가 내준다.
const API_ORIGINS = { staging: 'https://liplab-dev.fly.dev', exhibit: 'https://liplab-dev.fly.dev', production: '', home: 'https://liplab.app', emu: 'http://localhost:8799' /* 에뮬레이터 시험용(dev/emu-proxy.mjs) */ };

/** 서명 공개키(SPKI base64): deploy/home/ota-public-key.txt (공개해도 되는 값, 저장소에 있다) */
function otaPublicKey(mode) {
  if (mode !== 'home') return '';
  try { return readFileSync(resolve(HERE, '..', '..', 'deploy', 'home', 'ota-public-key.txt'), 'utf8').trim(); } catch { return ''; }
}

// 사용 기록(web/usage-log.js)이 '어느 빌드에서 났는지' 알리는 이름: 날짜-깃짧은이름(깃이 없으면 날짜만). LIPLAB_BUILD 로 정해도 된다.
function buildId() {
  const fixed = process.env.LIPLAB_BUILD || process.env.LIPLAB_BUILD_ID; // OTA 묶음 이름(make-ota.sh)과 같게
  if (fixed) return fixed.slice(0, 24);
  let sha = '';
  try { sha = execSync('git rev-parse --short=7 HEAD', { cwd: HERE, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* 깃 없음 */ }
  return `${new Date().toISOString().slice(0, 10).replace(/-/g, '')}${sha ? `-${sha}` : ''}`;
}

export default defineConfig(({ mode }) => ({
  define: {
    __BUILD__: JSON.stringify(buildId()),
    __API_ORIGIN__: JSON.stringify(API_ORIGINS[mode] ?? ''),
    // 전시 모드(시안 기록·데모 자동 로그인)는 '전시 앱 전용'으로만 켠다: mode 가 exhibit 일 때만.
    // staging(liplab-dev 시험판)·emu·production 은 실제 서비스 모드 — 일반 가입/소셜 로그인으로 쓰고 시안 값은 나오지 않는다.
    __EXHIBIT__: JSON.stringify(mode === 'exhibit'),
    // 화면 묶음 실시간 업데이트(OTA, native/ota.js): 주소·공개키가 둘 다 있을 때만 켜진다(home 빌드). 개인키는 desk secrets 에만 있다.
    __OTA_BASE__: JSON.stringify(process.env.LIPLAB_OTA_BASE ?? (mode === 'home' ? 'https://liplab.app/app-update' : '')),
    __OTA_PUBKEY__: JSON.stringify(process.env.LIPLAB_OTA_PUBKEY ?? otaPublicKey(mode)),
    __OTA_HTTP__: JSON.stringify(process.env.LIPLAB_OTA_HTTP === '1'), // 에뮬레이터 시험(localhost http)만
    __BUILD_ID__: JSON.stringify(process.env.LIPLAB_BUILD_ID ?? 'dev'), // YYYY.MM.DD.HHMM-커밋 (deploy/home/make-ota.sh 가 정한다)
  },
  root: WEB,
  base: './',
  publicDir: false,
  plugins: [...keepCssMarkers(), appOnlyHtml(), finishDist()],
  optimizeDeps: { entries: ['index.html'] },
  server: { host: '127.0.0.1', port: 5173, strictPort: false, proxy: PROXY },
  preview: { host: '127.0.0.1', port: 4173, proxy: PROXY },
  build: {
    outDir: DIST,
    emptyOutDir: true,
    target: 'es2022',
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: resolve(WEB, 'index.html'),
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
}));
