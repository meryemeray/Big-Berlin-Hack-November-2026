import { readFileSync } from 'node:fs';
import {
  cancelVerify2FA,
  checkVerify2FA,
  normalizePhoneE164,
  startVerify2FA,
  type VonageConfig,
  VonageVerifyError,
  verifyUnlockToken,
} from '../../../src/lib/partners/vonage.ts';
import { parseBridgeUrl } from '../core/bridge-url.ts';

/**
 * Sift's hosted SMS relay (web/api/verify.ts on Vercel). It holds the team's Vonage keys,
 * so texting codes works without anyone setting up a Vonage account.
 */
export const HOSTED_VERIFY_URL = 'https://web-jade-theta-17.vercel.app/api/verify';

/**
 * Why a text couldn't be sent or checked, in words the lock screen can show:
 * - `not-configured`: no Vonage keys on this computer, or the hosted relay has none.
 * - `offline`: Vonage didn't answer (no internet, e.g. the Wi-Fi-off demo).
 * - `busy`: a code to this number is still on its way (Vonage 409).
 * - `rate-limited`: Vonage said slow down (429).
 * - `rejected`: Vonage refused the keys or the request (401/403/422).
 */
export type VerifyErrorKind = 'not-configured' | 'offline' | 'busy' | 'rate-limited' | 'rejected';

export class VerifyError extends Error {
  constructor(readonly kind: VerifyErrorKind) {
    super(`SMS verification failed: ${kind}`);
    this.name = 'VerifyError';
  }
}

export type CheckOutcome = 'ok' | 'wrong' | 'expired';

/**
 * The second factor: Vonage Verify v2, called directly with keys from .env.local or through
 * the hosted relay. Unit tests use a fake.
 */
export interface Verifier {
  readonly available: boolean;
  /** Texts a code to an E.164 number and returns Vonage's request id. */
  start(phone: string): Promise<string>;
  /** Checks a code. The direct client also checks its unlock token against `signingKey`. */
  check(requestId: string, code: string, signingKey: string): Promise<CheckOutcome>;
  /** Best effort: ends a running request so a new code can be sent. */
  cancel(requestId: string): Promise<void>;
}

export interface VonageKeys {
  apiKey: string;
  apiSecret: string;
  brand: string;
}

const UNLOCK_SCOPE = 'app_lock_verify';
/** Vonage's limit; the brand shows in the text ("Your Sift code is …"). */
const MAX_BRAND = 18;
const BRAND_PATTERN = /^[^/{}:$]+$/;

/** The team's Verify client (src/lib/partners/vonage.ts), with errors the UI understands. */
export function createVonageVerifier(
  keys: VonageKeys | null,
  fetchImpl: typeof fetch = fetch,
): Verifier {
  const config = (hmacSecret?: string): VonageConfig => ({
    apiKey: keys?.apiKey,
    apiSecret: keys?.apiSecret,
    brand: keys?.brand,
    fetchImpl,
    hmacSecret,
    tokenTtlSeconds: 60,
  });

  return {
    available: keys !== null,

    async start(phone) {
      if (!keys) throw new VerifyError('not-configured');
      try {
        const { requestId } = await startVerify2FA(phone, config());
        return requestId;
      } catch (error) {
        throw toVerifyError(error);
      }
    },

    async check(requestId, code, signingKey) {
      if (!keys) throw new VerifyError('not-configured');
      let result: Awaited<ReturnType<typeof checkVerify2FA>>;
      try {
        result = await checkVerify2FA(requestId, code, UNLOCK_SCOPE, config(signingKey));
      } catch (error) {
        throw toVerifyError(error);
      }
      if (result.status === 'rate_limited') throw new VerifyError('rate-limited');
      if (result.status === 'expired') return 'expired';
      if (!result.verified || !result.unlockToken) return 'wrong';
      // The client only hands out a token after Vonage said "completed"; check it anyway.
      return verifyUnlockToken(result.unlockToken, UNLOCK_SCOPE, signingKey).valid ? 'ok' : 'wrong';
    },

    async cancel(requestId) {
      if (!keys) return;
      await cancelVerify2FA(requestId, config()).catch(() => false);
    },
  };
}

// ---- Hosted relay -------------------------------------------------------------

const RELAY_TIMEOUT_MS = 15_000;
const REQUEST_ID_RE = /^[a-zA-Z0-9-]{8,64}$/;
/** web/api/_lib/verify-relay.ts answers these; anything else is `rejected`. */
const RELAY_ERRORS: Partial<Record<number, VerifyErrorKind>> = {
  409: 'busy',
  429: 'rate-limited',
  503: 'not-configured',
  504: 'offline',
};

/**
 * Texts codes through Sift's relay instead of calling Vonage with local keys. The relay
 * only says whether a code matched; nothing about this computer's lock is sent.
 * `relayUrl` must be https, or plain http on loopback (tests, `vercel dev`).
 */
export function createRelayVerifier(relayUrl: string, fetchImpl: typeof fetch = fetch): Verifier {
  const url = parseRelayUrl(relayUrl);
  if (!url) throw new Error('The SMS relay address must be https (or http on loopback).');

  const call = async (body: Record<string, string>): Promise<Record<string, unknown>> => {
    let res: Response;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
      });
    } catch (error) {
      throw toVerifyError(error);
    }
    if (!res.ok) throw new VerifyError(RELAY_ERRORS[res.status] ?? 'rejected');
    const data: unknown = await res.json().catch(() => null);
    if (!data || typeof data !== 'object') throw new VerifyError('rejected');
    return data as Record<string, unknown>;
  };

  return {
    available: true,

    async start(phone) {
      let to: string;
      try {
        to = normalizePhoneE164(phone);
      } catch {
        throw new VerifyError('rejected');
      }
      const { requestId } = await call({ action: 'start', phone: to });
      if (typeof requestId !== 'string' || !REQUEST_ID_RE.test(requestId)) {
        throw new VerifyError('rejected');
      }
      return requestId;
    },

    async check(requestId, code) {
      const { outcome } = await call({ action: 'check', requestId, code });
      if (outcome === 'ok' || outcome === 'wrong' || outcome === 'expired') return outcome;
      throw new VerifyError('rejected');
    },

    async cancel(requestId) {
      await call({ action: 'cancel', requestId }).catch(() => undefined);
    },
  };
}

function parseRelayUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.username || url.password || url.hash) return null;
  if (url.protocol === 'https:') return url.href;
  return url.protocol === 'http:' && parseBridgeUrl(url.origin) ? url.href : null;
}

function toVerifyError(error: unknown): VerifyError {
  if (error instanceof VerifyError) return error;
  if (error instanceof VonageVerifyError) {
    if (error.status === 409) return new VerifyError('busy');
    if (error.status === 429) return new VerifyError('rate-limited');
    return new VerifyError('rejected');
  }
  // Network failures and AbortSignal timeouts map to 'offline'; validation errors map to 'rejected'.
  const isNetworkOrTimeout =
    error instanceof TypeError ||
    (error instanceof DOMException &&
      (error.name === 'TimeoutError' || error.name === 'AbortError'));
  return new VerifyError(isNetworkOrTimeout ? 'offline' : 'rejected');
}

// ---- Keys from .env.local ----------------------------------------------------

/** Minimal .env parser: KEY=value lines, # comments, optional quotes. */
export function parseEnv(text: string): Record<string, string> {
  const env: Record<string, string> = Object.create(null);
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const [, name = '', rawValue = ''] = match;
    let value = rawValue;
    const quoted = /^(['"])(.*)\1$/.exec(value);
    if (quoted) value = quoted[2] ?? '';
    else value = value.replace(/\s+#.*$/, '');
    env[name] = value;
  }
  return env;
}

function usable(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && !trimmed.startsWith('REPLACE_') ? trimmed : null;
}

/**
 * Reads VONAGE_API_KEY, VONAGE_API_SECRET and VONAGE_BRAND_NAME. Variables already set
 * in the environment win over the files; the first file that exists is used.
 */
export function loadVonageKeys(
  envFiles: string[],
  processEnv: NodeJS.ProcessEnv = process.env,
): VonageKeys | null {
  let fileEnv: Record<string, string> = {};
  for (const file of envFiles) {
    try {
      fileEnv = parseEnv(readFileSync(file, 'utf8'));
      break;
    } catch {
      // Not there: try the next one.
    }
  }
  const pick = (name: string) => usable(processEnv[name]) ?? usable(fileEnv[name]);
  const apiKey = pick('VONAGE_API_KEY');
  const apiSecret = pick('VONAGE_API_SECRET');
  if (!apiKey || !apiSecret) return null;
  const brand = (pick('VONAGE_BRAND_NAME') ?? 'Sift').slice(0, MAX_BRAND);
  return { apiKey, apiSecret, brand: BRAND_PATTERN.test(brand) ? brand : 'Sift' };
}

// ---- E2E: a fake Vonage on this machine ---------------------------------------

const VONAGE_ORIGIN = 'https://api.nexmo.com';

/**
 * For tests only: sends every Vonage request to a fake server on loopback instead, and
 * refuses anything else, so a test can never text a real phone. Returns null for an
 * address that isn't plain http on loopback.
 */
export function redirectVonageTo(fakeUrl: string, base: typeof fetch = fetch): typeof fetch | null {
  const origin = parseBridgeUrl(fakeUrl);
  if (!origin) return null;
  return (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== VONAGE_ORIGIN) {
      return Promise.reject(new Error(`Blocked request to ${url.origin}`));
    }
    return base(new URL(`${url.pathname}${url.search}`, origin), init);
  };
}
