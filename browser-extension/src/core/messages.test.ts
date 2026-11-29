import { describe, expect, it } from 'vitest';
import { isBackgroundRequest, MAX_FRAME_DATA_URL_CHARS } from './messages';
import type { PostSignal } from './types';

const signal: PostSignal = {
  platform: 'instagram',
  kind: 'reel',
  author: '@someone',
  caption: 'new reel',
  altText: [],
};
const image = `data:image/jpeg;base64,${'A'.repeat(400)}`;

describe('isBackgroundRequest: slm:frame', () => {
  it('accepts a JPEG frame of a valid post', () => {
    expect(isBackgroundRequest({ type: 'slm:frame', signal, frame: { timeSec: 15, image } })).toBe(
      true,
    );
  });

  it('rejects frames that are not small JPEG data URLs', () => {
    const bad = [
      { timeSec: 15, image: 'https://scontent.cdninstagram.com/v/frame.jpg' },
      { timeSec: 15, image: 'data:image/svg+xml;base64,PHN2Zz4=' },
      { timeSec: 15, image: 'data:image/jpeg;base64,' },
      { timeSec: 15, image: `data:image/jpeg;base64,${'A'.repeat(MAX_FRAME_DATA_URL_CHARS)}` },
      { timeSec: -1, image },
      { timeSec: NaN, image },
      { timeSec: '15', image },
      { timeSec: 15 },
      null,
    ];
    for (const frame of bad) {
      expect(isBackgroundRequest({ type: 'slm:frame', signal, frame })).toBe(false);
    }
  });

  it('rejects a frame without a valid post signal', () => {
    const frame = { timeSec: 15, image };
    expect(isBackgroundRequest({ type: 'slm:frame', frame })).toBe(false);
    expect(
      isBackgroundRequest({ type: 'slm:frame', signal: { ...signal, platform: 'tiktok' }, frame }),
    ).toBe(false);
  });
});
