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
      linkedinPostOrigin('Jane Doe • 1st', ['Jane Doe', '• 1st', 'Product designer', '2h'], false),
    ).toEqual({ isSuggested: false, isFollowing: true });
  });

  it('reads "Suggested" as a whole text piece, as LinkedIn renders it next to the name', () => {
    // The card's text is "JaneSuggested": no word boundary, so a word search misses it.
    expect(linkedinPostOrigin('Jane • 1st', ['Jane', 'Suggested', '• 1st'], false)).toEqual({
      isSuggested: true,
      isFollowing: false,
    });
    expect(linkedinPostOrigin('Jane', ['Vorgeschlagen', 'Jane'], false).isSuggested).toBe(true);
  });

  it('never counts ads, even from a connection', () => {
    expect(linkedinPostOrigin('Acme • 1st', ['Acme • 1st'], true).isFollowing).toBe(false);
  });

  it('ignores the words inside longer text, e.g. a post that suggests something', () => {
    const origin = linkedinPostOrigin(
      'Jane • 1st',
      ['Jane • 1st', 'Suggested reading below'],
      false,
    );
    expect(origin).toEqual({ isSuggested: false, isFollowing: true });
  });
});
