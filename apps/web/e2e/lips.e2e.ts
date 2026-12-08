import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';

/** An onboarded learner with no practice yet, seeded before the app boots (same pattern as learner.e2e.ts). */
async function seed(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const profile = {
      onboarded: true, label: null, comm: 'speech', device: 'ha-both', ciActivated: null, onset: 'postlingual', memory: 'yes', selfRating: 3,
      audiogram: null, healthConsent: false, reading: 'fluent', isChild: false, goals: ['family'], minutes: 10,
      check: { doneAt: null, route: 'speaker', detected: 6, discrimination: 0.8, words: null, dinSrt: null }, band: 2,
    };
    localStorage.setItem('liplab.profile.v1', JSON.stringify(profile));
    localStorage.setItem('liplab.practice.v1', JSON.stringify({ sessions: [] }));
    localStorage.removeItem('liplab.lips.v1');
  });
}

const VOICES = ['f1', 'm1', 'f2', 'm2', 'm3'];
const HANGUL = /^[가-힣]{1,4}$/;

test('lips: watch a lesson, practise lips-only to the end, the log is saved and the list shows it', async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page);

  // the list: six lessons, nothing seen yet
  await page.goto('/practice/lips');
  const list = page.getByRole('list', { name: '입모양 수업 6개' });
  await expect(list.getByRole('listitem')).toHaveCount(6);
  const first = list.getByRole('link', { name: /입술이 닫히는 소리/ });
  await expect(first).toContainText('처음');

  // a lesson: the engine-driven mouth plays (the word's syllables get marked as it speaks)
  await first.click();
  await expect(page.getByRole('heading', { level: 1, name: /입술이 닫히는 소리/ })).toBeVisible();
  await expect(page.getByText('미리보기 · 언어재활사 검수 전').first()).toBeVisible();
  const viewer = page.locator('#viewer');
  await viewer.getByRole('button', { name: '보기', exact: true }).click();
  await expect(viewer.getByRole('button', { name: '멈추기', exact: true })).toBeVisible();
  await expect(viewer.locator('[data-s="now"]').first()).toBeAttached({ timeout: 5_000 });
  // syllable step stops on a syllable; slow speed is one click away
  await viewer.getByRole('button', { name: '다음 음절' }).click();
  await viewer.getByRole('radio', { name: '천천히 0.5배' }).click();
  await expect(viewer.getByRole('radio', { name: '천천히 0.5배' })).toHaveAttribute('aria-checked', 'true');

  // practice: production has no clips, so lips-only, said honestly
  await page.getByRole('link', { name: '연습 시작' }).click();
  await expect(page).toHaveURL(/\/practice\/lips\/closed\/practice$/);
  await expect(page.getByText('입모양만으로 연습해요.')).toBeVisible();
  await page.getByRole('button', { name: '시작하기' }).click();

  let items = 0;
  for (; items < 20; items++) {
    const opt1 = page.locator('button[data-key="1"]');
    await expect(opt1).toBeEnabled({ timeout: 15_000 }); // answers open after the mouth has said the word once
    await opt1.click();
    const feedback = page.locator('[aria-live="polite"][data-tone]');
    await expect(feedback).toBeVisible();
    const done = page.getByRole('button', { name: '결과 보기' });
    if (await done.count()) {
      await done.click();
      break;
    }
    await page.getByRole('button', { name: '다음', exact: true }).click();
  }
  expect(items).toBeGreaterThanOrEqual(7);

  // the lips completion panel (not the listening Done screen)
  await expect(page.getByRole('heading', { level: 1, name: '연습을 마쳤어요' })).toBeVisible();
  await expect(page.getByRole('img', { name: /점수에 넣은 \d+문제 중 \d+개 맞았어요/ })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(1); // exactly one next step

  // the log: one lips session in the shared practice store, every trial in the shape the API accepts
  const sessions = await page.evaluate(() => JSON.parse(localStorage.getItem('liplab.practice.v1') ?? '{}').sessions);
  expect(sessions).toHaveLength(1);
  const log = sessions[0];
  expect(log.unit).toBe('lips:closed');
  expect(log.focus).toBe('ㅁ·ㅂ·ㅍ');
  expect(log.trials.length).toBe(items + 1);
  for (const t of log.trials) {
    expect(t.options.length).toBeGreaterThanOrEqual(2);
    expect(t.options.length).toBeLessThanOrEqual(4);
    for (const o of t.options) expect(o).toMatch(HANGUL);
    expect(t.options).toContain(t.answer);
    expect(t.correct).toBe(t.picked === t.answer);
    expect(VOICES).toContain(t.voice);
    expect(t.hinted).toBe(false); // lips-only: no sound was played
    expect(t.contrast.length).toBeLessThanOrEqual(40);
  }

  // back to the list: lesson 1 is now being practised, from the real log
  await page.goto('/practice/lips');
  await expect(page.getByRole('list', { name: '입모양 수업 6개' }).getByRole('link', { name: /입술이 닫히는 소리/ })).toContainText('연습 중');
});

test('lips: the practice keeps the mouth moving in reduced motion, slowed by default', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seed(page);
  await page.goto('/practice/lips/round/practice');
  await expect(page.getByRole('radio', { name: '천천히 0.5배' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: '시작하기' }).click();
  // the mouth still plays (the answers open only after it has moved through the word)
  await expect(page.locator('button[data-key="1"]')).toBeEnabled({ timeout: 15_000 });
});
