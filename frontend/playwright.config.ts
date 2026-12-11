import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests against a running app: `mise run dev` locally (the default URL), or whatever
 * BASE_URL points at. `journey` walks a new learner through the app; `screens` saves screenshots of
 * every page at three widths in both themes, as artifacts to look at (not compared pixel by pixel).
 */
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  // One account per test, and the backend is shared: run one at a time.
  workers: 1,
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env['BASE_URL'] ?? 'http://localhost:3000',
    locale: 'en-US',
    timezoneId: 'Europe/Berlin',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
  },
  projects: [
    { name: 'journey', testMatch: /journey\.spec\.ts/ },
    { name: 'screens', testMatch: /screens\.spec\.ts/ },
  ],
});
