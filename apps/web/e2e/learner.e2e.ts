import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';

/** An onboarded learner (band 2 unless given), optionally with practice history, seeded before the app boots. */
async function seed(page: Page, band: number, sessions: unknown[] = []) {
  await page.addInitScript(([b, s]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const profile = {
      onboarded: true, label: null, comm: 'speech', device: 'ha-both', ciActivated: null, onset: 'postlingual', memory: 'yes', selfRating: 3,
      audiogram: null, healthConsent: false, reading: 'fluent', isChild: false, goals: ['family'], minutes: 10,
      check: { doneAt: null, route: 'speaker', detected: 6, discrimination: 0.8, words: null, dinSrt: null }, band: b,
    };
    localStorage.setItem('liplab.profile.v1', JSON.stringify(profile));
    localStorage.setItem('liplab.practice.v1', JSON.stringify({ sessions: s }));
  }, [band, sessions] as const);
}

function session(minutesAgo: number) {
  const end = Date.now() - minutesAgo * 60_000;
  const start = end - 9 * 60_000;
  const sets = [['사', '자', '차'], ['소', '조', '초']];
  const trials = Array.from({ length: 12 }, (_, i) => {
    const options = sets[i % 2]!;
    const answer = options[i % 3]!;
    const miss = i % 4 === 0;
    return { at: start + i * 30_000, contrast: 'ㅅ·ㅈ·ㅊ', options, answer, picked: miss ? options[(i + 1) % 3]! : answer, correct: !miss, retest: false, hinted: false, ms: 1100, voice: i % 2 ? 'm1' : 'f1' };
  });
  return { id: `e2e${minutesAgo}`, unit: 's-j-ch', title: '첫소리 ㅅ · ㅈ · ㅊ 구별', focus: 'ㅅ·ㅈ·ㅊ', startedAt: start, endedAt: end, trials, effort: null };
}

test('home: the today card follows the profile, with designed empty states', async ({ page }) => {
  await seed(page, 2);
  await page.goto('/');
  // the title names the step without a letter group; the letters are the big chips under it (critique 2026-12-09)
  await expect(page.locator('h1')).toHaveText('큰 모음 구별');
  await expect(page.getByText('첫 연습이에요')).toBeVisible();
  await expect(page.getByRole('list', { name: '오늘 연습할 소리 ㅏ, ㅣ, ㅜ' })).toBeVisible();
  await expect(page.getByRole('link', { name: /첫 연습 5분 시작/ })).toHaveAttribute('href', '/session/today');
  await expect(page.getByText('목표 주 3일 중')).toContainText('0일');
});

test('eyes-first learners see the visual tools first', async ({ page }) => {
  await seed(page, 0);
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText(/보이는 도구부터/);
  await expect(page.getByRole('link', { name: /듣기 연습도 5분/ })).toBeVisible();
});

test('practice needs setup first; a set-up learner goes straight in', async ({ page }) => {
  await page.goto('/session/today');
  await expect(page).toHaveURL(/\/welcome\?from=practice$/);
  await expect(page.getByText('연습은 답에 맞춰 골라요. 먼저 2분만 물어볼게요')).toBeVisible();
  await seed(page, 3);
  await page.goto('/session/today');
  await expect(page.locator('h1').first()).toHaveText(/어느 소리였어요/);
});

test('done and home read the same practice log', async ({ page }) => {
  await seed(page, 3, [session(30)]);
  await page.goto('/session/today/done');
  // one sentence for the result, the day's letters drawn big above it, the map one tap away
  await expect(page.locator('h1')).toHaveText(/^12번 중 9번 구별했어요$/);
  await expect(page.getByRole('list', { name: /^(새로 익숙해진|오늘 들은) 소리 [ㅅㅈㅊ]/ })).toBeVisible();
  await expect(page.getByText(/^첫소리 구별, /)).toBeVisible(); // an older log's dotted title is read without its letters
  await expect(page.getByText(/로 들린 적이/)).toBeVisible();
  await expect(page.getByRole('link', { name: '소리 지도에서 보기' })).toHaveAttribute('href', '/records/map');
  // effort is five bars; a hard day offers to shorten tomorrow, and home follows (critique r2 P2)
  await page.getByRole('radio', { name: '힘들었어요', exact: true }).check({ force: true });
  await expect(page.getByText(/알려 줘서 고마워요/)).toBeVisible();
  await page.getByRole('button', { name: '내일부터 5분으로 줄이기' }).click();
  await expect(page.getByRole('status')).toContainText('바꿨어요');

  await page.goto('/');
  await expect(page.getByText('오늘 한 번 더 해요', { exact: true })).toBeVisible(); // practised 30 minutes ago: the greeting says so
  // the days of this week are said once, in 이번 주 (no second pill in the header)
  await expect(page.getByText('목표 주 3일 중')).toContainText('1일');
  await expect(page.getByText(/^이번 주 \d+일$/)).toHaveCount(0);
  await expect(page.getByRole('link', { name: /오늘 연습 5분 시작/ })).toBeVisible();
  await expect(page.getByText(/섞인 복습/)).toBeVisible();
});

// the +15 dB start is a unit test (plan.test.ts); Home says it in words and keeps dB for the item screen (critique r2 P1-7)
test('band 4 practises the core in noise, described without dB on Home', async ({ page }) => {
  await seed(page, 4);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /^잡음 속 첫소리 구별$/ })).toBeVisible();
  await expect(page.getByText(/처음엔 말소리가 훨씬 크고, 맞히면 잡음을 조금씩 키워요/)).toBeVisible();
  await expect(page.locator('section[aria-labelledby="today-title"]')).not.toContainText('dB'); // the map axis may say dB; the card must not
});
