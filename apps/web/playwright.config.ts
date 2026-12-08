import { defineConfig, devices } from '@playwright/test';

// End-to-end smoke tests against the production build (`npm run build` first), served by `vite preview`.
// No dev middleware here: /dev-sound clips are absent, exactly like a fresh production deploy without content packs.
// E2E_PORT: run a second copy (e.g. a scratch worktree) without reusing another checkout's preview server on 4173.
const PORT = Number(process.env.E2E_PORT ?? 4173);
// *.dev.e2e.ts: the listening units only open where clips exist, so they run on the Vite dev server (the dev clip
// index is present) with every /dev-sound request answered by a generated tone in the test, never the real files.
const DEV_PORT = Number(process.env.E2E_DEV_PORT ?? PORT + 1);
const DEV_TESTS = /.*\.dev\.e2e\.ts$/;
const dev = { baseURL: `http://127.0.0.1:${DEV_PORT}`, launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } };

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.e2e\.ts$/, // not *.spec/*.test so Vitest never picks these up
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'ko-KR',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'phone', testIgnore: DEV_TESTS, use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'desktop', testIgnore: DEV_TESTS, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'dev-phone', testMatch: DEV_TESTS, use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true, ...dev } },
    { name: 'dev-desktop', testMatch: DEV_TESTS, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, ...dev } },
  ],
  webServer: [
    {
      command: `npx vite preview --port ${PORT} --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${PORT}/`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: `npx vite --port ${DEV_PORT} --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${DEV_PORT}/`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
