import { describe, expect, it } from 'vitest';
import {
  freshAttempts,
  PASSWORD_POLICY,
  pruneSends,
  recordFailure,
  retryAfter,
  SMS_POLICY,
  sendRetryAfter,
} from './rate-limit.ts';

const T = 1_000_000;

describe('wrong tries', () => {
  it('allows 5 tries, then waits 30 s, doubling up to 15 min', () => {
    let state = freshAttempts();
    for (let i = 0; i < 4; i += 1) state = recordFailure(state, T, PASSWORD_POLICY);
    expect(retryAfter(state, T)).toBe(0);

    state = recordFailure(state, T, PASSWORD_POLICY);
    expect(retryAfter(state, T)).toBe(30_000);
    state = recordFailure(state, T, PASSWORD_POLICY);
    expect(retryAfter(state, T)).toBe(60_000);
    state = recordFailure(state, T, PASSWORD_POLICY);
    expect(retryAfter(state, T)).toBe(120_000);

    for (let i = 0; i < 10; i += 1) state = recordFailure(state, T, PASSWORD_POLICY);
    expect(retryAfter(state, T)).toBe(15 * 60_000);
  });

  it('counts down and is over once the wait has passed', () => {
    let state = freshAttempts();
    for (let i = 0; i < 5; i += 1) state = recordFailure(state, T, PASSWORD_POLICY);
    expect(retryAfter(state, T + 10_000)).toBe(20_000);
    expect(retryAfter(state, T + 30_000)).toBe(0);
  });
});

describe('texts', () => {
  it('waits 45 s before a new code while the last one is pending', () => {
    expect(sendRetryAfter([], T, SMS_POLICY)).toBe(0);
    expect(sendRetryAfter([T], T + 15_000, SMS_POLICY)).toBe(30_000);
    expect(sendRetryAfter([T], T + 45_000, SMS_POLICY)).toBe(0);
  });

  it('doesn’t hold up the next code once the last one was used', () => {
    expect(sendRetryAfter([T], T + 1_000, SMS_POLICY, false)).toBe(0);
  });

  it('sends at most 10 an hour', () => {
    const sent = Array.from({ length: 10 }, (_, i) => T + i * 60_000);
    const now = T + 10 * 60_000;
    expect(sendRetryAfter(sent, now, SMS_POLICY, false)).toBe(50 * 60_000);
    expect(sendRetryAfter(sent, T + 60 * 60_000, SMS_POLICY, false)).toBe(0);
    expect(pruneSends(sent, T + 60 * 60_000 + 1, SMS_POLICY)).toHaveLength(9);
  });
});
