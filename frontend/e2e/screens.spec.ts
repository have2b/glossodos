import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { onboard, signUp } from './helpers';

/**
 * Screenshots of every page at phone, tablet and desktop widths, light and dark, for a person to
 * look at (attached to the report and kept in test-results). Nothing is compared pixel by pixel:
 * the test only fails when a page does not render.
 */
const widths = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 834, height: 1112 },
  { name: 'desktop', width: 1280, height: 800 },
] as const;
const themes = ['light', 'dark'] as const;

/** Pages of a signed-in learner, with what shows once each one has its data. */
const pages = [
  { path: '/home', ready: (p: Page) => p.getByRole('heading', { name: 'Daily goal' }) },
  { path: '/lines', ready: (p: Page) => p.getByRole('heading', { level: 1 }) },
  { path: '/practice', ready: (p: Page) => p.getByRole('group', { name: /^Question 1 of/ }) },
  { path: '/review', ready: (p: Page) => p.getByRole('heading', { level: 1 }) },
  { path: '/progress', ready: (p: Page) => p.getByRole('heading', { name: 'Skills' }) },
  { path: '/profile', ready: (p: Page) => p.getByRole('switch', { name: 'Daily reminder' }) },
];

test.describe.configure({ mode: 'serial' });

test('signed-out pages', async ({ page }, info) => {
  for (const theme of themes) {
    await page.emulateMedia({ colorScheme: theme });
    for (const size of widths) {
      await page.setViewportSize(size);
      for (const path of ['/auth', '/auth/forgot']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        await shoot(page, info, `${path}-${size.name}-${theme}`);
      }
    }
  }
});

test('signed-in pages', async ({ page }, info) => {
  await signUp(page);
  for (const theme of themes) {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize(widths[2]);
    await shoot(page, info, `/welcome-desktop-${theme}`);
  }
  await onboard(page);
  await expect(page.getByRole('button', { name: 'Ride to the first station' })).toBeVisible();
  for (const theme of themes) {
    await page.emulateMedia({ colorScheme: theme });
    await shoot(page, info, `/welcome-aboard-desktop-${theme}`);
  }

  for (const theme of themes) {
    await page.emulateMedia({ colorScheme: theme });
    for (const size of widths) {
      await page.setViewportSize(size);
      for (const { path, ready } of pages) {
        // A page load is a dozen API calls; the gateway allows a signed-in user bursts of 120,
        // then 4 a second. Wait for the bucket to refill rather than shooting an error state.
        await expect(async () => {
          await page.goto(path);
          await expect(ready(page).first()).toBeVisible({ timeout: 5000 });
        }).toPass({ intervals: [5000, 10_000] });
        await shoot(page, info, `${path}-${size.name}-${theme}`);
        await page.waitForTimeout(1500);
      }
    }
  }
});

/**
 * Other languages, when their dev servers run (`ng serve --configuration=vi --port 3001`):
 * SCREEN_LOCALES="vi=http://localhost:3001,de=http://localhost:3002". Long German and
 * Vietnamese strings are what overflow, so phone and desktop in light are enough. Cookies ignore
 * the port, so the account signed up on BASE_URL is signed in there too.
 */
const locales = (process.env['SCREEN_LOCALES'] ?? '')
  .split(',')
  .filter(Boolean)
  .map((pair) => pair.split('=') as [string, string]);

test('other languages', async ({ page }, info) => {
  test.skip(locales.length === 0, 'SCREEN_LOCALES is not set');
  await signUp(page);
  await onboard(page);
  await page.getByRole('button', { name: 'Ride to the first station' }).click();
  await expect(page).toHaveURL(/\/practice/);

  for (const [locale, origin] of locales) {
    for (const size of [widths[0], widths[2]]) {
      await page.setViewportSize(size);
      for (const { path } of pages) {
        await expect(async () => {
          await page.goto(origin + path);
          await expect(page.locator('main h1')).toBeAttached({ timeout: 5000 });
          await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 5000 });
          await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 1000 });
        }).toPass({ intervals: [5000, 10_000] });
        await shoot(page, info, `${path}-${locale}-${size.name}`);
        await page.waitForTimeout(1500);
      }
    }
  }
});

async function shoot(page: Page, info: TestInfo, name: string) {
  // Let entrances and charts settle; reduced motion is not forced, so the real look is kept.
  await page.waitForTimeout(400);
  const file = info.outputPath(`${name.slice(1).replaceAll('/', '-')}.png`);
  // Only <main> scrolls in the shell, so a full-page shot would stop at the viewport: let the
  // page grow to its content for the shot.
  const unfold = await page.addStyleTag({
    content:
      'html, body, app-root, app-shell, app-shell > div { height: auto !important; }' +
      ' main { overflow: visible !important; }',
  });
  await page.screenshot({ path: file, fullPage: true });
  await unfold.evaluate((style) => style.remove());
  await info.attach(name, { path: file, contentType: 'image/png' });
}
