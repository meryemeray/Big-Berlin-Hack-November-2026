import { defineContentScript } from 'wxt/utils/define-content-script';
import '../adapters/instagram-preload/network-tap';

/**
 * Runs in the page's MAIN world at document_start to read Instagram's inline JSON
 * blocks and /graphql/query feed responses before posts appear in the DOM.
 */
export default defineContentScript({
  matches: ['*://*.instagram.com/*'],
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    // Side-effect import installs the read-only preload tap once per window.
  },
});
