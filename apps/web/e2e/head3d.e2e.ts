import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';

/** An onboarded learner (same seed as lips.e2e.ts), with an old remembered 3D choice left on the device. */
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
    localStorage.setItem('liplab.lips.view.v1', JSON.stringify({ face: '3d', camera: 'side' }));
  });
}

// 2026-12-09: the learner-facing 3D head was taken out (the quality was not there). The 2D mouth is the only
// moving view; still pictures are mouth photos or the letter, big. The 3D code stays in src/avatar3d for later.
test('lips: learners get the 2D mouth only, even from an old 3D link or a remembered 3D choice', async ({ page }) => {
  await seed(page);
  await page.goto('/practice/lips/round?face=3d&cam=side');
  const viewer = page.locator('#viewer');
  await expect(page.getByRole('heading', { level: 1, name: /둥근 입술/ })).toBeVisible();

  // no picker, no 3D choice, no canvas
  await expect(page.getByRole('radiogroup', { name: '입을 보는 방식' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: /3D/ })).toHaveCount(0);
  await expect(page.getByText(/3D/)).toHaveCount(0);
  await expect(viewer.locator('canvas')).toHaveCount(0);

  // the 2D mouth (lips only, no line-drawn face) is there and speaks. 결정 0020: 얼굴은 하나로, 처음에는 첫 글자의 순간에 서 있다
  await expect(viewer.getByRole('img', { name: /^‘ㅗ’ 입모양/ })).toBeVisible();
  await expect(viewer.getByText('옆모습')).toHaveCount(0);
  await page.getByRole('radiogroup', { name: '볼 낱말' }).getByRole('radio', { name: '우유', exact: true }).click();
  await expect(viewer.getByRole('img', { name: /말하는 입/ })).toBeVisible();
  await expect(viewer.getByRole('button', { name: '다시 보기', exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(viewer.locator('canvas')).toHaveCount(0);
});
