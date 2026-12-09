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

  // a lesson (decision 0017): title + one line, one mouth picture with a row of letter chips, one primary button.
  // The review status is a footnote, never a pill under the title; no dev toggle on a learner screen.
  await first.click();
  await expect(page.getByRole('heading', { level: 1, name: '입술이 닫히는 소리' })).toBeVisible();
  await expect(page.getByText(/언어재활사 검수 전/)).toHaveCount(1);
  await expect(page.getByText(/개발용|개발 서버/)).toHaveCount(0);
  const letters = page.getByRole('radiogroup', { name: '볼 글자' });
  await expect(letters.getByRole('radio')).toHaveCount(3);
  await letters.getByRole('radio', { name: 'ㅍ' }).click();
  await expect(letters.getByRole('radio', { name: 'ㅍ' })).toHaveAttribute('aria-checked', 'true');

  // the talking mouth plays (the word's syllables get marked as it speaks); slow speed is one click away
  const viewer = page.locator('#viewer');
  await viewer.getByRole('button', { name: '보기', exact: true }).click();
  await expect(viewer.getByRole('button', { name: '멈추기', exact: true })).toBeVisible();
  await expect(viewer.locator('[data-s="now"]').first()).toBeAttached({ timeout: 5_000 });
  await viewer.getByRole('radio', { name: '천천히' }).click();
  await expect(viewer.getByRole('radio', { name: '천천히' })).toHaveAttribute('aria-checked', 'true');

  // the still shapes and the side-by-side comparison moved to their own screen, one link away
  await page.getByRole('link', { name: /모양 하나씩 보기/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '모양 하나씩 보기' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: '한 모양씩' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: '나란히 비교' })).toBeVisible();
  // a shape's '움직임 보기' goes back to the lesson with that word moving
  await page.getByRole('link', { name: /‘바’ 움직임 보기/ }).click();
  await expect(page).toHaveURL(/\/practice\/lips\/closed\?w=/);
  await expect(page.getByRole('radiogroup', { name: '볼 낱말' }).getByRole('radio', { name: '바', exact: true })).toHaveAttribute('aria-checked', 'true');

  // practice: the one primary button says what it is and how long
  await page.getByRole('link', { name: /입만 보고 골라 보기 \d+문제/ }).click();
  await expect(page).toHaveURL(/\/practice\/lips\/closed\/practice$/);
  // the practice starts at once with the defaults (no intro, no 시작하기); the honest line sits above the question
  await expect(page.getByRole('button', { name: '시작하기' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: '입모양을 보고 골라 주세요' })).toBeVisible();
  await expect(page.getByText('입모양만으로 연습해요.')).toBeVisible();
  // the settings live behind the gear: a modal sheet that Esc closes, focus back on the gear
  const gear = page.getByRole('button', { name: '연습 설정' });
  await gear.click();
  const sheet = page.getByRole('dialog', { name: '연습 설정' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('입으로 같은 짝은 점수에 넣지 않고, 왜 같은지 보여 줘요.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(gear).toBeFocused();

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
  // no intro: the first item is already there, slowed
  await expect(page.getByRole('radio', { name: '천천히 0.5배' })).toHaveAttribute('aria-checked', 'true');
  // the mouth still plays (the answers open only after it has moved through the word)
  await expect(page.locator('button[data-key="1"]')).toBeEnabled({ timeout: 15_000 });
});
