/**
 * Types for the Instagram preload tap.
 *
 * `PostSignal` is the model input from MASTER_PLAN §2 ({ author, caption, altText, isSponsored })
 * plus a few extra signals Instagram's data provides. Move it into `shared/contracts.ts`
 * once that file exists.
 */

export type MediaType = 'photo' | 'video' | 'carousel' | 'reel' | 'unknown';

/** Text-only signal for one feed post. This is what gets sent to the local model. */
export interface PostSignal {
  /** Instagram shortcode, e.g. "DgF3bRFRcQW". Stable across re-renders: use it as the cache key. */
  id: string;
  site: 'instagram.com';
  /** Username of the poster (or advertiser). */
  author: string;
  /** Full caption. The page itself only shows a truncated version behind "more". */
  caption: string;
  /**
   * Instagram's auto-generated image descriptions, joined with " | ".
   * These are object labels only ("May be an image of cocktail and text."), never the text
   * written inside the image. Empty for Reels and most videos.
   */
  altText: string;
  /** True for ads and paid partnerships. */
  isSponsored: boolean;
  isAd: boolean;
  isPaidPartnership: boolean;
  /** Suggested post from an account the user doesn't follow. */
  isSuggested: boolean;
  /**
   * The user follows the author (or has them in Favorites), and the post is their own:
   * false for ads, paid partnerships and suggested posts.
   */
  isFollowing: boolean;
  mediaType: MediaType;
  /** Hashtags found in the caption, e.g. ["#crypto", "#passiveincome"]. */
  hashtags: string[];
  /** Ad call-to-action text, e.g. "Learn more". Only set for ads. */
  adLinkText?: string;
  /** Reels audio track name. */
  audioTitle?: string;
}

/**
 * One image or video in a post, for image reading (OCR, vision model) and speech recognition.
 * Links are signed Instagram CDN URLs (https, *.cdninstagram.com or *.fbcdn.net). They stay
 * valid for days and need no login cookies, so the local model server can download them itself.
 */
export interface MediaItem {
  kind: 'image' | 'video';
  /** The image, or a video's cover frame, in the smallest size at least IMAGE_TARGET_WIDTH px wide. */
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  /** Video only: audio-only track (AAC in MP4, ~50–120 KB per 10 s). Best input for speech recognition. */
  audioUrl?: string;
  /** Video only: the full MP4 file, with sound. Use it when there's no separate audio track. */
  videoUrl?: string;
  /** Video only: length in seconds. */
  durationSec?: number;
  /** Video only: false when Instagram marks the video as silent. */
  hasAudio?: boolean;
}

/** A post seen in Instagram's data before it is shown on screen. */
export interface PreloadedPost {
  signal: PostSignal;
  /**
   * Images and videos in the post, in order (one per carousel slide). Kept out of `signal`:
   * turn them into text first (transcript, text read from the image), then classify.
   */
  media: MediaItem[];
  /**
   * Image file names (e.g. "123_456_789_n.jpg") that also appear in the page's `<img src>`.
   * Used to find the post for an ad, which has no /p/ link on the page.
   */
  mediaKeys: string[];
  /** `performance.now()` in the page when the data arrived. */
  receivedAt: number;
  /** Where the data came from. */
  source: PreloadSource;
}

export type PreloadSource = 'inline-html' | 'xhr' | 'fetch';
