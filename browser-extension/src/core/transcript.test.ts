import { describe, expect, it } from 'vitest';
import { captionWithTranscript, MAX_CAPTION_CHARS } from './transcript';

describe('captionWithTranscript', () => {
  it('keeps the caption unchanged without speech', () => {
    expect(captionWithTranscript('#fyp', '')).toBe('#fyp');
    expect(captionWithTranscript('#fyp', '   ')).toBe('#fyp');
  });

  it('appends what is said in the video', () => {
    expect(captionWithTranscript('New drop', 'DM me now for guaranteed returns')).toBe(
      'New drop\n\nSpoken in the video: DM me now for guaranteed returns',
    );
  });

  it('shortens long captions so the transcript still fits', () => {
    const result = captionWithTranscript('#tag '.repeat(400), 'guaranteed returns');
    expect(result.length).toBeLessThanOrEqual(MAX_CAPTION_CHARS);
    expect(result.endsWith('Spoken in the video: guaranteed returns')).toBe(true);
  });
});
