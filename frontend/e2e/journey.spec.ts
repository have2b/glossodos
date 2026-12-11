import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, fakeSpeechRecognition, onboard, signUp } from './helpers';

/**
 * A new learner's first day, through the real app and services: sign up, onboarding, a lesson
 * (with a speaking drill), review, progress, a reminder setting, and deleting the account.
 */
test('a new learner rides from sign-up to a first lesson, and leaves without a trace', async ({
  page,
}) => {
  await fakeSpeechRecognition(page);
  const email = await signUp(page);

  await test.step('onboarding', async () => {
    await onboard(page);
    await page.getByRole('button', { name: 'Ride to the first station' }).click();
    await expect(page).toHaveURL(/\/practice/);
  });

  await test.step('the first lesson', async () => {
    await takeLesson(page);
    await expect(page.getByText('Station reached')).toBeVisible();
    // The shell catches up with progress (which counts the lesson from its event) by itself.
    await expect(page.getByText('1-day streak').first()).toBeVisible();
  });

  await test.step('review the new words', async () => {
    await page.goto('/review');
    // practice.lesson-completed reaches review on its own time.
    await expect(async () => {
      await page.reload();
      await expect(page.getByRole('button', { name: /Turn the card over/ })).toBeVisible({
        timeout: 2000,
      });
    }).toPass({ timeout: 30_000 });
    const deck = page.getByRole('region', { name: 'Deck' });
    await expect(deck).toContainText('1 / ');
    await page.getByRole('button', { name: /Turn the card over/ }).click();
    await page.getByRole('button', { name: /^Good/ }).click();
    await expect(deck).toContainText('2 / ');
  });

  await test.step('progress counts the lesson', async () => {
    await page.goto('/progress');
    await expect(
      page.getByRole('paragraph').filter({ hasText: /^\s*[1-9]\d*\s*XP/ }),
    ).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Speaking' })).toBeVisible();
    await page.goto('/home');
    await expect(page.getByRole('heading', { name: 'Daily goal' })).toBeVisible();
    await expect(page.getByText(/XP to go today|Goal reached/)).toBeVisible();
  });

  await test.step('a daily reminder is scheduled', async () => {
    await page.goto('/profile');
    const reminder = page.getByRole('switch', { name: 'Daily reminder' });
    await reminder.click();
    await expect(reminder).toBeChecked();
    await expect(page.getByRole('textbox', { name: 'Reminder time' })).toBeEnabled();
    // Notifications schedules it a few seconds later; the profile shows it on the next load.
    await expect(async () => {
      await page.reload();
      await expect(page.getByText(/^Next email:/)).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 45_000 });
    await expect(page.getByRole('switch', { name: 'Daily reminder' })).toBeChecked();
  });

  await test.step('deleting the account signs out for good', async () => {
    await page.getByRole('button', { name: 'Delete account…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
    await dialog.getByRole('textbox').fill('delete');
    await dialog.getByRole('button', { name: 'Delete account' }).click();
    await expect(page).toHaveURL(/\/auth/);

    await page.getByRole('textbox', { name: 'Email' }).fill(email);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/auth/);
  });
});

/** Answers every question: the first option, the word bank in order, or the sentence said aloud. */
async function takeLesson(page: Page): Promise<void> {
  const first = page.getByRole('group', { name: /^Question 1 of \d+$/ });
  await expect(first).toBeVisible();
  const total = Number((await first.getAttribute('aria-label'))!.split(' ').pop());

  for (let n = 1; n <= total; n++) {
    await expect(page.getByRole('group', { name: `Question ${n} of ${total}` })).toBeVisible();
    const mic = page.getByRole('button', { name: 'Start speaking' });
    const bank = page.getByRole('group', { name: 'Words' }).getByRole('button');
    const choice = page.locator('app-choice-options button');
    await expect(mic.or(bank.first()).or(choice.first())).toBeVisible();

    const speaking = await mic.isVisible();
    if (speaking) {
      await mic.click();
      await expect(page.getByText('You said')).toBeVisible();
    } else if (await bank.first().isVisible()) {
      // A placed word keeps its slot in the bank, invisible: click the first visible one each
      // time, once the last one has reached the answer line.
      const visible = bank.filter({ visible: true });
      const line = page.getByRole('group', { name: 'Your answer' }).getByRole('button');
      const words = await visible.count();
      for (let placed = 1; placed <= words; placed++) {
        await visible.first().click();
        await expect(line).toHaveCount(placed);
      }
    } else {
      await choice.first().click();
    }

    await page.getByRole('button', { name: 'Check' }).click();
    // The server grades what the recognizer heard: the sentence itself passes.
    if (speaking) {
      await expect(page.locator('app-feedback-banner')).toContainText(/Richtig!|Correct!/);
    }
    await page.getByRole('button', { name: /^(Continue|See results|Finish)/ }).click();
  }
}
