import { expect, type Page } from '@playwright/test';

/** A fresh address per run, so tests never meet an earlier account. */
export function newEmail(): string {
  return `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

export const PASSWORD = 'Correct-Horse-42';

/** Creates an account on the auth page; the app then opens onboarding (`/welcome`). */
export async function signUp(page: Page, name = 'Linh'): Promise<string> {
  const email = newEmail();
  await page.goto('/auth');
  // A click before hydration does nothing: repeat it until the tab is selected.
  const tab = page.getByRole('tab', { name: 'Create account' });
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 1000 });
  }).toPass();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill(PASSWORD);
  await page.getByRole('textbox', { name: 'Confirm password' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/welcome/);
  return email;
}

/**
 * Stands in for the browser's speech recognizer (headless Chromium has none that works): it
 * "hears" the sentence the speaking drill shows, so the server's grading can be checked.
 */
export async function fakeSpeechRecognition(page: Page): Promise<void> {
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = '';
      interimResults = false;
      maxAlternatives = 1;
      continuous = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        const sentence = document.querySelector('h2 [lang]')?.textContent?.trim() ?? '';
        setTimeout(() => {
          const result = Object.assign([{ transcript: sentence }], { isFinal: true });
          this.onresult?.({ resultIndex: 0, results: [result] });
          this.onend?.();
        }, 300);
      }
      stop() {}
      abort() {}
    }
    // Chromium has the unprefixed one too (with no microphone here): replace both.
    const w = window as unknown as Record<string, unknown>;
    w['SpeechRecognition'] = FakeRecognition;
    w['webkitSpeechRecognition'] = FakeRecognition;
  });
}

/** Onboarding with the defaults a test needs: German A1, the serious goal, no placement test. */
export async function onboard(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: /^Deutsch A1/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: /^Serious/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('list', { name: 'Step 4 of 4' })).toBeVisible();
  await page.getByRole('button', { name: /^From the first station/ }).click();
  await page.getByRole('button', { name: 'All aboard' }).click();
}
