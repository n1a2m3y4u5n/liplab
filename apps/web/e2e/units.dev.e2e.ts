import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import { stubClips } from './support/tone.ts';

/**
 * The listening units L4 낱말, L5 구·문장, L7 숫자, run end to end on the Vite dev server (the only place clips exist
 * today) with every clip replaced by a generated tone. One wrong answer first, so the retry path and the retest run too.
 */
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
  });
}

const VOICES = ['f1', 'm1', 'f2', 'm2'];
const HANGUL = /^[가-힣]{1,4}$/;

/** Answer until the done screen: the first item wrong on purpose, the rest right. Returns how many answers were given. */
async function runToEnd(page: Page, answer: (wrong: boolean) => Promise<void>) {
  let n = 0;
  for (; n < 30; n++) {
    // answers open once the clip has started playing (it autoplays; a tap on 소리 듣기 if the browser held it)
    const play = page.getByRole('button', { name: /소리 듣기|다시 듣기/ });
    await expect(play).toBeEnabled({ timeout: 15_000 });
    if ((await play.textContent())?.includes('소리 듣기')) await play.click();
    await answer(n === 0);
    const feedback = page.locator('[aria-live="polite"][data-tone]');
    await expect(feedback).toBeVisible();
    await expect(feedback).toHaveAttribute('data-tone', n === 0 ? 'retry' : /correct|retry/);
    // nothing in an answered item may push the page sideways (long answers, group rows, the compare cards)
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `horizontal overflow on answer ${n + 1}`).toBeLessThanOrEqual(0);
    const done = page.getByRole('button', { name: '결과 보기' });
    if (await done.count()) {
      await done.click();
      break;
    }
    await page.getByRole('button', { name: '다음', exact: true }).click();
  }
  return n + 1;
}

async function savedSessions(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('liplab.practice.v1') ?? '{}').sessions as Array<{ unit: string; focus: string; title: string; trials: Array<Record<string, unknown>> }>);
}

function checkTrials(trials: Array<Record<string, unknown>>) {
  for (const t of trials) {
    const options = t.options as string[];
    expect(options.length).toBeGreaterThanOrEqual(2);
    expect(options.length).toBeLessThanOrEqual(4);
    for (const o of options) expect(o).toMatch(HANGUL);
    expect(options).toContain(t.answer);
    expect(options).toContain(t.picked);
    expect(t.correct).toBe(t.picked === t.answer);
    expect(VOICES).toContain(t.voice);
    expect(String(t.contrast).length).toBeLessThanOrEqual(40);
  }
}

test('L4 낱말: the unit page, a full practice with a miss and its retest, the log and the progress', async ({ page }) => {
  test.setTimeout(180_000);
  await seed(page);
  const asked = await stubClips(page);

  await page.goto('/practice');
  await expect(page.getByRole('link', { name: /낱말.*지금 연습할 수 있어요/ })).toBeVisible();

  await page.goto('/practice/listen/L4');
  await expect(page.getByRole('heading', { level: 1, name: /낱말/ })).toBeVisible();
  await expect(page.getByText('여기서 시작해요')).toBeVisible();
  await page.getByRole('link', { name: '1음절 연습 시작' }).click();
  await expect(page).toHaveURL(/\/practice\/listen\/L4\/practice\?step=w1$/);
  await expect(page.getByRole('heading', { level: 1, name: /낱말/ })).toBeVisible();
  await page.getByRole('button', { name: '시작하기' }).click();

  const answers = await runToEnd(page, async (wrong) => {
    const pick = wrong ? page.locator('button[data-state="idle"]:not([data-testanswer])').first() : page.locator('button[data-testanswer="1"]');
    await pick.click();
    if (wrong) {
      // the miss teaches: what differed, and the two words side by side
      await expect(page.getByRole('button', { name: /번갈아 듣기/ })).toBeVisible();
      await expect(page.getByText(/조금 뒤에 다른 목소리로 한 번 더 나와요/)).toBeVisible();
    }
  });
  expect(answers).toBe(13); // 12 items + the retest of the miss

  await expect(page.getByRole('heading', { level: 1, name: '연습을 마쳤어요' })).toBeVisible();
  await expect(page.getByRole('img', { name: '처음 들은 12문제 중 11개 맞혔어요' })).toBeVisible();
  await expect(page.getByText('헷갈린 것')).toBeVisible();
  await expect(page.getByText('다시 나온 문제')).toBeVisible();

  const sessions = await savedSessions(page);
  expect(sessions).toHaveLength(1);
  expect(sessions[0]!.unit).toBe('l4:w1');
  expect(sessions[0]!.title).toBe('낱말 · 1음절');
  expect(sessions[0]!.trials).toHaveLength(13);
  checkTrials(sessions[0]!.trials);
  expect(asked.length).toBeGreaterThan(0);

  // the unit page reads the log: step 1 is now being practised; the listening path is untouched
  await page.getByRole('main').getByRole('link', { name: '단원으로 돌아가기' }).click();
  await expect(page.locator('li[data-s="practising"]').getByRole('heading', { name: '1음절' })).toBeVisible();
});

test('L5 구·문장: sentences scored by keyword, the said sentence shown with its keywords', async ({ page }) => {
  test.setTimeout(180_000);
  await seed(page);
  await stubClips(page);
  await page.goto('/practice/listen/L5/practice?step=sentence');
  await page.getByRole('button', { name: '시작하기' }).click();

  const answers = await runToEnd(page, async (wrong) => {
    const pick = wrong ? page.locator('ol button[data-state="idle"]:not([data-testanswer])').first() : page.locator('button[data-testanswer="1"]');
    await pick.click();
    if (wrong) {
      await expect(page.getByText('들려준 말')).toBeVisible();
      await expect(page.getByRole('button', { name: '핵심어만 다시 듣기' })).toBeVisible();
      await expect(page.getByRole('list', { name: '핵심어' })).toBeVisible();
    }
  });
  expect(answers).toBe(11);
  await expect(page.getByRole('heading', { level: 1, name: '연습을 마쳤어요' })).toBeVisible();
  await expect(page.getByText(/핵심어 \d+개 중 \d+개를 들었어요/)).toBeVisible();

  const [s] = await savedSessions(page);
  expect(s!.unit).toBe('l5:sentence');
  checkTrials(s!.trials);
  // one trial per keyword: more trials than items when some sentences have two keywords
  expect(s!.trials.length).toBeGreaterThanOrEqual(11);
});

test('L5 질문에 답하기: questions take a reply', async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page);
  await stubClips(page);
  await page.goto('/practice/listen/L5/practice?step=question');
  await expect(page.getByText('질문을 듣고 알맞은 대답을 골라요.')).toBeVisible();
  await page.getByRole('button', { name: '시작하기' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '질문을 듣고 알맞은 대답을 골라 주세요' })).toBeVisible();
  await expect(page.locator('button[data-testanswer="1"]')).toBeEnabled({ timeout: 15_000 });
  await page.locator('button[data-testanswer="1"]').click();
  await expect(page.locator('[aria-live="polite"][data-tone="correct"]')).toContainText('알맞은 대답이에요');
});

test('L7 숫자: choose among close numbers, then type one on the keypad, scored group by group', async ({ page }) => {
  test.setTimeout(180_000);
  await seed(page);
  await stubClips(page);
  await page.goto('/practice/listen/L7/practice?step=time');
  await page.getByRole('button', { name: '시작하기' }).click();

  const answers = await runToEnd(page, async (wrong) => {
    if (!wrong) return page.locator('button[data-testanswer="1"]').click();
    // a hint before answering: replay just the number (logged as helped)
    await page.getByRole('button', { name: '숫자 부분만 다시 듣기' }).click();
    await page.locator('button[data-state="idle"]:not([data-testanswer])').first().click();
    await expect(page.getByRole('button', { name: '문장 보기' })).toBeVisible();
    await page.getByRole('button', { name: '문장 보기' }).click();
    await expect(page.getByText('들려준 말')).toBeVisible();
  });
  expect(answers).toBe(11);
  await expect(page.getByRole('heading', { level: 1, name: '연습을 마쳤어요' })).toBeVisible();
  await expect(page.getByText(/1문제는 ‘도움 받음’으로 기록했어요/)).toBeVisible();
  const [s] = await savedSessions(page);
  expect(s!.unit).toBe('l7:time');
  checkTrials(s!.trials);
  expect(s!.trials.some((t) => t.hinted === true)).toBe(true);

  // the keypad: price step, type a number, see it scored, leave (what was answered is kept)
  await page.goto('/practice/listen/L7/practice?step=price&mode=type');
  await expect(page.getByRole('radio', { name: /숫자판으로 누르기/ })).toBeChecked();
  await page.getByRole('button', { name: '시작하기' }).click();
  await expect(page.getByRole('button', { name: '1', exact: true })).toBeEnabled({ timeout: 15_000 });
  await page.getByRole('button', { name: '1', exact: true }).click();
  await page.getByRole('button', { name: '7', exact: true }).click();
  // an item can have more than one slot (세 개에 오천 원): keep pressing until every slot has a number
  const ok = page.getByRole('button', { name: '확인' });
  for (let k = 0; k < 20 && (await ok.isDisabled()); k++) await page.getByRole('button', { name: '5', exact: true }).click();
  await ok.click();
  await expect(page.locator('[aria-live="polite"][data-tone]')).toBeVisible();
  await page.getByRole('link', { name: /연습 그만하기/ }).click();
  await expect(page).toHaveURL(/\/practice\/listen\/L7$/);
  const all = await savedSessions(page);
  const typed = all.find((x) => x.focus === '가격·개수 · 입력');
  expect(typed?.trials.length).toBe(1);
  checkTrials(typed!.trials);
});
