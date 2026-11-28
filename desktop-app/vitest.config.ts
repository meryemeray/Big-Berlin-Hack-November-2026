import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Playwright owns e2e/; Vitest only runs unit tests next to the source.
    include: ['src/**/*.test.ts'],
  },
});
