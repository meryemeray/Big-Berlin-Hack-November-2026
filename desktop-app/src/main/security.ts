import { app, session } from 'electron';

/**
 * Builds the check for "is this URL our own renderer": the Vite dev server in
 * development, the bundled index.html in production.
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
    return url.protocol === 'file:' && url.pathname === file.pathname;
  };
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
