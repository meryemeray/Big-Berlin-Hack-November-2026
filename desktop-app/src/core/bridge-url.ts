/**
 * Loopback-only bridge boundary: plain HTTP is allowed ONLY for local loopback addresses
 * (127.0.0.1, localhost, [::1]) so social feed posts, captions, and sensitive personal
 * filter diets never traverse a LAN or cloud network.
 */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const HAS_SCHEME = /^[a-z][a-z\d+.-]*:\/\//i;

export const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:8787';

/** How to start the bridge, run from the repo root. */
export const BRIDGE_START_COMMAND = 'python ml/experiments/nutriscore-v2/serve_local.py';

/**
 * Normalizes a user-typed bridge address to an origin like `http://127.0.0.1:8787`.
 * Returns null for anything that isn't plain http on a loopback host.
 */
export function parseBridgeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(HAS_SCHEME.test(trimmed) ? trimmed : `http://${trimmed}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:') return null;
  if (!LOOPBACK_HOSTS.has(url.hostname)) return null;
  if (url.username || url.password) return null;
  if (url.pathname !== '/' || url.search || url.hash) return null;
  return url.origin;
}
