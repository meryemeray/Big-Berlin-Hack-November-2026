// Test helper: collects the videos in your Instagram feed (caption + audio link) for try_feed.py.
// Stand-in for the extension's preload tap until it's wired in; nothing is sent anywhere.
//
// 1. Open instagram.com (home feed or /reels/), open DevTools → Console, paste this file, Enter.
// 2. Scroll a bit: new posts are picked up as Instagram loads them.
// 3. Run  copy(nutriguardPosts())  and paste the clipboard into a file, e.g. posts.json.
(() => {
  const posts = (window.__nutriguardPosts ??= new Map());

  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const decodeXml = (s) =>
    s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/gi, (_, dec, hex, name) =>
      dec ? String.fromCodePoint(+dec) : hex ? String.fromCodePoint(parseInt(hex, 16)) : ENTITIES[name.toLowerCase()],
    );
  const isInstagramCdn = (url) => {
    try {
      const { protocol, hostname } = new URL(url);
      return protocol === 'https:' && /(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(hostname);
    } catch {
      return false;
    }
  };
  // Same rule as audioUrlFromDash in browser-extension/src/adapters/instagram-preload/parse.ts
  const audioUrlFromDash = (manifest) => {
    for (const [, attrs, body] of manifest.matchAll(/<AdaptationSet\b([^>]*)>([\s\S]*?)<\/AdaptationSet>/g)) {
      if (!/contentType="audio"/.test(attrs) && !/mimeType="audio\//.test(attrs + body)) continue;
      const raw = /<BaseURL>([^<]+)<\/BaseURL>/.exec(body)?.[1];
      const url = raw ? decodeXml(raw.trim()) : '';
      if (isInstagramCdn(url)) return url;
    }
    return null;
  };

  const collect = (root) => {
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (!node || typeof node !== 'object') continue;
      if (typeof node.code === 'string' && typeof node.video_dash_manifest === 'string' && !posts.has(node.code)) {
        const audioUrl = audioUrlFromDash(node.video_dash_manifest);
        if (audioUrl) {
          posts.set(node.code, {
            code: node.code,
            author: node.user?.username ?? '',
            caption: (node.caption?.text ?? '').slice(0, 2200),
            audioUrl,
          });
        }
      }
      for (const key in node) stack.push(node[key]);
    }
  };
  const collectText = (text) => {
    if (typeof text !== 'string' || !text.includes('video_dash_manifest')) return;
    const body = text.replace(/^for \(;;\);/, '');
    try {
      return collect(JSON.parse(body));
    } catch {
      // Some responses hold one JSON document per line.
    }
    for (const line of body.split('\n')) {
      try {
        collect(JSON.parse(line));
      } catch {
        // not JSON
      }
    }
  };

  // Posts already on the page
  for (const script of document.querySelectorAll('script[type="application/json"]')) collectText(script.textContent);

  // Posts Instagram loads while you scroll
  if (!window.__nutriguardHooked) {
    window.__nutriguardHooked = true;
    const open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (...args) {
      this.addEventListener('load', () => {
        if (this.responseType === '' || this.responseType === 'text') collectText(this.responseText);
      });
      return open.apply(this, args);
    };
    const fetch = window.fetch;
    window.fetch = async function (...args) {
      const response = await fetch.apply(this, args);
      const url = String(args[0]?.url ?? args[0]);
      if (/\/graphql|\/api\//.test(url)) response.clone().text().then(collectText, () => {});
      return response;
    };
  }

  window.nutriguardPosts = () => JSON.stringify([...posts.values()], null, 2);
  return `${posts.size} videos so far. Scroll for more, then run: copy(nutriguardPosts())`;
})();
