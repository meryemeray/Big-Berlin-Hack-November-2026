# Instagram preload tap

Reads Instagram's feed data **before posts appear on screen** and turns each post into a
`PostSignal`, the text-only input for the local model. The extension can classify a post
seconds ahead and apply the verdict the moment the post appears, so there's no blur flash
while waiting for the model.

Everything stays on the device. The tap only reads what Instagram already sent to the page.
It never changes, blocks or delays a request.

## How Instagram loads the feed (measured Nov 28, 2026)

| Step               | What happens                                                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Page load          | First **4 posts** are embedded in the HTML as `<script type="application/json" data-sjs>` blocks. No post markup is sent; Instagram's JS draws the posts from this data. |
| Shortly after load | Next **10 posts** are fetched with `POST /graphql/query` (`PolarisFeedRootPaginationCachedQuery`), without any scrolling.                                                |
| While scrolling    | Each further page of 10 is requested before you reach the end. Instagram's server took 5–11 s per page.                                                                  |
| On screen          | Only ~8 posts exist in the page at once. Posts far off screen are removed and **rebuilt as new elements** when you scroll back.                                          |

Data arrives **1–11 s before** the post appears when scrolling normally, and only
**~0.1–0.5 s before** when you scroll faster than Instagram can load.

## Files

| File             | Runs in                                    | Purpose                                                                                                                 |
| ---------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `network-tap.ts` | page (`"world": "MAIN"`, `document_start`) | Reads the inline HTML blocks and `/graphql/query` responses (XHR, fetch as fallback), sends posts to the content script |
| `client.ts`      | extension content script                   | `subscribePreloadedPosts()` receives posts; `PreloadIndex` finds the post for a feed `<article>`                        |
| `parse.ts`       | both                                       | Instagram JSON → `PreloadedPost` (pure functions)                                                                       |
| `types.ts`       | both                                       | `PostSignal`, `PreloadedPost`                                                                                           |
| `events.ts`      | both                                       | Names of the two DOM events between page and content script                                                             |

No Chrome APIs are used, so the module works with any build setup.

## Wiring it into the extension

`manifest.json`: the tap must be its own bundled script running in the page's world.
Both scripts run at `document_start`.

```json
"content_scripts": [
  {
    "matches": ["https://www.instagram.com/*"],
    "js": ["dist/instagram-preload-tap.js"],
    "run_at": "document_start",
    "world": "MAIN"
  },
  {
    "matches": ["https://www.instagram.com/*"],
    "js": ["dist/content.js"],
    "run_at": "document_start"
  }
]
```

Bundle `network-tap.ts` as the entry point of `dist/instagram-preload-tap.js`. Then, in the
content script:

```ts
import { PreloadIndex, subscribePreloadedPosts } from '../adapters/instagram-preload/client';

const index = new PreloadIndex();
const verdicts = new Map<string, LocalVerdict>(); // keyed by post id, never by element

subscribePreloadedPosts((posts) => {
  for (const post of posts) {
    index.add(post);
    // Classify now, before the post is on screen. Route the request through the
    // service worker, not this content script (see "Things to know").
    chrome.runtime
      .sendMessage({ type: 'classify', post: post.signal })
      .then((verdict) => verdicts.set(post.signal.id, verdict));
  }
});

// When a feed <article> appears (MutationObserver):
const id = index.idForArticle(article);
const verdict = id ? verdicts.get(id) : undefined;
// verdict ready → apply it right away; not ready → keep the pre-blur until it arrives.
```

`idForArticle` uses the post's `/p/<code>` link, and the image file names for ads (ads have
no `/p/` link). Call it again on every new `<article>`, including rebuilt ones.

## What the model receives

One `PostSignal` per post (example with made-up data):

```json
{
  "id": "C0dEx4mPl3",
  "site": "instagram.com",
  "author": "quick.profits.daily",
  "caption": "Turn €250 into €5,000 in 7 days 🚀 DM me START #crypto #passiveincome",
  "altText": "Photo by quick.profits.daily on November 27, 2026. May be an image of text.",
  "isSponsored": false,
  "isAd": false,
  "isPaidPartnership": false,
  "isSuggested": true,
  "mediaType": "photo",
  "hashtags": ["#crypto", "#passiveincome"]
}
```

Ads also carry `adLinkText` (e.g. `"Sign up"`, `"Learn more"`), and Reels carry `audioTitle`.

**For the training data (WP 1):** make the examples look like this.

- `altText` holds only object labels such as _"May be an image of text."_ — **never the text
  written inside the image**. In 18 descriptions checked, none contained it.
- Reels have **no `altText`**, and some posts have **no caption** either (2 of 15 seen), so
  `author`, `hashtags` and `audioTitle` may be all there is.
- Instagram labels ads **"Ad"**, not "Sponsored"; `isAd` covers that.

## Media for image reading and speech recognition

Each `PreloadedPost` also has `media`: one entry per image or video, one per carousel slide.

| Field                        | What it is                                                                                                   | Measured             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------- |
| `imageUrl` (+ width, height) | The image, or a video's cover frame, at the smallest size ≥ 640 px wide (`IMAGE_TARGET_WIDTH` in `parse.ts`) | 29–100 KB            |
| `audioUrl`                   | Videos: **audio-only track** (AAC in MP4) — the input for speech recognition                                 | 46–119 KB for 6–13 s |
| `videoUrl`                   | Videos: full MP4 with sound, for when there's no audio-only track                                            | —                    |
| `durationSec`, `hasAudio`    | Video length; `false` when Instagram marks it silent (skip transcription)                                    | —                    |

The links are signed Instagram CDN URLs: they stay valid for days and **need no login
cookies**, so the local model server can download them itself. The extension only has to send
the links. Only `https` links on `*.cdninstagram.com` / `*.fbcdn.net` are passed on. **Have
the server check that again before downloading**, so nothing can make it fetch other addresses.

Suggested flow on the local server: download `audioUrl` → `ffmpeg -i audio.mp4 -t 15 -ac 1 -ar 16000 audio.wav`
→ speech-to-text (e.g. Whisper) → add the transcript (and any text read from `imageUrl`) to the
post's text → classify with the same Distil model. Transcribing only the first ~15 s keeps it
fast; most Reels and ads make their point early.

**Timing:** Instagram only preloads the next 10 posts, so media labeling has about 1–11 s per
batch of 10 (less when scrolling fast). Classify from the text right away, and treat media
labels as an upgrade that may arrive after the post is already on screen.

## Things to know

- **Call the local model from the service worker.** From a content script, requests from
  instagram.com to `127.0.0.1` will likely hit Chrome's local-network restrictions. The
  service worker with `host_permissions` for `http://127.0.0.1:8787/*` doesn't.
- **Keep the pre-blur as a fallback.** When the user scrolls faster than Instagram loads,
  a post can appear ~0.1 s after its data, before a verdict is back.
- **Other pages aren't covered.** Single-post pages, profiles, Explore and the Reels tab use
  different queries. There, `idForArticle` still returns the code from the link but no data
  is preloaded, so read the text from the page instead.
- **Instagram renames things.** If posts stop arriving, check that responses still contain
  `xdt_api__v1__feed__timeline__connection` (`FEED_KEY` in `parse.ts`) and that edges still
  look like the comment at the top of `parse.ts`.

## Tests

Parser tests on synthetic data run as part of the `browser-extension` Vitest suite:

```bash
cd browser-extension && npm test
```

Checked live on a logged-in feed (Nov 28, 2026), with the tap added to an already-loaded
page: 19 posts preloaded, and all 21 posts that appeared were matched to their data,
including 3 ads and 6 posts rebuilt after scrolling back up. Media links from the first
4 posts (5 carousel images, 1 video ad, 2 Reels) all downloaded without cookies, and each audio
track decoded to 16 kHz audio of the expected length. Loading it as a real extension at
`document_start` hasn't been tested yet.
