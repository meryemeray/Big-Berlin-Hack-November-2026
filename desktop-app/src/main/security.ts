import { app, session } from 'electron';

/**
 * Electron renderer containment: builds the check for "is this URL our own renderer"
 * (Vite dev server in development, bundled index.html in production).
 * Checking both protocol AND hostname on `file:` prevents UNC/remote-host path spoofing.
 */
export function createAppUrlCheck(devServerUrl: string | undefined, rendererFileUrl: string) {
  const dev = devServerUrl ? new URL(devServerUrl) : null;
  const file = new URL(rendererFileUrl);
  return (raw: string): boolean => {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return false;
    }
    if (dev) return url.origin === dev.origin;
    return (
      url.protocol === 'file:' && url.hostname === file.hostname && url.pathname === file.pathname
    );
  };
}

/**
 * Enforces a strict Content-Security-Policy via HTTP response headers in addition to the
 * build-time meta tag so `frame-ancestors 'none'` and navigation isolation are enforced by Chromium.
 */
export function enforceCspHeaders(devServerUrl: string | undefined): void {
  const styleSrc = devServerUrl ? "'self' 'unsafe-inline'" : "'self'";
  const connectSrc = devServerUrl ? "'self'" : "'none'";
  const csp = [
    "default-src 'none'",
    "script-src 'self'",
    `style-src ${styleSrc}`,
    "img-src 'self'",
    `connect-src ${connectSrc}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });
}

/** No new windows, no navigation away from the app, no <webview>. */
export function lockDownWebContents(isAppUrl: (url: string) => boolean): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const blockForeign = (event: Electron.Event, url: string) => {
      if (!isAppUrl(url)) event.preventDefault();
    };
    contents.on('will-navigate', blockForeign);
    contents.on('will-redirect', blockForeign);
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });
}

/** The app needs no camera, notifications, clipboard reads or any other permission. */
export function denyAllPermissions(): void {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.setDevicePermissionHandler(() => false);
}
