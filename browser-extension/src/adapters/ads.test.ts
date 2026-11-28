import { describe, expect, it } from 'vitest';
import { isAdLabel } from './ads';

describe('isAdLabel', () => {
  it.each([
    'Anzeige',
    'Sponsored',
    ' Gesponsert ',
    'PROMOTED',
    'Sponsorisé',
    'Promoted by Acme GmbH',
    'Gesponsert • Präsentiert von Acme', // LinkedIn, live
    'Anzeige | Marke', // German creator disclosure
  ])('recognises %s', (label) => {
    expect(isAdLabel(label)).toBe(true);
  });

  it.each([
    '',
    'Ad', // too short and ambiguous to trust on its own
    'Keine Anzeige, ich liebe dieses Produkt',
    'sponsored by nobody, just my opinion',
    'Anzeigen',
    'Promoted to senior engineer!',
    'Großartig • neues Projekt', // separator, but not an ad label
    `Anzeige | ${'sehr lange Bildunterschrift '.repeat(3)}`, // too long to be a label
  ])('ignores %s', (text) => {
    expect(isAdLabel(text)).toBe(false);
  });
});
