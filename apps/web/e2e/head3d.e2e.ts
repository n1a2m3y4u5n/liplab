import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';

/** An onboarded learner (same seed as lips.e2e.ts), with the drawing as the remembered view. */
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
    localStorage.removeItem('liplab.lips.view.v1');
  });
}

test('lips: the 3D head is an opt-in preview — switch to it, change the camera, play, come back to the drawing', async ({ page }) => {
  test.setTimeout(90_000);
  await seed(page);
  await page.goto('/practice/lips/round');
  const viewer = page.locator('#viewer');

  // the drawing stays the default teaching view; nothing of three.js is loaded yet
  const faces = viewer.getByRole('radiogroup', { name: '입을 보는 방식' });
  await expect(faces.getByRole('radio', { name: '그림' })).toHaveAttribute('aria-checked', 'true');
  await expect(viewer.locator('canvas')).toHaveCount(0);

  // 3D: a canvas, the honest preview label (on the picture and in the note), camera choices
  await faces.getByRole('radio', { name: '3D 얼굴 미리보기' }).click();
  await expect(viewer.locator('canvas')).toHaveCount(1);
  await expect(viewer.locator('[data-ready]')).toBeVisible({ timeout: 30_000 });
  await expect(viewer.getByText('3D 미리보기')).toBeVisible();
  await expect(viewer.getByText(/3D 얼굴은 미리보기예요/)).toBeVisible();
  await expect(viewer.getByText('엔진이 움직이는 3D 얼굴 · 소리 없음')).toBeVisible();

  const cams = viewer.getByRole('radiogroup', { name: '3D 얼굴을 보는 방향' });
  for (const name of ['옆에서 보기', '입 가까이 보기', '앞에서 보기']) {
    await cams.getByRole('radio', { name }).click();
    await expect(cams.getByRole('radio', { name })).toHaveAttribute('aria-checked', 'true');
  }

  // it speaks: play runs the same clock as the drawing, to the end of the word
  await viewer.getByRole('button', { name: '보기', exact: true }).click();
  await expect(viewer.getByRole('button', { name: '멈추기', exact: true })).toBeVisible();
  await expect(viewer.getByRole('button', { name: '다시 보기', exact: true })).toBeVisible({ timeout: 15_000 });

  // the canvas actually drew something: the stage looks different with the canvas hidden
  const stage = viewer.locator('[data-ready]');
  const withHead = await stage.screenshot();
  await stage.locator('canvas').evaluate((c: HTMLCanvasElement) => (c.style.visibility = 'hidden'));
  const without = await stage.screenshot();
  await stage.locator('canvas').evaluate((c: HTMLCanvasElement) => (c.style.visibility = ''));
  expect(withHead.equals(without)).toBe(false);

  // the choice is remembered on this device, and a link can ask for it
  await page.reload();
  await expect(viewer.getByRole('radiogroup', { name: '입을 보는 방식' }).getByRole('radio', { name: '3D 얼굴 미리보기' })).toHaveAttribute('aria-checked', 'true');
  await expect(viewer.locator('canvas')).toHaveCount(1);

  // back to the drawing: the canvas goes away, the 2D mouth is back
  await viewer.getByRole('radiogroup', { name: '입을 보는 방식' }).getByRole('radio', { name: '그림' }).click();
  await expect(viewer.locator('canvas')).toHaveCount(0);
  await expect(viewer.getByText('옆모습')).toBeVisible();
});

test('lips: a link can open the 3D head from the side', async ({ page }) => {
  await seed(page);
  await page.goto('/practice/lips/round?face=3d&cam=side');
  const viewer = page.locator('#viewer');
  await expect(viewer.locator('[data-camera="side"][data-ready]')).toBeVisible({ timeout: 30_000 });
  await expect(viewer.getByRole('radiogroup', { name: '3D 얼굴을 보는 방향' }).getByRole('radio', { name: '옆에서 보기' })).toHaveAttribute('aria-checked', 'true');
});
