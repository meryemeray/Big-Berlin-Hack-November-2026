import { describe, expect, it } from 'vitest';
import { instagramPermalinkKey } from './instagram-permalink';

const BASE = 'https://www.instagram.com/';

describe('instagramPermalinkKey', () => {
  it('normalizes the post’s own permalinks to one key', () => {
    expect(instagramPermalinkKey('/p/DgF3bRFRcQW/', BASE)).toBe('/p/DgF3bRFRcQW');
    expect(instagramPermalinkKey('/jane.doe/p/DgF3bRFRcQW/?img_index=1', BASE)).toBe(
      '/p/DgF3bRFRcQW',
    );
    expect(instagramPermalinkKey('https://instagram.com/reels/abc123/', BASE)).toBe('/reel/abc123');
    expect(instagramPermalinkKey('/reel/abc123', BASE)).toBe('/reel/abc123');
  });

  it('ignores look-alike hosts and non-permalink paths', () => {
    for (const href of [
      null,
      'https://evil.example/p/DgF3bRFRcQW/',
      'https://instagram.com.evil.example/p/DgF3bRFRcQW/',
      'http://www.instagram.com/p/DgF3bRFRcQW/',
      'https://l.instagram.com/?u=https://evil.example/p/x/',
      '/explore/tags/p/',
      '/p/DgF3bRFRcQW/liked_by/',
    ]) {
      expect(instagramPermalinkKey(href, BASE), String(href)).toBeNull();
    }
  });
});
