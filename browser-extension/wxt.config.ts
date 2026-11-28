import { defineConfig } from 'wxt';

// https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  // Visible folder (not the default `.output`) so it's easy to pick in "Load unpacked".
  outDir: 'dist',
  vite: () => ({
    // Only scan our sources for deps; otherwise Vite also picks up built HTML in dist/.
    optimizeDeps: { entries: ['src/**/*.html'] },
  }),
  manifest: {
    name: 'NutriGuard',
    description: 'On-device content guard for Instagram and LinkedIn feeds.',
    // Only `storage`, for the blur/destroy setting. The popup talks to our own content
    // script via tabs.sendMessage, which needs no permission.
    permissions: ['storage'],
  },
});
