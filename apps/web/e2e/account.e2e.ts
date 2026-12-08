import type { Page, Route } from '@playwright/test';
import { test, expect } from './fixtures';

/**
 * Whose records are whose on a shared device (docs/security/review-2026-12-09.md H1, M4), against a small fake of the
 * auth and practice-log API: records made before signing in go up only after 올리기, and logging out takes the
 * account's backed-up records off the device by default. The rules themselves are unit-tested in src/state/owner.test.ts.
 */
const LEARNER = 'L1';
const DAY = 86_400_000;

type Db = { signedIn: boolean; posted: { ids: string[]; body: string }[] };

const sess = (id: string, daysAgo: number, extra: Record<string, unknown> = {}) => {
  const startedAt = Date.now() - daysAgo * DAY;
  return {
    id, unit: 's-j-ch', title: '첫소리 ㅅ · ㅈ · ㅊ 구별', focus: 'ㅅ·ㅈ·ㅊ', startedAt, endedAt: startedAt + 300_000, effort: 3,
    trials: [{ at: startedAt + 5_000, contrast: 'ㅅ·ㅈ·ㅊ', options: ['사', '자', '차'], answer: '사', picked: '사', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1' }],
    ...extra,
  };
};

async function serve(page: Page, db: Db) {
  await page.route('**/api/**', async (route: Route) => {
    const req = route.request();
    const method = req.method();
    const path = new URL(req.url()).pathname.replace(/^\/api\/v1/, '');
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const problem = (status: number, code: string) =>
      route.fulfill({ status, contentType: 'application/problem+json', body: JSON.stringify({ type: 'about:blank', title: code, status, code }) });
    const user = { id: 'u1', kind: 'self', status: 'active' };

    if (method === 'POST' && path === '/auth/login') {
      db.signedIn = true;
      return json(200, { user, csrfToken: 'csrf-1' });
    }
    if (method === 'POST' && path === '/auth/logout') {
      db.signedIn = false;
      return json(200, { ok: true });
    }
    if (method === 'GET' && path === '/auth/session') return db.signedIn ? json(200, { user, csrfToken: 'csrf-1' }) : problem(401, 'UNAUTHENTICATED');
    if (!db.signedIn) return problem(401, 'UNAUTHENTICATED');
    if (method === 'GET' && path === '/learners') return json(200, [{ id: LEARNER, kind: 'self', displayName: '나' }]);
    if (path === `/learners/${LEARNER}/practice-log`) {
      if (method === 'GET') return json(200, { items: [], nextCursor: null, hasMore: false });
      const body = req.postData() ?? '{}';
      const ids = (JSON.parse(body) as { sessions: { id: string }[] }).sessions.map((s) => s.id);
      db.posted.push({ ids, body });
      return json(200, { results: ids.map((id) => ({ id, status: 'created' })) });
    }
    return problem(404, 'NOT_FOUND');
  });
}

/** Seed storage once (not on every navigation, so the app's own writes survive a reload). */
async function seed(page: Page, entries: Record<string, unknown>) {
  await page.addInitScript((e) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(e)) localStorage.setItem(k, JSON.stringify(v));
  }, entries);
}
const stored = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

test('records made before signing in go up only after 올리기', async ({ page }) => {
  const db: Db = { signedIn: false, posted: [] };
  await serve(page, db);
  // a log written before owner tags, while signed out: the records stay the device's own
  await seed(page, { 'liplab.practice.v1': { sessions: [sess('d1', 3), sess('d2', 2)] } });

  await page.goto('/me/account?mode=login');
  await page.getByLabel('이메일').fill('me@example.com');
  await page.getByLabel('비밀번호', { exact: true }).fill('a-long-password');
  await page.locator('form').getByRole('button', { name: '로그인' }).click();

  const ask = page.getByRole('region', { name: '이 기기에 있는 연습 기록을 이 계정에 올릴까요?' });
  await expect(ask).toBeVisible();
  await expect(ask).toContainText('2회');
  await page.waitForTimeout(2_500); // longer than the outbox debounce: nothing goes up on its own
  expect(db.posted).toEqual([]);

  await ask.getByRole('button', { name: '올리기' }).click();
  await expect(ask).toBeHidden();
  await expect.poll(() => db.posted.flatMap((p) => p.ids).sort(), { timeout: 10_000 }).toEqual(['d1', 'd2']);
  expect(db.posted.map((p) => p.body).join('')).not.toMatch(/learnerId|"local"/); // owner tags stay on the device
  await expect(page.getByText('모든 기록이 백업됐어요')).toBeVisible();
  expect((await stored(page, 'liplab.practice.v1')).sessions.map((s: { learnerId?: string }) => s.learnerId)).toEqual([LEARNER, LEARNER]);
});

test('이 기기에만 두기 keeps them here and never asks again', async ({ page }) => {
  const db: Db = { signedIn: true, posted: [] };
  await serve(page, db);
  await seed(page, {
    'liplab.auth.v1': { signedIn: true, learnerId: LEARNER },
    'liplab.practice.v1': { owned: 1, sessions: [sess('d1', 3)] },
  });
  await page.goto('/me/account');
  const ask = page.getByRole('region', { name: '이 기기에 있는 연습 기록을 이 계정에 올릴까요?' });
  await ask.getByRole('button', { name: '이 기기에만 두기' }).click();
  await expect(ask).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { name: '계정과 백업' })).toBeVisible();
  await expect(ask).toHaveCount(0);
  await page.waitForTimeout(2_000);
  expect(db.posted).toEqual([]);
});

test('logging out removes the account’s backed-up records from this device by default', async ({ page }) => {
  const db: Db = { signedIn: true, posted: [] };
  await serve(page, db);
  await seed(page, {
    'liplab.auth.v1': { signedIn: true, learnerId: LEARNER },
    'liplab.practice.v1': { owned: 1, sessions: [sess('up', 3, { learnerId: LEARNER }), sess('mine', 2, { local: true })] },
    'liplab.sync.v1': { learners: { [LEARNER]: { synced: ['up'], conflicts: [], rejected: [], cursor: '1', lastSyncAt: Date.now() - DAY } } },
    'liplab.homework.v1': { learnerId: LEARNER, items: [] },
  });

  await page.goto('/me/account');
  await expect(page.getByText('모든 기록이 백업됐어요')).toBeVisible();
  await page.getByRole('button', { name: '로그아웃' }).click();
  const confirm = page.getByRole('group', { name: '로그아웃 확인' });
  await expect(confirm.getByRole('radio', { name: /이 기기에서 지우기/ })).toBeChecked();
  await expect(confirm.getByRole('radio', { name: /이 기기에 남겨 두기/ })).not.toBeChecked();
  await confirm.getByRole('button', { name: '로그아웃' }).click();

  await expect(page.getByText('지금 연습 기록은 이 기기에만 있어요.')).toBeVisible();
  await expect.poll(async () => (await stored(page, 'liplab.practice.v1')).sessions.map((s: { id: string }) => s.id)).toEqual(['mine']);
  expect((await stored(page, 'liplab.sync.v1')).learners).toEqual({}); // the next sign-in restores in full
  expect(await stored(page, 'liplab.homework.v1')).toEqual({ learnerId: null, items: [] });
  expect(await stored(page, 'liplab.auth.v1')).toMatchObject({ signedIn: false, learnerId: null });
});

test('이 기기에 남겨 두기 keeps everything visible, as before', async ({ page }) => {
  const db: Db = { signedIn: true, posted: [] };
  await serve(page, db);
  await seed(page, {
    'liplab.auth.v1': { signedIn: true, learnerId: LEARNER },
    'liplab.practice.v1': { owned: 1, sessions: [sess('up', 3, { learnerId: LEARNER })] },
    'liplab.sync.v1': { learners: { [LEARNER]: { synced: ['up'], conflicts: [], rejected: [], cursor: '1', lastSyncAt: Date.now() - DAY } } },
  });
  await page.goto('/me/account');
  await page.getByRole('button', { name: '로그아웃' }).click();
  const confirm = page.getByRole('group', { name: '로그아웃 확인' });
  await confirm.getByText('이 기기에 남겨 두기').click();
  await expect(confirm.getByRole('radio', { name: /이 기기에 남겨 두기/ })).toBeChecked();
  await confirm.getByRole('button', { name: '로그아웃' }).click();
  await expect(page.getByText('지금 연습 기록은 이 기기에만 있어요.')).toBeVisible();
  expect((await stored(page, 'liplab.practice.v1')).sessions.map((s: { id: string }) => s.id)).toEqual(['up']);
});
