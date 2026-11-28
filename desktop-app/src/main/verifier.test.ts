import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  createVonageVerifier,
  loadVonageKeys,
  parseEnv,
  redirectVonageTo,
  VerifyError,
} from './verifier.ts';

const KEYS = { apiKey: 'key', apiSecret: 'secret', brand: 'NutriGuard' };
const SIGNING_KEY = 'b'.repeat(64);
const REQUEST_ID = 'c9f1d1a6-1111-2222-3333-444455556666';

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Vonage verifier (team client in src/lib/partners/vonage.ts)', () => {
  it('starts an SMS workflow with Basic auth and the E.164 digits', async () => {
    const fetchMock = vi.fn(async () => json(202, { request_id: REQUEST_ID }));
    const verifier = createVonageVerifier(KEYS, fetchMock as unknown as typeof fetch);
    expect(await verifier.start('+447700900123')).toBe(REQUEST_ID);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.nexmo.com/v2/verify');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from('key:secret').toString('base64')}`,
    );
    expect(JSON.parse(String(init.body))).toEqual({
      brand: 'NutriGuard',
      workflow: [{ channel: 'sms', to: '447700900123' }],
    });
  });

  it('maps Vonage answers to what the lock screen shows', async () => {
    const answer = (status: number, body?: unknown) =>
      createVonageVerifier(KEYS, (async () => json(status, body)) as typeof fetch);

    expect(await answer(200, { status: 'completed' }).check(REQUEST_ID, '1234', SIGNING_KEY)).toBe(
      'ok',
    );
    expect(await answer(400).check(REQUEST_ID, '1234', SIGNING_KEY)).toBe('wrong');
    expect(await answer(404).check(REQUEST_ID, '1234', SIGNING_KEY)).toBe('expired');
    expect(await answer(410).check(REQUEST_ID, '1234', SIGNING_KEY)).toBe('expired');
    await expect(answer(429).check(REQUEST_ID, '1234', SIGNING_KEY)).rejects.toMatchObject({
      kind: 'rate-limited',
    });
    // Bad keys are an error, not "wrong code".
    await expect(answer(401).check(REQUEST_ID, '1234', SIGNING_KEY)).rejects.toMatchObject({
      kind: 'rejected',
    });
    await expect(answer(409).start('+447700900123')).rejects.toMatchObject({ kind: 'busy' });
    await expect(answer(422).start('+447700900123')).rejects.toMatchObject({ kind: 'rejected' });
  });

  it('reports no network as offline', async () => {
    const verifier = createVonageVerifier(KEYS, (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch);
    await expect(verifier.start('+447700900123')).rejects.toEqual(new VerifyError('offline'));
  });

  it('is unavailable without keys and never calls out', async () => {
    const fetchMock = vi.fn();
    const verifier = createVonageVerifier(null, fetchMock as unknown as typeof fetch);
    expect(verifier.available).toBe(false);
    await expect(verifier.start('+447700900123')).rejects.toMatchObject({ kind: 'not-configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('.env.local', () => {
  it('parses KEY=value lines, quotes and comments', () => {
    expect(
      parseEnv(
        '# Vonage\nVONAGE_API_KEY=abc123\nexport VONAGE_API_SECRET="s3cr#t"\nVONAGE_BRAND_NAME=NutriGuard # brand\n\nbroken line\n',
      ),
    ).toEqual({
      VONAGE_API_KEY: 'abc123',
      VONAGE_API_SECRET: 's3cr#t',
      VONAGE_BRAND_NAME: 'NutriGuard',
    });
  });

  it('reads the first file that exists; the environment wins', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ng-env-'));
    const file = join(dir, '.env.local');
    writeFileSync(file, 'VONAGE_API_KEY=from-file\nVONAGE_API_SECRET=file-secret\n');
    expect(loadVonageKeys([join(dir, 'missing'), file], {})).toEqual({
      apiKey: 'from-file',
      apiSecret: 'file-secret',
      brand: 'NutriGuard',
    });
    expect(loadVonageKeys([file], { VONAGE_API_KEY: 'from-env' })?.apiKey).toBe('from-env');
  });

  it('treats empty or placeholder keys as missing and keeps the brand valid', () => {
    expect(loadVonageKeys([], { VONAGE_API_KEY: '', VONAGE_API_SECRET: 'x' })).toBeNull();
    expect(loadVonageKeys([], { VONAGE_API_KEY: 'REPLACE_ME', VONAGE_API_SECRET: 'x' })).toBeNull();
    const keys = loadVonageKeys([], {
      VONAGE_API_KEY: 'k',
      VONAGE_API_SECRET: 's',
      VONAGE_BRAND_NAME: 'Bad{brand}',
    });
    expect(keys?.brand).toBe('NutriGuard');
  });
});

describe('E2E redirect', () => {
  it('sends Vonage calls to a loopback fake and refuses everything else', async () => {
    const base = vi.fn(async () => json(202, { request_id: REQUEST_ID }));
    const redirected = redirectVonageTo('http://127.0.0.1:9123', base as unknown as typeof fetch);
    expect(redirected).not.toBeNull();
    await redirected?.('https://api.nexmo.com/v2/verify', { method: 'POST' });
    expect(String((base.mock.calls[0] as unknown as [URL])[0])).toBe(
      'http://127.0.0.1:9123/v2/verify',
    );
    await expect(redirected?.('https://example.com/steal', {})).rejects.toThrow('Blocked');
  });

  it('only redirects to loopback', () => {
    expect(redirectVonageTo('https://evil.example')).toBeNull();
  });
});
