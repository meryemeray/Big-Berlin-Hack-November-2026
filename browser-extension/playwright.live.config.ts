import { defineConfig } from '@playwright/test';

// Checks against the real Instagram / LinkedIn feeds. Run via `npm run test:live`.
// See e2e/live/live.spec.ts for how logins work.
export default defineConfig({
  testDir: './e2e/live',
  outputDir: './test-results/live',
  workers: 1, // one persistent profile can only be opened once at a time
  retries: 0,
  reporter: 'list',
});
