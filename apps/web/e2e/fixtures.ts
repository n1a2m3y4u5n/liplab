import { test as base, expect, type ConsoleMessage } from '@playwright/test';

/**
 * Fails a test on any uncaught page error or console error, except the resource failures preview is built to have:
 * missing dev audio (no content packs) and the API (preview runs without it; the app must say so, not crash).
 */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      const ignore = (m: ConsoleMessage) =>
        /Failed to load resource/.test(m.text()) && /dev-sound|\/api\/|404/.test(`${m.location().url} ${m.text()}`);
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() === 'error' && !ignore(m)) problems.push(`console: ${m.text()} ${m.location().url}`);
      });
      await use(problems);
      expect(problems, 'page errors / console errors').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };
