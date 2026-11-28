/**
 * Shared domain types for the extension.
 * Mirrors the `PostSignal` / `LocalVerdict` contract from MASTER_PLAN.md so the
 * mock classifier can later be swapped for the local SLM bridge without UI changes.
 */

export type Platform = 'instagram' | 'linkedin';

export type PostKind = 'post' | 'reel';

export type GuardAction = 'allow' | 'warn' | 'blur' | 'skip';

export type RuleFlag =
  'scam_fomo' | 'dangerous_harm' | 'outrage_bait' | 'body_image_pressure' | 'dark_pattern_urgency';

/** Text-only signal scraped from a post. Never leaves the device. */
export interface PostSignal {
  platform: Platform;
  kind: PostKind;
  author: string | null;
  caption: string;
  altText: string[];
}

export interface Verdict {
  action: GuardAction;
  flags: RuleFlag[];
  /** Human-readable explanation shown on the overlay. */
  reason: string;
  /** 0 (toxic) – 100 (healthy). Drives the health meter. */
  healthScore: number;
}
