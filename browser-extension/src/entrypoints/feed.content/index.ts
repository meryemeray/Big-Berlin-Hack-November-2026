import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { resolveAdapter } from '../../adapters';
import { bridgeClassifier } from '../../core/classifier';
import { isGuardRequest } from '../../core/messages';
import { FeedGuard } from '../../guard/feed-guard';
import './style.css';

export default defineContentScript({
  matches: ['*://*.instagram.com/*', '*://*.linkedin.com/*'],
  runAt: 'document_idle',

  main(ctx) {
    const adapter = resolveAdapter(location.hostname);
    if (!adapter) return;

    const guard = new FeedGuard(adapter, bridgeClassifier);
    guard.start(ctx);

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
