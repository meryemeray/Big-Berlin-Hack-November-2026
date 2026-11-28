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
    // `storage` persists the blur/destroy setting. The popup talks to our own content
    // script via tabs.sendMessage, which needs no permission.
    permissions: ['storage'],
    // Allows the background service worker to query the local Distil Labs SLM bridge
    // from HTTPS Instagram and LinkedIn tabs without mixed-content or CORS errors.
    // 8788 is the local speech-to-text service that turns Reel audio into text.
    host_permissions: [
      'http://127.0.0.1:8787/*',
      'http://localhost:8787/*',
      'http://127.0.0.1:8788/*',
    ],
  },
});
