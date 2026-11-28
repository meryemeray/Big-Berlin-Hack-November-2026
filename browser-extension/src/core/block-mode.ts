/**
 * What happens to a flagged post or reel:
 * - `blur`: blurred in place with the reason and a "Show anyway" button.
 * - `destroy`: removed from the feed entirely; the user never sees it.
 */
export type BlockMode = 'blur' | 'destroy';

export const DEFAULT_BLOCK_MODE: BlockMode = 'blur';

export function isBlockMode(value: unknown): value is BlockMode {
  return value === 'blur' || value === 'destroy';
}
