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

// 2026-12-09: 고르는 3D 보기는 없다. 3D 얼굴은 개발·데모 빌드에서만 그리고, 그릴 수 없으면(이 시험 브라우저처럼)
// 그림 없이 한 줄만 쓴다. 예전 2D 입술 선화는 사장님 금지(만화 입 그림)라 걷어 냈다.
test('lips: no 3D picker, and without 3D the viewer shows one line instead of a cartoon mouth', async ({ page }) => {
  await seed(page);
  await page.goto('/practice/lips/round?face=3d&cam=side');
  const viewer = page.locator('#viewer');
  await expect(page.getByRole('heading', { level: 1, name: /둥근 입술/ })).toBeVisible();

  // no picker, no 3D choice, no canvas
  await expect(page.getByRole('radiogroup', { name: '입을 보는 방식' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: /3D/ })).toHaveCount(0);
  await expect(page.getByText(/3D/)).toHaveCount(1);
  await expect(viewer.getByText('이 기기에서는 3D 얼굴을 볼 수 없어요')).toBeVisible();
  await expect(viewer.locator('canvas')).toHaveCount(0);

  // 결정 0020: 얼굴은 하나로, 처음에는 첫 글자의 순간에 서 있다(칸은 눌러서 말하기 단추)
  await expect(viewer.getByRole('button', { name: /^‘ㅗ’ 입모양/ })).toBeVisible();
  await expect(viewer.getByText('옆모습')).toHaveCount(0);
  await page.getByRole('radiogroup', { name: '볼 낱말' }).getByRole('radio', { name: '우유', exact: true }).click();
  await expect(viewer.getByRole('button', { name: /말하는 입/ })).toBeVisible();
  await expect(viewer.getByRole('button', { name: '다시 보기', exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(viewer.locator('canvas')).toHaveCount(0);
});
