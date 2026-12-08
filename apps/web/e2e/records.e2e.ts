import { test, expect } from './fixtures.ts';
import type { Locator, Page } from '@playwright/test';
import { makeHistory } from './support/make-history.mjs';

/** Every key of a generated learner, written before the app boots (same pattern as learner.e2e.ts). */
async function seed(page: Page, data: Record<string, unknown>) {
  await page.addInitScript((kv) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, JSON.stringify(v));
  }, data);
}

type Trial = { correct: boolean; retest: boolean };
type Log = { unit: string; startedAt: number; endedAt: number; trials: Trial[] };

/** Per-day minutes for the seven days of a week list, read from its screen-reader text ("12분 연습"). */
async function weekMinutes(list: Locator): Promise<number[]> {
  const items = await list.locator('li').allTextContents();
  return items.map((t) => Number(/(\d+)분 연습/.exec(t)?.[1] ?? 0));
}

test('a fresh learner sees designed empty states, never sample numbers', async ({ page }) => {
  await seed(page, makeHistory({ empty: true, band: 2 }));

  await page.goto('/records');
  await expect(page.locator('h1')).toHaveText('기록');
  await expect(page.getByRole('heading', { name: '아직 연습 기록이 없어요' })).toBeVisible();
  await expect(page.getByRole('link', { name: /첫 연습 \d+분 시작/ }).first()).toHaveAttribute('href', '/session/today');
  await expect(page.getByRole('heading', { name: '자주 바꿔 들은 짝' })).toBeVisible();
  await expect(page.getByText(/듣기 연습을 마치면 첫 시도에서 서로 바꿔 들은/)).toBeVisible();
  // the old prototype learner and numbers are gone
  await expect(page.getByText('지은')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /연습 기록 \d/ })).toHaveCount(0);

  await page.goto('/records/map');
  await expect(page.getByText('아직 연습한 소리가 없어요.')).toBeVisible();
  await page.goto('/records/notes');
  await expect(page.getByText('아직 노트가 없어요.')).toBeVisible();
  await page.goto('/practice/review');
  await expect(page.getByRole('heading', { name: '아직 복습할 짝이 없어요' })).toBeVisible();
  await page.goto('/practice');
  await expect(page.getByText('복습할 짝 아직 없어요')).toBeVisible();
  await expect(page.getByRole('heading', { name: '앞으로 열릴 단원' })).toBeVisible();
});

test('a seeded three-week history shows the same numbers on Records as on Home', async ({ page }) => {
  const data = makeHistory({ weeks: 3, band: 4 });
  const sessions = (data['liplab.practice.v1'] as { sessions: Log[] }).sessions;
  await seed(page, data);

  await page.goto('/');
  const homeWeek = page.locator('section[aria-labelledby="week-title"] ol');
  await expect(homeWeek.locator('li')).toHaveCount(7);
  const homeDays = await weekMinutes(homeWeek);
  const homeDone = Number(/중\s*(\d+)일/.exec((await page.getByText(/목표 주 3일 중/).textContent()) ?? '')?.[1]);
  const homeFamiliar = (await page.getByText(/익숙한 소리/).first().textContent())?.match(/(\d+)\/\d+/)?.[1];
  const homeFirst = await page.locator('section[aria-labelledby="recent-title"] tbody tr td:nth-child(3)').allTextContents();

  await page.goto('/records');
  const recWeek = page.locator('section[aria-labelledby="cal-h"] ol');
  await expect(recWeek.locator('li')).toHaveCount(7);
  expect(await weekMinutes(recWeek)).toEqual(homeDays);
  await expect(page.locator('section[aria-labelledby="cal-h"]')).toContainText(`${homeDone}일 연습했어요`);
  await expect(page.getByRole('heading', { name: /^익숙해진 소리/ })).toContainText(`${homeFamiliar}/`);
  // the newest rows of the session list carry the same first-try % as Home's recent table
  const recFirst = await page.locator('section[aria-labelledby="ses-h"] li').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('.mono')].pop()?.textContent));
  expect(recFirst.slice(0, homeFirst.length)).toEqual(homeFirst);

  // ledger totals, recomputed here from the seeded log with Home's day rule
  const byDay = new Map<string, number>();
  for (const s of sessions) {
    const d = new Date(s.startedAt).toDateString();
    byDay.set(d, (byDay.get(d) ?? 0) + (s.endedAt - s.startedAt));
  }
  const minutes = [...byDay.values()].reduce((a, ms) => a + Math.max(1, Math.round(ms / 60000)), 0);
  const first = sessions.flatMap((s) => s.trials.filter((t) => !t.retest));
  const ledger = page.locator('dl').first();
  await expect(ledger).toContainText(`연습한 날${byDay.size}일`);
  await expect(ledger).toContainText(`연습 시간${minutes}분`);
  await expect(ledger).toContainText(`들은 문항${first.length}개`);
  await expect(ledger).toContainText(`첫 시도 정답${Math.round((first.filter((t) => t.correct).length / first.length) * 100)}%`);

  // lipreading sessions are labelled, and the confused pairs come from the listening log
  await expect(page.locator('section[aria-labelledby="ses-h"]').getByText('입모양').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: '자주 바꿔 들은 짝' })).toBeVisible();
  await expect(page.getByText(/첫 시도에서 서로 바꿔 들은 횟수/)).toBeVisible();
});

test('the printable report renders from the log, with the learner’s own 호칭', async ({ page }) => {
  await seed(page, makeHistory({ weeks: 3, band: 4, label: '민지' }));
  await page.goto('/records/report');
  await expect(page.locator('h1')).toContainText('민지');
  await expect(page.getByRole('button', { name: '인쇄 · PDF 저장' })).toBeVisible();
  await expect(page.getByText('청력검사 결과가 아니에요.')).toBeVisible();
  // one row per sound the learner has heard; the rest are named in one line under the table
  const heardRows = page.locator('table').first().locator('tbody tr');
  const heard = await heardRows.count();
  expect(heard).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { name: /^소리별 첫 시도 정답/ })).toContainText(`들은 소리 ${heard}개`);
  const unheard = ((await page.getByText(/아직 듣지 않은 소리:/).textContent()) ?? '').replace(/\(.*\)/, '').split('아직 듣지 않은 소리:')[1]?.trim().split(/\s+/).filter(Boolean) ?? [];
  expect(heard + unheard.length).toBe(20);
  // one row per synthetic voice
  await expect(page.locator('table').nth(1).locator('tbody tr')).toHaveCount(3);
  await expect(page.getByRole('heading', { name: /잡음 속 듣기/ })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: '인쇄 · PDF 저장' })).toBeHidden();
  await expect(page.getByRole('article')).toBeVisible();
});

test('the report for a learner with no practice says so instead of inventing a sheet', async ({ page }) => {
  await seed(page, makeHistory({ empty: true, band: 3 }));
  await page.goto('/records/report');
  await expect(page.locator('h1')).toHaveText('듣기 연습 기록');
  await expect(page.getByRole('heading', { name: '아직 연습 기록이 없어요' })).toBeVisible();
  await expect(page.getByText('아직 연습 전')).toBeVisible();
});
