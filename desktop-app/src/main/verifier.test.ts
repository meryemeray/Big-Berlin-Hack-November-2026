import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  createRelayVerifier,
  createVonageVerifier,
  HOSTED_VERIFY_URL,
  loadVonageKeys,
  parseEnv,
  redirectVonageTo,
  VerifyError,
} from './verifier.ts';

const KEYS = { apiKey: 'key', apiSecret: 'secret', brand: 'Sift' };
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
      brand: 'Sift',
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

describe('hosted relay verifier (web/api/verify.ts)', () => {
  const RELAY = 'https://relay.example/api/verify';

  it('texts through the relay without any Vonage keys on this computer', async () => {
    const fetchMock = vi.fn(async () => json(200, { requestId: REQUEST_ID }));
    const verifier = createRelayVerifier(RELAY, fetchMock as unknown as typeof fetch);
    expect(verifier.available).toBe(true);
    expect(await verifier.start('+44 7700 900123')).toBe(REQUEST_ID);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(RELAY);
    expect(init.redirect).toBe('error');
    expect(JSON.parse(String(init.body))).toEqual({ action: 'start', phone: '447700900123' });
  });

  it('sends only the request id and code, never the signing key', async () => {
    const fetchMock = vi.fn(async () => json(200, { outcome: 'ok' }));
    const verifier = createRelayVerifier(RELAY, fetchMock as unknown as typeof fetch);
    expect(await verifier.check(REQUEST_ID, '1234', SIGNING_KEY)).toBe('ok');
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      action: 'check',
      requestId: REQUEST_ID,
      code: '1234',
    });
    expect(String(init.body)).not.toContain(SIGNING_KEY);
  });

  it('maps relay answers to what the lock screen shows', async () => {
    const relay = (status: number, body?: unknown) =>
      createRelayVerifier(RELAY, (async () => json(status, body)) as typeof fetch);
    expect(await relay(200, { outcome: 'wrong' }).check(REQUEST_ID, '1234', SIGNING_KEY)).toBe(
      'wrong',
    );
    expect(await relay(200, { outcome: 'expired' }).check(REQUEST_ID, '1234', SIGNING_KEY)).toBe(
      'expired',
    );
    await expect(
      relay(200, { outcome: 'yes please' }).check(REQUEST_ID, '1234', SIGNING_KEY),
    ).rejects.toMatchObject({ kind: 'rejected' });
    await expect(relay(200, { requestId: '../x' }).start('+447700900123')).rejects.toMatchObject({
      kind: 'rejected',
    });
    await expect(relay(409).start('+447700900123')).rejects.toMatchObject({ kind: 'busy' });
    await expect(relay(429).start('+447700900123')).rejects.toMatchObject({
      kind: 'rate-limited',
    });
    await expect(relay(503).start('+447700900123')).rejects.toMatchObject({
      kind: 'not-configured',
    });
    await expect(relay(504).start('+447700900123')).rejects.toMatchObject({ kind: 'offline' });
    await expect(relay(502).start('+447700900123')).rejects.toMatchObject({ kind: 'rejected' });
    await expect(relay(404).start('+447700900123')).rejects.toMatchObject({ kind: 'rejected' });
  });

  it('reports no network as offline and checks the number before calling out', async () => {
    const offline = createRelayVerifier(RELAY, (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch);
    await expect(offline.start('+447700900123')).rejects.toEqual(new VerifyError('offline'));
    await expect(offline.cancel(REQUEST_ID)).resolves.toBeUndefined();

    const fetchMock = vi.fn();
    const verifier = createRelayVerifier(RELAY, fetchMock as unknown as typeof fetch);
    await expect(verifier.start('0170 123')).rejects.toMatchObject({ kind: 'rejected' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('only talks to https, or http on loopback', () => {
    expect(() => createRelayVerifier(HOSTED_VERIFY_URL)).not.toThrow();
    expect(() => createRelayVerifier('http://127.0.0.1:3000/api/verify')).not.toThrow();
    expect(() => createRelayVerifier('http://relay.example/api/verify')).toThrow();
    expect(() => createRelayVerifier('https://user:pw@relay.example/api/verify')).toThrow();
    expect(() => createRelayVerifier('file:///etc/passwd')).toThrow();
  });
});

describe('.env.local', () => {
  it('parses KEY=value lines, quotes and comments', () => {
    expect(
      parseEnv(
        '# Vonage\nVONAGE_API_KEY=abc123\nexport VONAGE_API_SECRET="s3cr#t"\nVONAGE_BRAND_NAME=Sift # brand\n\nbroken line\n',
      ),
    ).toEqual({
      VONAGE_API_KEY: 'abc123',
      VONAGE_API_SECRET: 's3cr#t',
      VONAGE_BRAND_NAME: 'Sift',
    });
  });

  it('reads the first file that exists; the environment wins', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ng-env-'));
    const file = join(dir, '.env.local');
    writeFileSync(file, 'VONAGE_API_KEY=from-file\nVONAGE_API_SECRET=file-secret\n');
    expect(loadVonageKeys([join(dir, 'missing'), file], {})).toEqual({
      apiKey: 'from-file',
      apiSecret: 'file-secret',
      brand: 'Sift',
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
    expect(keys?.brand).toBe('Sift');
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
