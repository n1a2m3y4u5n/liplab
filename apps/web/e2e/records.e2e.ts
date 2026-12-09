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
  await expect(page.locator('h1')).toHaveText('연습 기록'); // v4: 기록 is no longer a tab; the page is 나 → 연습 기록
  await expect(page.getByRole('heading', { name: '아직 연습 기록이 없어요' })).toBeVisible();
  await expect(page.getByRole('link', { name: /첫 연습 \d+분 시작/ }).first()).toHaveAttribute('href', '/session/today');
  // 결정 0017: 연습 기록은 '이번 주'만 답하고, 소리 지도와 흐름은 한 줄씩 자세히 화면으로 보낸다
  await expect(page.getByRole('link', { name: /소리 지도 자세히/ })).toHaveAttribute('href', '/records/map');
  await expect(page.getByRole('link', { name: /흐름 자세히/ })).toHaveAttribute('href', '/records/trends');
  // the old prototype learner and numbers are gone
  await expect(page.getByText('지은')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /연습 기록 \d/ })).toHaveCount(0);

  await page.goto('/records/map');
  await expect(page.getByText('아직 연습한 소리가 없어요.')).toBeVisible();
  await expect(page.getByRole('heading', { name: '자주 바꿔 들은 짝' })).toBeVisible();
  await expect(page.getByText('듣기 연습을 하면 바꿔 들은 짝이 모여요.')).toBeVisible();
  // 들은 소리가 없으면 소리별 표 대신 한 줄
  await expect(page.locator('section[aria-labelledby="tbl-h"] table')).toHaveCount(0);
  await expect(page.getByText(/아직 듣지 않은 소리 20개/)).toBeVisible();
  await page.goto('/records/notes');
  await expect(page.getByText('아직 노트가 없어요.')).toBeVisible();
  await page.goto('/practice/review');
  await expect(page.getByRole('heading', { name: '아직 복습할 짝이 없어요' })).toBeVisible();
  await page.goto('/practice?track=listen');
  await expect(page.getByRole('link', { name: /다시 들을 짝[\s,]*아직 없어요/ })).toHaveAttribute('href', '/practice/review');
  // 예전 '듣기 단원' 목록 대신 듣기의 진도와 단계(결정 0018): 새 학습자는 0부터, 지어낸 숫자 없이
  await expect(page.getByRole('tab', { name: /^듣기/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText(/^익숙해진 수업 0 \/ \d+$/)).toBeVisible();
  await expect(page.getByRole('heading', { name: '단계', exact: true })).toBeVisible();
});

test('a seeded three-week history shows the same numbers on Records as on Home', async ({ page }) => {
  const data = makeHistory({ weeks: 3, band: 4 });
  const sessions = (data['liplab.practice.v1'] as { sessions: Log[] }).sessions;
  await seed(page, data);

  await page.goto('/');
  // 오늘 화면 '이번 주' 줄의 연습한 날·시간을 읽는다(결정 0023: 이번 주 카드·익숙해진 소리 막대는 걷어 냈다)
  const homeWeekLine = page.locator('section[aria-labelledby="today-week"]').getByRole('link', { name: /^연습한 날/ });
  const homeWeekText = (await homeWeekLine.textContent()) ?? '';
  const homeDone = Number(/(\d+)일/.exec(homeWeekText)?.[1]);
  const homeMin = Number(/(\d+)분/.exec(homeWeekText)?.[1]);
  expect(Number.isInteger(homeDone)).toBe(true);
  expect(Number.isInteger(homeMin)).toBe(true);

  await page.goto('/records');
  const week = page.locator('section[aria-labelledby="week-h"]');
  const recWeek = week.locator('ol');
  await expect(recWeek.locator('li')).toHaveCount(7);
  const recDays = await weekMinutes(recWeek);
  expect(recDays.filter((m) => m > 0)).toHaveLength(homeDone);
  expect(recDays.reduce((a, m) => a + m, 0)).toBe(homeMin);
  // 이번 주 숫자 칸의 연습한 날과 시간 = 오늘 화면 '이번 주' 줄의 값
  await expect(week.locator('dl')).toContainText(`연습한 날${homeDone}일`);
  await expect(week.locator('dl')).toContainText(`연습 시간${homeMin}분`);
  const recFamiliar = (await page.getByRole('link', { name: /소리 지도 자세히/ }).textContent())?.match(/(\d+)\s*\/\s*\d+/)?.[1];
  expect(recFamiliar).toBeTruthy();
  // 최근 연습은 5줄과 전체 보기, 독화(입모양) 연습은 수업 이름 옆에 '독화' 꼬리표가 붙는다(결정 0020)
  const ses = page.locator('section[aria-labelledby="ses-h"]');
  await expect(ses.locator('li')).toHaveCount(5);
  await ses.getByRole('button', { name: /전체 보기/ }).click();
  expect(await ses.locator('li').count()).toBeGreaterThan(5);
  await expect(ses.getByText(/독화/).first()).toBeVisible();

  // all-time totals live on 나 ('지금까지' 숫자 셋), recomputed here from the seeded log with Home's day rule
  const byDay = new Map<string, number>();
  for (const s of sessions) {
    const d = new Date(s.startedAt).toDateString();
    byDay.set(d, (byDay.get(d) ?? 0) + (s.endedAt - s.startedAt));
  }
  const minutes = [...byDay.values()].reduce((a, ms) => a + Math.max(1, Math.round(ms / 60000)), 0);
  const first = sessions.flatMap((s) => s.trials.filter((t) => !t.retest));
  await page.goto('/me');
  // 익숙해진 소리 숫자와 이번 주 숫자는 나 화면에서도 연습 기록·오늘 화면과 같다
  await expect(page.getByRole('link', { name: /^내 소리 지도/ })).toContainText(`${recFamiliar}/`);
  await expect(page.getByRole('link', { name: /^연습 기록/ })).toContainText(`이번 주 ${homeDone}일, ${homeMin}분`);
  const ledger = page.locator('dl[aria-label="지금까지 연습"]');
  await expect(ledger).toContainText(`연습한 날${byDay.size}일`);
  await expect(ledger).toContainText(`연습 시간${minutes}분`);
  // 대표 숫자는 익숙한 짝·보기 수, 처음에 바로 맞힌 비율은 그 아래 한 줄(언어재활사·시니어 3차 채점)
  await expect(page.getByText(`처음에 바로 맞힘 ${Math.round((first.filter((t) => t.correct).length / first.length) * 100)}%, 80% 안팎이면 알맞아요`)).toBeVisible();

  // the confused pairs come from the listening log, on the sound map
  await page.goto('/records/map');
  await expect(page.getByRole('heading', { name: '자주 바꿔 들은 짝' })).toBeVisible();
  await expect(page.getByText(/처음 들었을 때 바꿔 들은 횟수/)).toBeVisible();

  // 흐름 자세히: 한 번에 그래프 하나, 결과 문장이 먼저
  await page.goto('/records/trends');
  await expect(page.locator('h1')).toHaveText('흐름 자세히');
  await expect(page.getByRole('heading', { name: '익숙해진 소리' })).toBeVisible();
  await page.getByRole('radio', { name: '힘듦' }).click();
  await expect(page).toHaveURL(/\/records\/trends\?v=effort$/);
  await expect(page.getByRole('heading', { name: '힘듦' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '익숙해진 소리' })).toHaveCount(0);
});

test('the printable report renders from the log, with the learner’s own 호칭', async ({ page }) => {
  await seed(page, makeHistory({ weeks: 3, band: 4, label: '민지' }));
  await page.goto('/records/report');
  await expect(page.locator('h1')).toContainText('민지');
  await expect(page.getByRole('button', { name: '인쇄하거나 PDF로 저장' })).toBeVisible();
  await expect(page.getByText('청력검사 결과가 아니에요.')).toBeVisible();
  // one row per sound the learner has heard; the rest are named in one line under the table
  const heardRows = page.locator('table').first().locator('tbody tr');
  const heard = await heardRows.count();
  expect(heard).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { name: /^소리별 처음에 바로 맞힘/ })).toContainText(`들은 소리 ${heard}개`);
  const unheard = ((await page.getByText(/아직 듣지 않은 소리:/).textContent()) ?? '').replace(/\(.*\)/, '').split('아직 듣지 않은 소리:')[1]?.trim().split(/\s+/).filter(Boolean) ?? [];
  expect(heard + unheard.length).toBe(20);
  // one row per synthetic voice
  await expect(page.locator('table').nth(1).locator('tbody tr')).toHaveCount(3);
  await expect(page.getByRole('heading', { name: /잡음 속 듣기/ })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: '인쇄하거나 PDF로 저장' })).toBeHidden();
  await expect(page.getByRole('article')).toBeVisible();
});

test('the report for a learner with no practice says so instead of inventing a sheet', async ({ page }) => {
  await seed(page, makeHistory({ empty: true, band: 3 }));
  await page.goto('/records/report');
  await expect(page.locator('h1')).toHaveText('듣기 연습 기록');
  await expect(page.getByRole('heading', { name: '아직 연습 기록이 없어요' })).toBeVisible();
  await expect(page.getByText('아직 연습 전')).toBeVisible();
});
