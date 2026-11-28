import { describe, expect, it } from 'vitest';
import { isFirstDegree, linkedinPostOrigin } from './linkedin';

describe('isFirstDegree', () => {
  it('reads the 1st-degree label in several languages', () => {
    for (const text of [
      'Jane Doe • 1st',
      'Jane Doe • 1.',
      'Jane Doe • 1er',
      'Ana • 1.º',
      'Ana • 1°',
    ]) {
      expect(isFirstDegree(text), text).toBe(true);
    }
  });

  it('ignores other degrees, followers and names without a label', () => {
    for (const text of [
      'Jane Doe • 2nd',
      'Jane Doe • 3rd+',
      'Jane • 2.',
      'Acme • 10th',
      'Jane Doe',
      'Acme 1st Bank',
    ]) {
      expect(isFirstDegree(text), text).toBe(false);
    }
  });
});

describe('linkedinPostOrigin', () => {
  it('counts a connection’s own post as theirs', () => {
    expect(
      linkedinPostOrigin('Jane Doe • 1st', ['Jane Doe', '• 1st', 'Product designer', '2h']),
    ).toEqual({
      isAd: false,
      isSuggested: false,
      isFollowing: true,
    });
  });

  it('reads labels as whole text pieces, as LinkedIn renders them next to the name', () => {
    // The card's text is "BitwardenPromoted": no word boundary, so a word search misses it.
    expect(linkedinPostOrigin('Bitwarden', ['Bitwarden', 'Promoted']).isAd).toBe(true);
    expect(linkedinPostOrigin('Acme', ['Acme', 'Promoted by Acme Inc']).isAd).toBe(true);
    expect(linkedinPostOrigin('Acme', ['Acme', 'Gesponsert']).isAd).toBe(true);
    expect(linkedinPostOrigin('Jane • 1st', ['Suggested', 'Jane', '• 1st']).isSuggested).toBe(true);
  });

  it('never counts promoted or suggested posts, even from a connection', () => {
    expect(linkedinPostOrigin('Acme • 1st', ['Promoted', 'Acme • 1st']).isFollowing).toBe(false);
    expect(linkedinPostOrigin('Jane • 1st', ['Suggested', 'Jane • 1st']).isFollowing).toBe(false);
  });

  it('ignores the words inside longer text, e.g. a post that talks about promotions', () => {
    const origin = linkedinPostOrigin('Jane • 1st', [
      'Jane • 1st',
      'I got promoted today!',
      'Suggested reading below',
    ]);
    expect(origin).toEqual({ isAd: false, isSuggested: false, isFollowing: true });
  });
});
