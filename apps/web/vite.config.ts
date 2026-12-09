import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

/**
 * DEV ONLY: serves the old app's synthetic voice clips (Supertonic, licence under review — see
 * docs/01-strategy/07-ml-avatar.md) at /dev-sound/<id>.ogg so the prototype can play real audio.
 * Never bundled, never committed. Set LIPLAB_DEV_SOUND_DIR to override the folder.
 */
function devSound(): Plugin {
  const dir = process.env.LIPLAB_DEV_SOUND_DIR || 'D:/work/liplab-old/backend/data/sound/clips';
  // Maskers for the sound check (digits-in-noise): /dev-sound/noise/ssn.ogg (speech-shaped noise), babble.
  const noiseDir = path.join(dir, '..', 'noise');
  return {
    name: 'liplab-dev-sound',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/dev-sound', (req, res, next) => {
        const url = (req.url || '').split('?')[0];
        const noise = /^\/noise\/(ssn|babble)\.(ogg|m4a)$/.exec(url);
        if (noise) {
          const file = path.join(noiseDir, `${noise[1]}.${noise[2]}`);
          if (!fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
          res.setHeader('Content-Type', noise[2] === 'ogg' ? 'audio/ogg' : 'audio/mp4');
          res.setHeader('Cache-Control', 'max-age=3600');
          return fs.createReadStream(file).pipe(res);
        }
        const name = path.basename(url);
        if (!/^[0-9a-f]{16}\.(ogg|m4a)$/.test(name)) return next();
        const file = path.join(dir, name);
        if (!fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
        res.setHeader('Content-Type', name.endsWith('.ogg') ? 'audio/ogg' : 'audio/mp4');
        res.setHeader('Cache-Control', 'max-age=3600');
        fs.createReadStream(file).pipe(res);
      });
    },
  };
}

/**
 * DEV ONLY: serves the frozen dev stand-in head (the old app's Character Creator GLB — not ours to ship, see
 * docs/01-strategy/07-ml-avatar.md 4.1) at /dev-model/<name>.glb for the /lab/avatar viewer. Never copied into the repo,
 * public/ or the build. Set LIPLAB_DEV_MODEL_DIR to override the folder.
 */
function devModel(): Plugin {
  // the old CC stand-in head, plus the MetaHuman bake (scripts/metahuman/build_glb.py) in the dev-assets folder
  const dirs = [process.env.LIPLAB_DEV_MODEL_DIR || 'D:/work/liplab-old/frontend/public/models', 'D:/work/liplab-dev-assets/mh-glb'];
  return {
    name: 'liplab-dev-model',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/dev-model', (req, res) => {
        const name = (req.url || '').split('?')[0].replace(/^\//, '');
        const file = dirs.map((d) => path.join(d, name)).find((f) => fs.existsSync(f));
        if (!/^[a-z0-9_-]+\.glb$/.test(name) || !file) { res.statusCode = 404; return res.end(); }
        res.setHeader('Content-Type', 'model/gltf-binary');
        res.setHeader('Content-Length', String(fs.statSync(file).size));
        res.setHeader('Cache-Control', 'max-age=3600');
        fs.createReadStream(file).pipe(res);
      });
    },
  };
}

/**
 * DEV ONLY: mouth photos rendered from the dev stand-in head (src/lips/photos.ts) at /dev-lips/<name>.webp. Never copied
 * into the repo, public/ or the build; the MetaHuman renders replace them in public/lips/. LIPLAB_DEV_LIPS_DIR overrides.
 */
function devLips(): Plugin {
  const dir = process.env.LIPLAB_DEV_LIPS_DIR || 'D:/work/liplab-dev-assets/lips';
  return {
    name: 'liplab-dev-lips',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/dev-lips', (req, res) => {
        const name = (req.url || '').split('?')[0].replace(/^\//, '');
        const file = path.join(dir, name);
        if (!/^[a-z0-9_-]+\.webp$/.test(name) || !fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
        res.setHeader('Content-Type', 'image/webp');
        res.setHeader('Cache-Control', 'max-age=3600');
        fs.createReadStream(file).pipe(res);
      });
    },
  };
}

/**
 * BUILD ONLY: a Content-Security-Policy <meta> for the app document (security review L8). The dev server is left alone:
 * its React refresh preamble is an inline script. Scripts come only from this origin ('wasm-unsafe-eval' lets three.js
 * decoders compile WebAssembly; no eval); the API is this origin or the absolute VITE_API_BASE; recordings and exports
 * are blob: (GLB-embedded textures are read back through fetch(blob:), hence connect-src blob:). style-src keeps 'unsafe-inline': motion's popLayout inserts a <style> at runtime, and styles cannot run
 * code. frame-ancestors (clickjacking) and report-uri are ignored in a <meta>: the host must send them as headers.
 */
function csp(apiBase: string | undefined): Plugin {
  const api = apiBase && /^https?:\/\//i.test(apiBase) ? ` ${new URL(apiBase).origin}` : '';
  const policy = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    // blob:: three.js GLTFLoader가 GLB에 묶인 텍스처를 blob URL로 만들어 fetch로 읽는다(같은 문서가 만든 것만 해당)
    `connect-src 'self' blob:${api}`,
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
  return {
    name: 'liplab-csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }],
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), devSound(), devModel(), devLips(), csp(loadEnv(mode, process.cwd(), 'VITE_').VITE_API_BASE)],
  // DEV ONLY: same-origin /api → the local API (apps/api, `python dev.py`). The API already lives under /api/v1, so no
  // rewrite; Origin and cookies pass through untouched (CSRF checks the page origin, 127.0.0.1:5173).
  // 시험용 임시 빌드(dist-*.local 등)를 감시하면 파일 잠김(EBUSY)으로 개발 서버가 죽는다
  server: { host: '127.0.0.1', port: 5173, proxy: { '/api': { target: 'http://127.0.0.1:8000' } }, watch: { ignored: ['**/dist*/**', '**/test-results/**', '**/playwright-report/**'] } },
  // three.js (lab/avatar only) gets its own vendor chunk with its own size budget (scripts/size-budget.mjs).
  build: { rollupOptions: { output: { manualChunks: (id) => (id.includes('/node_modules/three/') ? 'three' : undefined) } } },
}));
