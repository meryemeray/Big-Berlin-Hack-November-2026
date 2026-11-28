import { defineConfig } from '@playwright/test';

// E2E tests load the built extension (dist/chrome-mv3) into Playwright's Chromium.
// Run via `npm run test:e2e`, which builds first.
export default defineConfig({
  testDir: './e2e',
  testIgnore: 'live/**', // real-site checks: npm run test:live
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    trace: 'retain-on-failure',
  },
});
