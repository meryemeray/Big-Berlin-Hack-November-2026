import { describe, expect, it } from 'vitest';
import { parseBridgeUrl } from './bridge-url.ts';

describe('parseBridgeUrl', () => {
  it.each([
    ['http://127.0.0.1:8787', 'http://127.0.0.1:8787'],
    ['  http://127.0.0.1:8787/ ', 'http://127.0.0.1:8787'],
    ['127.0.0.1:8787', 'http://127.0.0.1:8787'],
    ['localhost:9000', 'http://localhost:9000'],
    ['http://[::1]:8787', 'http://[::1]:8787'],
    ['http://LOCALHOST', 'http://localhost'],
  ])('accepts %s', (raw, expected) => {
    expect(parseBridgeUrl(raw)).toBe(expected);
  });

  it.each([
    '',
    'https://127.0.0.1:8787', // the bridge speaks plain http on loopback
    'http://example.com:8787',
    'http://192.168.1.10:8787',
    'http://169.254.169.254',
    'http://127.0.0.1.nip.io',
    'http://user:pass@127.0.0.1:8787',
    'http://127.0.0.1:8787/classify',
    'http://127.0.0.1:8787?x=1',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'not a url',
  ])('rejects %s', (raw) => {
    expect(parseBridgeUrl(raw)).toBeNull();
  });
});
