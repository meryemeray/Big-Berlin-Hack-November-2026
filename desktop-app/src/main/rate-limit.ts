/** Persisted so quitting and relaunching the app doesn't reset the count. */
export interface AttemptState {
  failures: number;
  /** Epoch ms; 0 when not locked out. */
  blockedUntil: number;
}

export interface AttemptPolicy {
  /** Wrong tries allowed before the first wait. */
  freeTries: number;
  /** First wait; doubles with every further wrong try. */
  baseDelayMs: number;
  maxDelayMs: number;
}

/** Password: 5 tries, then 30 s, 1 min, 2 min … up to 15 min between tries. */
export const PASSWORD_POLICY: AttemptPolicy = {
  freeTries: 5,
  baseDelayMs: 30_000,
  maxDelayMs: 15 * 60_000,
};

/** SMS and backup codes share one counter, same steps as the password. */
export const CODE_POLICY: AttemptPolicy = PASSWORD_POLICY;

export function freshAttempts(): AttemptState {
  return { failures: 0, blockedUntil: 0 };
}

/** Milliseconds until the next try is allowed (0 = now). Capped to protect against backward clock jumps. */
export function retryAfter(
  state: AttemptState,
  now: number,
  maxDelayMs = PASSWORD_POLICY.maxDelayMs,
): number {
  return Math.min(maxDelayMs, Math.max(0, state.blockedUntil - now));
}

/** Records a wrong try and returns the new state. */
export function recordFailure(
  state: AttemptState,
  now: number,
  policy: AttemptPolicy,
): AttemptState {
  const failures = state.failures + 1;
  const over = failures - policy.freeTries;
  if (over < 0) return { failures, blockedUntil: 0 };
  const delay = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** over);
  return { failures, blockedUntil: now + delay };
}

/**
 * Texts cost money and can be abused: at most 10 an hour, and "Send a new code" waits
 * 45 s while the last code is still on its way. A finished check doesn't hold up the next one.
 */
export interface SendPolicy {
  cooldownMs: number;
  windowMs: number;
  maxPerWindow: number;
}

export const SMS_POLICY: SendPolicy = {
  cooldownMs: 45_000,
  windowMs: 60 * 60_000,
  maxPerWindow: 10,
};

/**
 * Milliseconds until another text may be sent, given when the recent ones went out.
 * `pending`: the last code wasn't used yet, so the resend cooldown applies.
 */
export function sendRetryAfter(
  sentAt: number[],
  now: number,
  policy: SendPolicy,
  pending = true,
): number {
  // Ignore future timestamps if the system clock stepped backwards so users are never stuck.
  const recent = sentAt
    .filter((at) => at <= now && now - at < policy.windowMs)
    .sort((a, b) => a - b);
  const last = recent.at(-1);
  const cooldown = !pending || last === undefined ? 0 : last + policy.cooldownMs - now;
  const oldest = recent[recent.length - policy.maxPerWindow];
  const quota =
    recent.length >= policy.maxPerWindow && oldest !== undefined
      ? oldest + policy.windowMs - now
      : 0;
  return Math.max(0, cooldown, quota);
}

export function pruneSends(sentAt: number[], now: number, policy: SendPolicy): number[] {
  return sentAt.filter((at) => at <= now && now - at < policy.windowMs);
}
