import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
  plugins: [WxtVitest()],
  test: {
    // Playwright owns e2e/; Vitest only runs unit tests next to the source.
    include: ['src/**/*.test.ts'],
  },
});
