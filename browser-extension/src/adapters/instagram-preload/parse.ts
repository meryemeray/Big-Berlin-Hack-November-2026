/**
 * Turns Instagram's feed data into `PreloadedPost`s. Pure functions, no DOM access.
 *
 * Instagram Web (checked Nov 2026) delivers the home feed as
 *   data.xdt_api__v1__feed__timeline__connection.edges[].node
 * both inside the HTML (first ~4 posts) and in /graphql/query responses (10 posts per page).
 * Each node holds one of:
 *   node.media                  normal post
 *   node.explore_story.media    suggested post
 *   node.ad.items[0]            ad
 * Nodes without media (suggested-user carousels, end-of-feed markers) are skipped.
 *
 * Media links: images come from `image_versions2.candidates` (one entry per size). Videos also
 * have `video_versions` (full MP4) and `video_dash_manifest`, an XML manifest whose audio
 * AdaptationSet links to an audio-only track.
 */
import type { MediaItem, MediaType, PreloadSource, PreloadedPost, PostSignal } from './types';

export const FEED_KEY = 'xdt_api__v1__feed__timeline__connection';

/**
 * Width (px) of the image picked for each MediaItem: the smallest version at least this wide.
 * 640 keeps text in memes and ads readable for OCR. Lower it (e.g. 320) for faster vision models.
 */
export const IMAGE_TARGET_WIDTH = 640;

const CDN_HOST_RE = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i;

const MAX_CAPTION_CHARS = 2200; // Instagram's own caption limit
const MAX_HASHTAGS = 30;
const MAX_NODES_VISITED = 500_000; // safety cap when walking a response
const MAX_DASH_MANIFEST_CHARS = 128_000; // bound XML regex scanning on untrusted page responses
const MEDIA_FILE_RE = /\/(\d+_\d+_\d+_n\.(?:jpe?g|webp|heic|png))/i;
const HASHTAG_RE = /#[\p{L}\p{N}_]+/gu;

type Json = Record<string, unknown>;

const obj = (v: unknown): Json | null =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null;
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** "https://…/930975891_181159…_77725…_n.jpg?stp=…" → "930975891_181159…_77725…_n.jpg" */
export function mediaKeyFromUrl(url: string): string | null {
  return MEDIA_FILE_RE.exec(url)?.[1] ?? null;
}

/**
 * Parses a /graphql/query response body. Handles several JSON documents separated by
 * newlines (streamed responses) and the "for (;;);" prefix some endpoints add.
 */
export function parseResponseText(
  text: string,
  source: PreloadSource,
  receivedAt: number = performance.now(),
): PreloadedPost[] {
  if (!text.includes(FEED_KEY)) return [];
  const posts: PreloadedPost[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim().replace(/^for \(;;\);/, '');
    if (!line.startsWith('{') || !line.includes(FEED_KEY)) continue;
    let doc: unknown;
    try {
      doc = JSON.parse(line);
    } catch {
      continue;
    }
    posts.push(...postsFromJson(doc, source, receivedAt));
  }
  return posts;
}

/** Finds every feed connection anywhere inside a parsed JSON value and returns its posts. */
export function postsFromJson(
  doc: unknown,
  source: PreloadSource,
  receivedAt: number = performance.now(),
): PreloadedPost[] {
  const posts: PreloadedPost[] = [];
  for (const connection of findFeedConnections(doc)) {
    for (const edge of arr(connection.edges)) {
      const post = postFromNode(obj(obj(edge)?.node), source, receivedAt);
      if (post) posts.push(post);
    }
  }
  return posts;
}

/** Iterative walk (inline blocks nest the data deeply inside Relay's stream cache). */
function findFeedConnections(root: unknown): Json[] {
  const found: Json[] = [];
  const stack: unknown[] = [root];
  let visited = 0;
  while (stack.length > 0 && visited < MAX_NODES_VISITED) {
    const value = stack.pop();
    visited++;
    if (Array.isArray(value)) {
      for (const item of value) if (item !== null && typeof item === 'object') stack.push(item);
      continue;
    }
    const o = obj(value);
    if (!o) continue;
    const connection = obj(o[FEED_KEY]);
    if (connection) {
      found.push(connection);
      continue;
    }
    for (const key of Object.keys(o)) {
      const child = o[key];
      if (child !== null && typeof child === 'object') stack.push(child);
    }
  }
  return found;
}

/** One feed edge node → one post, or null if the node has no media. */
export function postFromNode(
  node: Json | null,
  source: PreloadSource,
  receivedAt: number,
): PreloadedPost | null {
  if (!node) return null;
  const ad = obj(node.ad);
  const suggested = obj(node.explore_story);
  const media = obj(node.media) ?? obj(suggested?.media) ?? obj(arr(ad?.items)[0]);
  const id = str(media?.code);
  if (!media || !id) return null;

  const carousel = arr(media.carousel_media)
    .map(obj)
    .filter((m): m is Json => m !== null);
  const caption = str(obj(media.caption)?.text).slice(0, MAX_CAPTION_CHARS);
  const altText = [media, ...carousel]
    .map((m) => str(m.accessibility_caption).trim())
    .filter(Boolean)
    .join(' | ');
  const isAd = ad !== null;
  const isPaidPartnership =
    media.is_paid_partnership === true || arr(media.sponsor_tags).length > 0;
  const adLinkText = isAd ? str(media.link_text) : '';
  const audioTitle = audioTitleOf(media);
  const user = obj(media.user);
  const friendship = obj(user?.friendship_status);
  // Instagram sends this for every feed post. Ads, paid partnerships and suggested posts never
  // count, even from an account you follow: their content isn't simply your friend's.
  const isFollowing =
    (friendship?.following === true || friendship?.is_feed_favorite === true) &&
    !isAd &&
    !isPaidPartnership &&
    suggested === null;

  const signal: PostSignal = {
    id,
    site: 'instagram.com',
    author: str(user?.username),
    caption,
    altText,
    isSponsored: isAd || isPaidPartnership,
    isAd,
    isPaidPartnership,
    isSuggested: suggested !== null,
    isFollowing,
    mediaType: mediaTypeOf(media),
    hashtags: [...new Set(caption.match(HASHTAG_RE) ?? [])].slice(0, MAX_HASHTAGS),
    ...(adLinkText ? { adLinkText } : {}),
    ...(audioTitle ? { audioTitle } : {}),
  };
  return {
    signal,
    media: (carousel.length > 0 ? carousel : [media])
      .map(mediaItemOf)
      .filter((item): item is MediaItem => item !== null),
    mediaKeys: mediaKeysOf([media, ...carousel]),
    receivedAt,
    source,
  };
}

/**
 * True only for clean HTTPS links on Instagram's CDN (no credentials, non-default ports,
 * control chars, or path traversal). Why: these URLs are forwarded to the local OCR/STT
 * servers, so strict client-side allowlisting forms the first SSRF defense layer before the
 * local servers re-verify on the backend.
 */
export function isInstagramCdnUrl(url: string): boolean {
  if (!url || url.length > 4096 || /[\r\n\0]/.test(url)) return false;
  // Reject dot-segment traversal before WHATWG URL collapses `..` during normalization.
  if (/(?:^|\/|\\)\.\.(?:\/|\\|[?#]|$)/i.test(url) || /%2e%2e/i.test(url)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    return CDN_HOST_RE.test(parsed.hostname);
  } catch {
    return false;
  }
}

function mediaItemOf(item: Json): MediaItem | null {
  const image = pickImage(arr(obj(item.image_versions2)?.candidates));
  if (!image) return null;
  const manifest = str(item.video_dash_manifest);
  const videoUrl = str(obj(arr(item.video_versions)[0])?.url);
  const isVideo = item.media_type === 2 || manifest !== '' || videoUrl !== '';
  if (!isVideo) return { kind: 'image', ...image };

  const audioUrl = manifest ? audioUrlFromDash(manifest) : null;
  const durationSec =
    typeof item.video_duration === 'number' && item.video_duration > 0
      ? item.video_duration
      : manifest
        ? durationFromDash(manifest)
        : null;
  return {
    kind: 'video',
    ...image,
    ...(audioUrl ? { audioUrl } : {}),
    ...(isInstagramCdnUrl(videoUrl) ? { videoUrl } : {}),
    ...(durationSec ? { durationSec } : {}),
    ...(typeof item.has_audio === 'boolean' ? { hasAudio: item.has_audio } : {}),
  };
}

function pickImage(
  candidates: unknown[],
): Pick<MediaItem, 'imageUrl' | 'imageWidth' | 'imageHeight'> | null {
  const images = candidates
    .map(obj)
    .map((c) => ({
      imageUrl: str(c?.url),
      imageWidth: typeof c?.width === 'number' ? c.width : 0,
      imageHeight: typeof c?.height === 'number' ? c.height : 0,
    }))
    .filter((c) => c.imageWidth > 0 && isInstagramCdnUrl(c.imageUrl))
    .sort((a, b) => a.imageWidth - b.imageWidth);
  return images.find((c) => c.imageWidth >= IMAGE_TARGET_WIDTH) ?? images.at(-1) ?? null;
}

/** Link of the audio-only track in a DASH manifest (<AdaptationSet contentType="audio">). */
export function audioUrlFromDash(manifest: string): string | null {
  if (manifest.length > MAX_DASH_MANIFEST_CHARS) return null;
  for (const [, attrs = '', body = ''] of manifest.matchAll(
    /<AdaptationSet\b([^>]*)>([\s\S]*?)<\/AdaptationSet>/g,
  )) {
    if (!/contentType="audio"/.test(attrs) && !/mimeType="audio\//.test(attrs + body)) continue;
    const raw = /<BaseURL>([^<]+)<\/BaseURL>/.exec(body)?.[1];
    const url = raw ? decodeXmlEntities(raw.trim()) : '';
    if (isInstagramCdnUrl(url)) return url;
  }
  return null;
}

/** mediaPresentationDuration="PT1M3.5S" → 63.5 */
export function durationFromDash(manifest: string): number | null {
  if (manifest.length > MAX_DASH_MANIFEST_CHARS) return null;
  const match = /mediaPresentationDuration="PT(?:([\d.]+)H)?(?:([\d.]+)M)?(?:([\d.]+)S)?"/.exec(
    manifest,
  );
  if (!match) return null;
  const [, h = '0', m = '0', s = '0'] = match;
  const seconds = Number(h) * 3600 + Number(m) * 60 + Number(s);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

function decodeXmlEntities(text: string): string {
  return text.replace(
    /&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/gi,
    (entity, dec, hex, name) => {
      const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : null;
      if (code !== null) return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
      const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
      return named[String(name).toLowerCase()] ?? entity;
    },
  );
}

function mediaTypeOf(media: Json): MediaType {
  if (media.product_type === 'clips') return 'reel';
  switch (media.media_type) {
    case 1:
      return 'photo';
    case 2:
      return 'video';
    case 8:
      return 'carousel';
    default:
      return 'unknown';
  }
}

function audioTitleOf(media: Json): string {
  const clips = obj(media.clips_metadata);
  return (
    str(obj(obj(clips?.music_info)?.music_asset_info)?.title) ||
    str(obj(clips?.original_sound_info)?.original_audio_title)
  );
}

function mediaKeysOf(items: Json[]): string[] {
  const keys = new Set<string>();
  for (const item of items) {
    for (const candidate of arr(obj(item.image_versions2)?.candidates)) {
      const key = mediaKeyFromUrl(str(obj(candidate)?.url));
      if (key) keys.add(key);
    }
    const display = mediaKeyFromUrl(str(item.display_uri));
    if (display) keys.add(display);
  }
  return [...keys];
}
