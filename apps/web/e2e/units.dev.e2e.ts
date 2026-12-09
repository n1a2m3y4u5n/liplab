import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';
import { stubClips } from './support/tone.ts';

/**
 * The listening units L0–L1 and L4–L7 run end to end on the Vite dev server (the only place clips exist today) with
 * every clip replaced by a generated tone (L0 and Ling-6 make their own sounds; L6 changes the L5 clips on the device). One wrong answer first, so the retry path and the retest run too.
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
    const play = page.getByRole('button', { name: /^(소리 듣기|다시 듣기)$/ });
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

function checkTrials(trials: Array<Record<string, unknown>>, voices = VOICES) {
  for (const t of trials) {
    const options = t.options as string[];
    expect(options.length).toBeGreaterThanOrEqual(2);
    expect(options.length).toBeLessThanOrEqual(4);
    for (const o of options) expect(o).toMatch(HANGUL);
    expect(options).toContain(t.answer);
    expect(options).toContain(t.picked);
    expect(t.correct).toBe(t.picked === t.answer);
    expect(voices).toContain(t.voice);
    expect(String(t.contrast).length).toBeLessThanOrEqual(40);
  }
}

test('L4 낱말: the unit page, a full practice with a miss and its retest, the log and the progress', async ({ page }) => {
  test.setTimeout(180_000);
  await seed(page);
  const asked = await stubClips(page);

  // 결정 0018: 예전 '듣기 단원' 목록 대신 학습 탭 듣기의 4단계 '낱말과 숫자'(지금 단계가 아니라 눌러서 펼친다). 녹음이 있으면 링크로 열린다
  await page.goto('/practice?track=listen');
  const words = page.getByRole('button', { name: /^4단계 낱말과 숫자/ });
  await words.click();
  await expect(words).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('link', { name: /^낱말.*연습 \d+가지$/ })).toHaveAttribute('href', '/practice/listen/L4');

  await page.goto('/practice/listen/L4');
  await expect(page.getByRole('heading', { level: 1, name: /낱말/ })).toBeVisible();
  await expect(page.getByText('여기서 시작해요')).toBeVisible();
  await page.getByRole('link', { name: '1음절 연습 시작' }).click();
  await expect(page).toHaveURL(/\/practice\/listen\/L4\/practice\?step=w1$/);
  // no intro: the first item is there at once, the step named in the header's settings
  await expect(page.getByRole('heading', { level: 1, name: '들린 낱말을 골라 주세요' })).toBeVisible();
  await expect(page.getByRole('button', { name: '시작하기' })).toHaveCount(0);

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
  expect(sessions[0]!.title).toBe('낱말, 1음절');
  expect(sessions[0]!.trials).toHaveLength(13);
  checkTrials(sessions[0]!.trials);
  expect(asked.length).toBeGreaterThan(0);

  // the unit page reads the log: step 1 is now being practised; the listening path is untouched
  await page.getByRole('main').getByRole('link', { name: '수업으로 돌아가기' }).click();
  await expect(page.locator('li[data-s="practising"]').getByRole('heading', { name: '1음절' })).toBeVisible();
});

test('L5 구·문장: sentences scored by keyword, the said sentence shown with its keywords', async ({ page }) => {
  test.setTimeout(180_000);
  await seed(page);
  await stubClips(page);
  await page.goto('/practice/listen/L5/practice?step=sentence');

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
  await expect(page.getByText(/처음 들은 \d+문제 중 \d+개를 맞혔어요/)).toBeVisible();

  const [s] = await savedSessions(page);
  // the learner model picks the sentences: the keyword tally shows only when a picked sentence had 2+ keywords
  if (s!.trials.length > answers) await expect(page.getByText(/핵심어 \d+개 중 \d+개를 들었어요/)).toBeVisible();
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
  // what the step asks is in the settings sheet (the practice itself starts at once)
  await page.getByRole('button', { name: '연습 설정' }).click();
  await expect(page.getByRole('dialog', { name: '연습 설정' }).getByText('질문을 듣고 알맞은 대답을 골라요.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '연습 설정' })).toHaveCount(0);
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
  await expect(page.getByText('숫자판으로 답해요')).toBeVisible();
  await page.getByRole('button', { name: '연습 설정' }).click();
  await expect(page.getByRole('dialog', { name: '연습 설정' }).getByRole('radio', { name: /숫자판으로 누르기/ })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '연습 설정' })).toHaveCount(0);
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

// ---- L0 생활 소리, L1 말소리의 모양, L6 실생활 ----------------------------------------------------------------------------

const wrongPick = (page: Page) => page.locator('button[data-state="idle"]:not([data-testanswer])').first();
const rightPick = (page: Page) => page.locator('button[data-testanswer="1"]');

test('L0 생활 소리: 있음·없음 end to end, made on the device, the shape hidden until answered', async ({ page }) => {
  test.setTimeout(180_000);
  await seed(page);
  const asked = await stubClips(page);
  await page.goto('/practice/listen/L0');
  await expect(page.getByText('여기서 시작해요')).toBeVisible();
  await page.getByRole('link', { name: '있음·없음 연습 시작' }).click();
  await expect(page.getByText('기계로 만든 소리', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: '소리 모양은 답한 뒤에 보여 줘요' })).toBeVisible();

  const answers = await runToEnd(page, async (wrong) => {
    await (wrong ? wrongPick(page) : rightPick(page)).click();
    if (wrong) {
      await expect(page.locator('[aria-live="polite"][data-tone="retry"]')).toContainText(/소리가 (있었어요|없었어요)/);
      await expect(page.getByText(/조금 뒤에 한 번 더 나와요/)).toBeVisible();
    }
  });
  expect(answers).toBe(11);
  await expect(page.getByRole('heading', { level: 1, name: '연습을 마쳤어요' })).toBeVisible();
  await expect(page.getByText('헷갈린 것')).toBeVisible();
  const [s] = await savedSessions(page);
  expect(s!.unit).toBe('l0:detect');
  checkTrials(s!.trials, ['synth']); // made on the device: no talker
  expect(s!.trials).toHaveLength(11);
  expect(asked).toEqual([]); // nothing fetched: every sound was made on the device

  // 무슨 소리: a miss puts the two sounds side by side
  await page.goto('/practice/listen/L0/practice?step=identify');
  await expect(rightPick(page)).toBeEnabled({ timeout: 15_000 });
  await wrongPick(page).click();
  await expect(page.getByText('들려준 소리')).toBeVisible();
  await expect(page.getByText('고른 소리')).toBeVisible();
  await page.getByRole('button', { name: '번갈아 듣기' }).click();
  await page.getByRole('link', { name: /연습 그만하기/ }).click();
  await expect(page).toHaveURL(/\/practice\/listen\/L0$/);
});

test('L1 말소리의 모양: 음절 수 end to end, then 높낮이 and Ling-6 feedback', async ({ page }) => {
  test.setTimeout(180_000);
  await seed(page);
  await stubClips(page);
  await page.goto('/practice/listen/L1/practice?step=syllables');
  await expect(page.getByRole('heading', { level: 1, name: '몇 음절이었나요?' })).toBeVisible();
  const answers = await runToEnd(page, async (wrong) => {
    await (wrong ? wrongPick(page) : rightPick(page)).click();
    if (wrong) {
      await expect(page.getByRole('list', { name: '음절' })).toBeVisible();
      await expect(page.getByText(/조금 뒤에 다른 목소리로 한 번 더 나와요/)).toBeVisible();
    }
  });
  expect(answers).toBe(11);
  const [s] = await savedSessions(page);
  expect(s!.unit).toBe('l1:syllables');
  checkTrials(s!.trials);

  // 높낮이: the same words as a question and as an answer, both pitch lines, heard in turn
  await page.goto('/practice/listen/L1/practice?step=pitch');
  await expect(rightPick(page)).toBeEnabled({ timeout: 15_000 });
  await wrongPick(page).click();
  await expect(page.getByText(/같은 말, (질문|대답)/)).toBeVisible();
  await expect(page.getByRole('img', { name: /의 높낮이: 끝이/ })).toHaveCount(2);
  await expect(page.getByRole('button', { name: '번갈아 듣기' })).toBeEnabled({ timeout: 15_000 });
  await page.getByRole('link', { name: /연습 그만하기/ }).click();

  // Ling-6: where the sound sits from low to high
  await page.goto('/practice/listen/L1/practice?step=ling');
  await expect(rightPick(page)).toBeEnabled({ timeout: 15_000 });
  await rightPick(page).click();
  await expect(page.locator('[aria-live="polite"][data-tone="correct"]')).toBeVisible();
  const all = await savedSessions(page);
  expect(all.map((x) => x.unit)).toEqual(expect.arrayContaining(['l1:syllables', 'l1:pitch']));
});

test('L6 실생활: 소음 end to end with the level moving, then 전화 and 안내 방송', async ({ page }) => {
  test.setTimeout(240_000);
  await seed(page);
  await stubClips(page);
  await page.goto('/practice/listen/L6');
  await expect(page.getByText('여기서 시작해요')).toBeVisible();
  await page.getByRole('link', { name: '소음 연습 시작' }).click();
  // where the noise starts is said in the settings sheet; the practice is already running
  await page.getByRole('button', { name: '연습 설정' }).click();
  await expect(page.getByRole('dialog', { name: '연습 설정' }).getByText(/말소리가 소음보다 10 dB 큰 데서 시작해요/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '연습 설정' })).toHaveCount(0);
  await expect(page.getByText(/기계 생성 음성, .+, 소음 \+10 dB/)).toBeVisible({ timeout: 15_000 });

  const answers = await runToEnd(page, async (wrong) => {
    await (wrong ? page.locator('ol button[data-state="idle"]:not([data-testanswer])').first() : rightPick(page)).click();
    if (wrong) {
      await expect(page.getByText(/떠드는 소리 속에서 들었어요/)).toBeVisible();
      await expect(page.getByRole('button', { name: '소음 없이 듣기' })).toBeVisible();
    }
  });
  expect(answers).toBe(11);
  await expect(page.getByRole('heading', { level: 1, name: '연습을 마쳤어요' })).toBeVisible();
  await expect(page.getByText('무엇이 어렵게 했나요')).toBeVisible();
  await expect(page.getByRole('img', { name: /^말소리와 소음의 차이 변화/ })).toBeVisible();
  const [s] = await savedSessions(page);
  expect(s!.unit).toBe('l6:noise');
  checkTrials(s!.trials);
  const levels = s!.trials.map((t) => t.snr as number);
  expect(levels.every((x) => typeof x === 'number' && x >= 0 && x <= 15)).toBe(true);
  expect(levels[0]).toBe(10);
  expect(Math.min(...levels)).toBeLessThan(10); // right answers in a row made it harder

  for (const [step, tag, clean] of [['phone', '전화 음질', '전화 없이 듣기'], ['pa', '안내 방송', '울림 없이 듣기']] as const) {
    await page.goto(`/practice/listen/L6/practice?step=${step}`);
    await expect(page.getByText(new RegExp(`기계 생성 음성, .+, ${tag}`))).toBeVisible({ timeout: 15_000 });
    await expect(rightPick(page)).toBeEnabled({ timeout: 15_000 });
    await page.locator('ol button[data-state="idle"]:not([data-testanswer])').first().click();
    await expect(page.getByRole('button', { name: clean })).toBeVisible();
    await page.getByRole('link', { name: /연습 그만하기/ }).click();
  }
});
