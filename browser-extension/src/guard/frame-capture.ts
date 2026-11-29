import { isInstagramCdnUrl } from '../adapters/instagram-preload/parse';
import { FRAME_JPEG_QUALITY, FRAME_MAX_SIDE_PX } from '../core/frames';

/**
 * Grabs the frame a <video> is showing as a small JPEG data URL, for the local bridge to read.
 *
 * How: draw the playing video onto a canvas. Instagram plays Reels through Media Source
 * Extensions (`src="blob:https://www.instagram.com/…"`), which count as same-origin, so the canvas
 * stays readable (checked on real Reels). A video served straight from a CDN without CORS taints
 * the canvas instead; then we load our own CORS copy of the same CDN file (`crossorigin`), seek
 * it to the same moment and draw that. That costs a second download of the clip, but needs no new
 * permission: `tabs.captureVisibleTab` would need `<all_urls>` ("read and change all your data on
 * all websites"), would capture Instagram's UI and our own overlays on top of the video, and only
 * works while the tab is in front.
 */

export type FrameCapture =
  | { image: string; via: 'canvas' | 'cors-copy' }
  /** No frame yet (still loading); try again on the next tick. */
  | { error: 'not-ready' }
  /** The browser won't let us read this video's pixels; stop trying for this video. */
  | { error: 'blocked' };

const COPY_TIMEOUT_MS = 6_000;

let canvas: HTMLCanvasElement | null = null;

export async function captureVideoFrame(video: HTMLVideoElement): Promise<FrameCapture> {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) {
    return { error: 'not-ready' };
  }
  const timeSec = video.currentTime;
  try {
    return { image: await drawToJpeg(video), via: 'canvas' };
  } catch (error) {
    // By name, not `instanceof DOMException`: in Firefox the error comes from the page's
    // compartment, not the content script's, and would fail the instanceof check.
    if ((error as { name?: unknown } | null)?.name !== 'SecurityError') {
      return { error: 'not-ready' };
    }
  }
  const copied = await captureViaCorsCopy(video.currentSrc || video.src, timeSec);
  return copied ? { image: copied, via: 'cors-copy' } : { error: 'blocked' };
}

/** Throws a `SecurityError` DOMException when the video taints the canvas. */
function drawToJpeg(source: HTMLVideoElement): Promise<string> {
  const scale = Math.min(1, FRAME_MAX_SIDE_PX / Math.max(source.videoWidth, source.videoHeight));
  const width = Math.max(1, Math.round(source.videoWidth * scale));
  const height = Math.max(1, Math.round(source.videoHeight * scale));
  canvas ??= document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return Promise.reject(new Error('no 2d context'));
  ctx.drawImage(source, 0, 0, width, height);
  const target = canvas;
  return new Promise((resolve, reject) => {
    // toBlob copies the pixels now and encodes off the main thread; it throws if tainted.
    target.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('empty frame'));
          return;
        }
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error ?? new Error('read failed'));
        reader.readAsDataURL(blob);
      },
      'image/jpeg',
      FRAME_JPEG_QUALITY,
    );
  });
}

async function captureViaCorsCopy(src: string, timeSec: number): Promise<string | null> {
  if (!isInstagramCdnUrl(src)) return null;
  const copy = document.createElement('video');
  copy.crossOrigin = 'anonymous';
  copy.muted = true;
  copy.preload = 'auto';
  copy.playsInline = true;
  try {
    const loaded = once(copy, 'loadeddata');
    copy.src = src;
    await loaded;
    const seeked = once(copy, 'seeked');
    copy.currentTime = Number.isFinite(copy.duration)
      ? Math.min(timeSec, Math.max(0, copy.duration - 0.1))
      : timeSec;
    await seeked;
    return await drawToJpeg(copy);
  } catch {
    return null;
  } finally {
    copy.removeAttribute('src');
    copy.load();
  }
}

function once(target: HTMLMediaElement, event: 'loadeddata' | 'seeked'): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error(`${event} timed out`)), COPY_TIMEOUT_MS);
    const onEvent = () => finish();
    const onError = () => finish(new Error('media error'));
    function finish(error?: Error) {
      clearTimeout(timer);
      target.removeEventListener(event, onEvent);
      target.removeEventListener('error', onError);
      if (error) reject(error);
      else resolve();
    }
    target.addEventListener(event, onEvent);
    target.addEventListener('error', onError);
  });
}
