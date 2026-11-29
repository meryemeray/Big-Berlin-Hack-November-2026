import { readFileSync } from 'node:fs';
import {
  cancelVerify2FA,
  checkVerify2FA,
  startVerify2FA,
  type VonageConfig,
  VonageVerifyError,
  verifyUnlockToken,
} from '../../../src/lib/partners/vonage.ts';
import { parseBridgeUrl } from '../core/bridge-url.ts';

/**
 * Why a text couldn't be sent or checked, in words the lock screen can show:
 * - `not-configured`: no Vonage keys on this computer.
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

/** The second factor. The real one is Vonage Verify v2; unit tests use a fake. */
export interface Verifier {
  readonly available: boolean;
  /** Texts a code to an E.164 number and returns Vonage's request id. */
  start(phone: string): Promise<string>;
  /** Checks a code; a match must come with an unlock token signed with `signingKey`. */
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
/** Vonage's limit; the brand shows in the text ("Your NutriGuard code is …"). */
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
  const brand = (pick('VONAGE_BRAND_NAME') ?? 'NutriGuard').slice(0, MAX_BRAND);
  return { apiKey, apiSecret, brand: BRAND_PATTERN.test(brand) ? brand : 'NutriGuard' };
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
