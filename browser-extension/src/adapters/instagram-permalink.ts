/** Instagram post identity from permalinks, shared by the DOM adapter and the preload index. */

const PERMALINK_PATH_RE = /^(?:\/[A-Za-z0-9._]{1,30})?\/(p|reels?)\/([A-Za-z0-9_-]{1,64})\/?$/;

/**
 * The post's identity, `/p/<shortcode>` or `/reel/<shortcode>`, from a permalink on instagram.com.
 * Links to other hosts (`https://evil.example/p/abc/`) never count, so a crafted link cannot take
 * over another post's identity and inherit its cached verdict. "/user/p/abc/?img_index=1" and
 * "/p/abc/" give the same key.
 */
export function instagramPermalinkKey(
  href: string | null | undefined,
  base: string,
): string | null {
  if (!href) return null;
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || (host !== 'instagram.com' && host !== 'www.instagram.com')) {
    return null;
  }
  const match = PERMALINK_PATH_RE.exec(url.pathname);
  if (!match) return null;
  return `/${match[1] === 'p' ? 'p' : 'reel'}/${match[2]}`;
}

/**
 * The post's permalink candidates, own permalink first: Instagram wraps the post's timestamp in
 * it, while a caption can link to other posts or look-alike sites.
 */
export function permalinkCandidates(post: ParentNode): HTMLAnchorElement[] {
  const links = [
    ...post.querySelectorAll<HTMLAnchorElement>(
      'a[href*="/p/"], a[href*="/reel/"], a[href*="/reels/"]',
    ),
  ];
  return [
    ...links.filter((a) => a.querySelector('time')),
    ...links.filter((a) => !a.querySelector('time')),
  ];
}
