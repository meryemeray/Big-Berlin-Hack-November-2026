/**
 * The "this is an ad" label Instagram and LinkedIn put on sponsored posts, in the
 * languages they ship. Matched against a short piece of text as a whole (optionally
 * followed by "• advertiser"), never as a substring, so a caption that merely mentions
 * "Anzeige" or "sponsored" doesn't count.
 * Observed live (Nov 2026, German UI): "Anzeige" on both sites, and "Gesponsert • …" on LinkedIn.
 */
const AD_LABELS = new Set([
  'sponsored',
  'promoted',
  'anzeige',
  'gesponsert',
  'werbung',
  'sponsorisé',
  'publicité',
  'patrocinado',
  'publicidad',
  'promocionado',
  'sponsorizzato',
  'pubblicità',
  'gesponsord',
  'advertentie',
  'gepromoot',
  'sponsorowane',
]);

/** LinkedIn sometimes names the advertiser: "Promoted by Acme". */
const PROMOTED_BY = /^(promoted by|gesponsert von|anzeige von)\s/;

/** "Gesponsert • Präsentiert von Acme", "Anzeige | Marke": label, separator, details. */
const LABEL_WITH_DETAILS = /^(\p{L}+)\s*[•·|]/u;

/** Labels are a few words; anything longer is post text. */
const MAX_LABEL_LENGTH = 60;

export function isAdLabel(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  if (!normalized || normalized.length > MAX_LABEL_LENGTH) return false;
  if (AD_LABELS.has(normalized) || PROMOTED_BY.test(normalized)) return true;
  const first = LABEL_WITH_DETAILS.exec(normalized)?.[1];
  return first !== undefined && AD_LABELS.has(first);
}

/** Bound DOM scan to the top header region so comments mentioning "Sponsored" don't false-flag. */
const MAX_AD_SCAN_NODES = 40;

/**
 * True if any short text near the top of `root` is an ad label. Reads text nodes rather than leaf
 * elements: LinkedIn puts "Gesponsert • …" in a span that also holds other elements.
 */
export function hasAdLabel(root: Node): boolean {
  const walker = root.ownerDocument?.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  if (!walker) return false;
  let scanned = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue;
    if (!text || !text.trim()) continue;
    if (text.length <= MAX_LABEL_LENGTH && isAdLabel(text)) return true;
    if (++scanned >= MAX_AD_SCAN_NODES) break;
  }
  return false;
}
