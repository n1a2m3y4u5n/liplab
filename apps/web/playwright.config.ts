import { defineConfig, devices } from '@playwright/test';

// End-to-end smoke tests against the production build (`npm run build` first), served by `vite preview`.
// No dev middleware here: /dev-sound clips are absent, exactly like a fresh production deploy without content packs.
const PORT = 4173;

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
    { name: 'phone', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
