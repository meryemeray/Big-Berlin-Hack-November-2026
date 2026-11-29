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
    name: 'Sift',
    description: 'On-device content filter for Instagram and LinkedIn feeds.',
    action: {
      default_title: 'Sift',
    },
    // `storage` persists the blur/destroy setting. The popup talks to our own content
    // script via tabs.sendMessage, which needs no permission.
    permissions: ['storage'],
    // Least-privilege host_permissions: loopback IP literals only so the background SW can reach
    // the private local SLM bridge (8787) and optional local STT service (8788) with zero cloud egress.
    host_permissions: ['http://127.0.0.1:8787/*', 'http://127.0.0.1:8788/*'],
  },
});
