/**
 * Shared domain types for the extension.
 * Mirrors the `PostSignal` / `LocalVerdict` contract from MASTER_PLAN.md so the
 * mock classifier can be swapped for the local SLM bridge without UI changes.
 */

export type Platform = 'instagram' | 'linkedin';

export type PostKind = 'post' | 'reel';

export type GuardAction = 'allow' | 'warn' | 'blur' | 'skip';

export type NutriGrade = 'A' | 'B' | 'C' | 'D' | 'E';

export type RuleFlag =
  'scam_fomo' | 'dangerous_harm' | 'outrage_bait' | 'body_image_pressure' | 'dark_pattern_urgency';

/** Local post signal scraped from preload JSON or DOM. Never leaves the device. */
export interface PostSignal {
  platform: Platform;
  kind: PostKind;
  author: string | null;
  caption: string;
  altText: string[];
  isSponsored?: boolean;
  isAd?: boolean;
  isSuggested?: boolean;
  /**
   * The user follows the author (Instagram) or is a 1st-degree connection (LinkedIn), and the
   * post is the author's own (not an ad or suggestion). Their posts skip the content
   * categories when "Always show people I follow" is on; the user's own topics still apply.
   */
  isFollowing?: boolean;
  adLinkText?: string;
  audioTitle?: string;
  mediaType?: string;
  /** Signed Instagram CDN image/cover URL for local VLM vision inspection (never leaves device). */
  imageUrl?: string;
  /**
   * Videos only: signed Instagram CDN link to the audio-only track. The background transcribes
   * it with the local speech-to-text service (ml/speech-to-text) before classifying.
   */
  audioUrl?: string;
}

export interface Verdict {
  action: GuardAction;
  flags: RuleFlag[];
  /** Human-readable explanation shown on the overlay. */
  reason: string;
  /** 0 (toxic) – 100 (healthy). Drives the health meter. */
  healthScore: number;
  /** Optional Nutri-Score letter grade (A–E) returned by nutriscore-v2 bridge. */
  grade?: NutriGrade;
  /**
   * The local model gave no answer (bridge down, timeout, bad response) and this is the demo
   * stand-in. Fine for the demo every-Nth blocking; never a reason to block a real post.
   */
  unavailable?: true;
}
