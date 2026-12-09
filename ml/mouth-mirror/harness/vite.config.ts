import { defineConfig } from 'vite';

// Built by ../render.mjs into a temp folder and served to headless Chromium through request interception (no port).
export default defineConfig({
  root: import.meta.dirname,
  logLevel: 'warn',
  build: { emptyOutDir: true, minify: false, sourcemap: false, chunkSizeWarningLimit: 4000 },
});
