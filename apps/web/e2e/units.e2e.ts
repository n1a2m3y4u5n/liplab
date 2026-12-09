import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';

/**
 * The production build has no clips. L4 낱말, L5 구·문장, L6 실생활, L7 숫자 wait for recordings: every place that leads
 * to them must say so plainly and never offer a start button that leads nowhere. L0 생활 소리 is made on the device, so it
 * is open; L1 말소리의 모양 opens its Ling-6 step (made on the device) and says the other three wait for recordings.
 */
const WAITING: [id: string, title: RegExp][] = [['L4', /낱말/], ['L5', /구와 문장/], ['L6', /실생활/], ['L7', /숫자/]];

async function noOverflow(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, 'horizontal overflow px').toBeLessThanOrEqual(0);
}

/** Play the item (it autoplays when the browser lets it), pick the first option, and see the feedback frame. */
async function answerOne(page: Page) {
  const play = page.getByRole('button', { name: /^(소리 듣기|다시 듣기)$/ });
  await expect(play).toBeEnabled({ timeout: 15_000 });
  if ((await play.textContent())?.includes('소리 듣기')) await play.click();
  await page.locator('button[data-state="idle"]').first().click();
  await expect(page.locator('[aria-live="polite"][data-tone]')).toBeVisible();
}

/** 학습 탭 듣기의 한 단계를 펼치고(이미 펼쳐져 있으면 그대로) 그 단계의 수업 목록을 돌려준다 */
async function openLevel(page: Page, head: RegExp) {
  const button = page.getByRole('region', { name: '단계', exact: true }).getByRole('button', { name: head });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  return { button, items: page.locator(`#${await button.getAttribute('aria-controls')}`) };
}

// 결정 0018: 예전 '듣기 단원' 목록은 학습 탭 듣기의 단계 목록이 되었다. 녹음을 기다리는 단원은 링크 없이 '곧 열려요'
test('the roadmap: 생활 소리 open, 말소리의 모양 partly open, the four recorded units waiting', async ({ page }) => {
  await page.goto('/practice?track=listen');
  for (const [level, names] of [[/^4단계 낱말과 숫자/, ['낱말', '숫자 듣기']], [/^5단계 문장/, ['구와 문장']], [/^6단계 실생활/, ['실생활']]] as const) {
    const { button, items } = await openLevel(page, level);
    await expect(button).toContainText('곧 열려요');
    for (const name of names) {
      const row = items.getByRole('listitem').filter({ hasText: new RegExp(`^${name}`) });
      await expect(row).toBeVisible();
      await expect(row).toContainText('곧 열려요');
      await expect(row.getByRole('link')).toHaveCount(0); // never a start that leads nowhere
    }
  }
  const { items } = await openLevel(page, /^1단계 소리 알아차리기/);
  await expect(items.getByRole('link', { name: /^생활 소리.*연습 \d+가지$/ })).toHaveAttribute('href', '/practice/listen/L0');
  // 목록 줄은 이제 '1/4단계 열림'을 말하지 않는다: 일부만 열린 것은 단원 화면이 말한다(아래 L1 시험)
  await expect(items.getByRole('link', { name: /^말소리의 모양 / })).toHaveAttribute('href', '/practice/listen/L1');
});

// 결정 0018: 예전 듣기 방의 '듣기 길 N/7단계'와 /practice#listen-path는 없어졌다. 사다리 단계는 학습 탭 듣기의 단계 안에 있고 직접 고른다
test('the listening steps sit in the 학습 tab: the current step open, the others one 44px tap away, each picked directly', async ({ page }) => {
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
  });
  await page.goto('/practice');
  await expect(page.getByRole('tab', { name: /^듣기/ })).toHaveAttribute('aria-selected', 'true'); // the recommended kind by default
  const path = page.getByRole('region', { name: '단계', exact: true });
  // only the current step starts open, marked 추천; today's practice is its 추천 row
  await expect(path.locator('button[aria-expanded="true"]')).toHaveCount(1);
  const current = path.getByRole('button', { name: /^2단계 모음/ });
  await expect(current).toHaveAttribute('aria-expanded', 'true');
  await expect(current).toContainText('추천');
  await expect(path.getByRole('link', { name: /^큰 모음 구별 .*추천$/ })).toHaveAttribute('href', '/session/today');
  // another step: a 44px target, not a 22px text link
  const consonants = path.getByRole('button', { name: /^3단계 자음/ });
  await expect(consonants).toHaveAttribute('aria-expanded', 'false');
  expect((await consonants.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await consonants.click();
  await expect(consonants).toHaveAttribute('aria-expanded', 'true');
  // a ladder step is picked directly (/session/today?step=<id>) and the practice starts there
  const aspirated = path.getByRole('link', { name: /^거센소리 구별 / });
  await expect(aspirated).toHaveAttribute('href', '/session/today?step=aspirated');
  await aspirated.click();
  await expect(page).toHaveURL(/\/session\/today\?step=aspirated$/);
  await expect(page.locator('h1').first()).toHaveText(/어느 소리였어요/);
});

for (const [id, title] of WAITING) {
  test(`${id}: the unit page and the practice screen say it opens with recordings`, async ({ page }) => {
    await page.goto(`/practice/listen/${id}`);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: '녹음이 준비되면 열려요' })).toBeVisible();
    await expect(page.getByRole('link', { name: /연습 시작/ })).toHaveCount(0);
    await expect(page.getByText('녹음 대기').first()).toBeVisible();
    await noOverflow(page);

    // a direct link to the practice screen: the same honest state, nothing to start and no settings to open
    await page.goto(`/practice/listen/${id}/practice`);
    await expect(page.getByText('녹음이 준비되면 열려요.')).toBeVisible();
    await expect(page.getByRole('button', { name: '시작하기' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '연습 설정' })).toHaveCount(0);
    await page.getByRole('link', { name: '단원으로 돌아가기' }).last().click();
    await expect(page).toHaveURL(new RegExp(`/practice/listen/${id}$`));
  });
}

test('L0 생활 소리 runs in the release build: made on the device, labelled as made, never a hearing test', async ({ page }) => {
  await page.goto('/practice/listen/L0');
  await expect(page.getByRole('heading', { level: 1, name: /생활 소리/ })).toBeVisible();
  await expect(page.getByText(/기계로 만든 소리예요.*청력검사가 아니에요/)).toBeVisible();
  await expect(page.getByText('녹음 대기')).toHaveCount(0);
  await noOverflow(page);
  await page.getByRole('link', { name: '있음·없음 연습 시작' }).click();
  // the practice starts at once with the defaults (no intro, no 시작하기)
  await expect(page.getByRole('heading', { level: 1, name: '소리가 있었나요?' })).toBeVisible();
  await expect(page.getByRole('button', { name: '시작하기' })).toHaveCount(0);
  await expect(page.getByText('기계로 만든 소리', { exact: true })).toBeVisible();
  // a made sound has no speed: slowing it only lowers its pitch (not on the pad, not in the settings)
  await expect(page.getByRole('radiogroup', { name: '빠르기' })).toHaveCount(0);
  // the settings sheet says where the sounds come from, how the practice runs; closes back to the gear
  await page.getByRole('button', { name: '연습 설정' }).click();
  const sheet = page.getByRole('dialog', { name: '연습 설정' });
  await expect(sheet.getByText('소리는 모두 기계로 만든 소리예요.', { exact: false })).toBeVisible();
  await expect(sheet.getByRole('radiogroup', { name: '빠르기' })).toHaveCount(0);
  await sheet.getByRole('button', { name: '설정 닫기' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: '연습 설정' })).toBeFocused();
  await answerOne(page);
  await noOverflow(page);
});

test('L1 말소리의 모양: Ling-6 opens in the release build, the recorded steps wait', async ({ page }) => {
  await page.goto('/practice/listen/L1');
  await expect(page.getByRole('heading', { level: 1, name: /말소리의 모양/ })).toBeVisible();
  await expect(page.getByText('녹음 대기').first()).toBeVisible();
  await expect(page.getByRole('link', { name: '여섯 소리 연습 시작' })).toBeVisible();
  await noOverflow(page);

  // a step still waiting for recordings: the honest state and the way to an open step, nothing to start here
  await page.goto('/practice/listen/L1/practice?step=syllables');
  await expect(page.getByText('이 단계는 녹음이 준비되면 열려요.')).toBeVisible();
  await expect(page.getByRole('button', { name: '시작하기' })).toHaveCount(0);
  await page.getByRole('link', { name: '여섯 소리 연습 시작' }).click();
  await expect(page).toHaveURL(/\/practice\/listen\/L1\/practice\?step=ling$/);
  await expect(page.getByRole('heading', { level: 1, name: '어떤 소리였나요?' })).toBeVisible();
  await expect(page.getByRole('button', { name: /없었어요/ })).toBeVisible();
  await answerOne(page);
});

test('the units without a screen of their own keep their contrast page', async ({ page }) => {
  await page.goto('/practice/listen/L2');
  await expect(page.locator('h1').first()).toHaveText(/모음/);
});
