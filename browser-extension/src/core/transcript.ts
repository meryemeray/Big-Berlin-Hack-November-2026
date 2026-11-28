/** The bridge reads at most this many caption characters (ml/distil-content-guard/serve_local.py). */
export const MAX_CAPTION_CHARS = 1200;
export const MAX_TRANSCRIPT_CHARS = 600;

/**
 * The model reads caption + alt text only, so a video's spoken words go into the caption.
 * Long captions are shortened so the transcript always fits in what the bridge reads.
 */
export function captionWithTranscript(caption: string, transcript: string): string {
  const spokenText = transcript.trim();
  if (!spokenText) return caption;
  const spoken = `\n\nSpoken in the video: ${spokenText.slice(0, MAX_TRANSCRIPT_CHARS)}`;
  return caption.slice(0, Math.max(0, MAX_CAPTION_CHARS - spoken.length)).trimEnd() + spoken;
}
