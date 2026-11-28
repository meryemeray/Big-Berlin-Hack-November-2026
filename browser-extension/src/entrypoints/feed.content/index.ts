import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { resolveAdapter } from '../../adapters';
import { isBlockMode } from '../../core/block-mode';
import { bridgeClassifier } from '../../core/classifier';
import { isGuardRequest } from '../../core/messages';
import { FeedGuard } from '../../guard/feed-guard';
import { blockModeSetting, readBlockMode } from '../../settings';
import './style.css';

export default defineContentScript({
  matches: ['*://*.instagram.com/*', '*://*.linkedin.com/*'],
  runAt: 'document_idle',

  async main(ctx) {
    const adapter = resolveAdapter(location.hostname);
    if (!adapter) return;

    // Read the mode before the first scan so destroy mode never flashes a blocked post.
    const initialMode = await readBlockMode().catch(() => 'blur' as const);
    const guard = new FeedGuard(adapter, bridgeClassifier, initialMode);
    guard.start(ctx);

    // Switching modes in the popup applies to open tabs immediately.
    try {
      const unwatch = blockModeSetting.watch((mode) => {
        if (isBlockMode(mode)) guard.setMode(mode);
      });
      ctx.onInvalidated(unwatch);
    } catch {
      // Storage unavailable; continue guarding with default mode.
    }

    const onMessage = (
      message: unknown,
      _sender: unknown,
      sendResponse: (response: unknown) => void,
    ): boolean => {
      if (!isGuardRequest(message)) return false;
      sendResponse(guard.status());
      return false;
    };
    browser.runtime.onMessage.addListener(onMessage);
    ctx.onInvalidated(() => browser.runtime.onMessage.removeListener(onMessage));
  },
});
