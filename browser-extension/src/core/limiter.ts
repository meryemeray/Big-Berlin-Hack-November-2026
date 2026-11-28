/**
 * Runs at most `max` tasks at a time, the rest in arrival order. Used for transcriptions:
 * the local Whisper handles one clip at a time, so a burst of requests only makes the last
 * ones in line time out.
 */
export function createLimiter(max: number): <T>(task: () => Promise<T>) => Promise<T> {
  let active = 0;
  const waiting: (() => void)[] = [];

  return async (task) => {
    if (active >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      return await task();
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
}
