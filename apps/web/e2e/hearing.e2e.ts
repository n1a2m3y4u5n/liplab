import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';

/**
 * The audiogram → sound difficulty model (hearing/audibility) on the screens that show the plan and the sound map.
 * A steep high-frequency audiogram; the learner has practised once, so today's step (ㅅ·ㅈ·ㅊ) may reorder its sets.
 */
const STEEP = [250, 500, 1000, 2000, 3000, 4000, 6000, 8000].map((hz, i) => ({ hz, left: [20, 20, 30, 55, 70, 80, 85, 90][i], right: [25, 25, 35, 60, 75, 85, 90, 95][i] }));

async function seed(page: Page, opts: { audiogram: unknown; device: string; sessions: unknown[]; onboarded?: boolean }) {
  await page.addInitScript((o) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const profile = {
      onboarded: o.onboarded ?? true, label: null, comm: 'speech', device: o.device, ciActivated: null, onset: 'postlingual', memory: 'yes', selfRating: 4,
      audiogram: o.audiogram, healthConsent: true, reading: 'fluent', isChild: false, goals: ['family'], minutes: 10,
      check: { doneAt: null, route: 'speaker', detected: 6, discrimination: 0.8, words: 0.6, dinSrt: null }, band: 3,
    };
    localStorage.setItem('liplab.profile.v1', JSON.stringify(profile));
    localStorage.setItem('liplab.practice.v1', JSON.stringify({ sessions: o.sessions }));
  }, opts);
}

function session() {
  const end = Date.now() - 2 * 86_400_000;
  const start = end - 9 * 60_000;
  const options = ['사', '자', '차'];
  const trials = Array.from({ length: 6 }, (_, i) => ({
    at: start + i * 30_000, contrast: 'ㅅ·ㅈ·ㅊ', options, answer: options[i % 3], picked: options[i % 3], correct: true, retest: false, hinted: false, ms: 1100, voice: i % 2 ? 'm1' : 'f1',
  }));
  return { id: 'e2e-hearing', unit: 's-j-ch', title: '첫소리 ㅅ · ㅈ · ㅊ 구별', focus: 'ㅅ·ㅈ·ㅊ', startedAt: start, endedAt: end, trials, effort: null };
}

// 오늘 '이렇게 맞췄어요' 타일: 무엇을 먼저 넣었는지 한 줄 + 아래 고지 한 줄(결정 0020 4번 덧붙임)
const NOTE = /ㅅ·ㅈ처럼 높은 소리를 먼저 넣었어요/;
const NOTICE = /청력도 맞춤은 앱의 예상이고, 청력검사가 아니에요\. 보청기를 끼면 다를 수 있어요\./;

test('home says why the audiogram moved a set to the front; the 학습 tab recommends the same step', async ({ page }) => {
  await seed(page, { audiogram: STEEP, device: 'ha-both', sessions: [session()] });
  await page.goto('/');
  const rec = page.locator('section[aria-labelledby="rec-title"]');
  await expect(rec.getByRole('heading', { level: 1, name: '높은 소리 구별' })).toBeVisible();
  // the reason sits in '이렇게 맞췄어요' (본문 바로 아래, PC는 두 칸 아래 전체 폭), still a guess and not a hearing test
  await expect(page.getByRole('heading', { name: '내 청력도에 맞춤' })).toBeVisible();
  await expect(page.getByText(NOTE)).toBeVisible();
  await expect(page.getByText(NOTICE)).toBeVisible();
  // 근거는 색 면 타일에 말줄임 없이 다 보인다(휴대폰에서도 '청력검사가 아니에요'까지): 펼치는 단추가 없다
  await expect(page.getByRole('button', { name: '자세히' })).toHaveCount(0);
  // 예전 학습 탭 듣기 방의 청력도 한 줄은 듣기 길과 함께 없어졌다(결정 0018): 학습 탭은 같은 단계에 '추천'을 붙여 오늘 연습으로 보낸다
  await page.goto('/practice');
  await expect(page.getByRole('tab', { name: /^듣기/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('region', { name: '단계' }).getByRole('link', { name: /^높은 소리 구별 .*추천$/ })).toHaveAttribute('href', '/session/today');
});

test('no audiogram or a cochlear implant: no note, same plan', async ({ page }) => {
  await seed(page, { audiogram: STEEP, device: 'ci-one', sessions: [session()] });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '높은 소리 구별' })).toBeVisible();
  await expect(page.getByText(/청력도로 보면/)).toHaveCount(0);
});

test('the start screen explains the hatched area as a guess, not a hearing test', async ({ page }) => {
  await seed(page, { audiogram: STEEP, device: 'none', sessions: [], onboarded: false });
  await page.goto('/start');
  await expect(page.getByText('들리기 어려울 수 있는 영역')).toBeVisible();
  // 청력 지도 아래 한 줄: 약해 보이는 소리 영역 + '앱의 예상 · 청력검사가 아니에요'(디자이너 3차 채점)
  await expect(page.getByText('높은 소리가 약해 보여요')).toBeVisible();
  await expect(page.getByText('앱의 예상 · 청력검사가 아니에요')).toBeVisible();
});
