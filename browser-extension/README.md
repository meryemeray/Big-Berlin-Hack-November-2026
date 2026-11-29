# Sift browser extension

Manifest V3 Chrome & Firefox extension (built with [WXT](https://wxt.dev)) that scores and shields posts on **Instagram (posts + reels)** and **LinkedIn (posts)** behind a frosted Shadow DOM overlay showing a **Nutri-Score (A–E)** badge, category tags, and reason.

> **Live local AI + automatic demo fallback:** When the local Sift bridge (`http://127.0.0.1:8787`) is running, the background service worker classifies every post privately on-device (plus optional Reel speech-to-text on `http://127.0.0.1:8788`), syncing live with your Desktop App filters and 2FA lock / strict mode. When the local bridge is offline, the extension falls back to demo mode (blurring every 3rd post with `MOCK_VERDICT`) so mock-feed tests and previews still work out of the box.

## Quick start

```bash
nvm use            # Node 24
npm install
npm run dev        # builds dist/chrome-mv3-dev and rebuilds on every save
```

Chrome (137+) no longer lets tools load extensions automatically, so load it once by hand:
open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select
`dist/chrome-mv3-dev`. Keep `npm run dev` running and the extension reloads itself on save
(reload the Instagram / LinkedIn tab to pick up content-script changes). Your normal Chrome
profile keeps your Instagram / LinkedIn logins.

The dev build gets its content scripts from the dev server, so it does nothing on the sites
while `npm run dev` isn't running. It reconnects by itself once the server is back (no need
to reload the extension).

**WXT patch:** `patches/wxt+0.21.5.patch` (applied by `npm install`) fixes two dev-only WXT
bugs: the dev server crashing when the config and entrypoints change at the same moment
(e.g. a `git switch`), and the dev extension never reconnecting after the server restarts.
`npm run test:dev-reload` checks the reconnect. Drop the patch once WXT fixes both upstream.

For a production build, run `npm run build` and load `dist/chrome-mv3` instead. Load only
one of the two at a time.

## Usage

- Scroll Instagram (feed or Reels) or the LinkedIn feed. With the local bridge (`127.0.0.1:8787`) running, every post is scored privately on-device by `LFM2.5-350M v7` and shielded according to your Digital Diet rules (in offline demo fallback without the bridge, every 3rd item is blocked for UI testing): its
  image/video is fully obscured, while the post's structure (author, avatar, text lines,
  like/comment row) stays visible as soft outlines.
- There is no card window: the text sits directly on the blurred content, and the blocked
  area itself acts as frosted glass with a faint light that follows the mouse pointer.
- **Feed posts** (Instagram feed, LinkedIn) collapse to a short 230px strip, so blocked
  posts take little space.
- **Reels** keep their size; the frosted pane is fitted to the video with rounded corners.
- **Reel frames** (Instagram, live mode): while a video plays, the extension grabs the frame on
  screen about a second in, then at 15 s, 30 s, 45 s… (8 frames at most), and the local bridge
  reads the text burned into each one (`POST /classify/frame`, local RapidOCR). A frame can only
  make the verdict worse: if it does, the Reel is blocked where it is playing. Only when the
  bridge reports `frameAnalysis: true` in `/health`, i.e. RapidOCR is installed.
- Everything follows the site's theme (light or dark).
- Nothing behind the blur can be clicked or tabbed to (links, likes, the video); the reveal
  button is the only way in. Controls outside the blocked item, like Instagram's
  next/previous reel buttons, keep working.
- **Show post anyway** expands and reveals it, and it stays revealed even if the site
  re-renders it.
- **Blur or Destroy:** the toolbar popup has a switch for what happens to flagged items.
  _Blur_ (default) is everything above. _Destroy_ removes flagged posts and reels from the
  feed entirely, so you never see them. The choice is saved and applies to open tabs
  immediately.
- **Block ads** (popup switch, on by default): sponsored posts and reels on Instagram and
  LinkedIn are blocked as "Ad blocked" (no health score), or removed in Destroy mode,
  without asking the model. Detected from each site's own ad markers: Instagram's
  Facebook ad-redirect links and Instagram's feed data, LinkedIn's "Sponsored Content"
  icon, and short "Anzeige" / "Sponsored" / "Gesponsert • …" labels in several languages
  (`src/adapters/ads.ts`). Another ad blocker that already hides ads takes precedence.
- The popup also shows how many items were seen and blocked (or removed) on the current
  tab, and how many of them were ads.

## Scripts

| Script                    | What it does                                                  |
| ------------------------- | ------------------------------------------------------------- |
| `npm run dev`             | Dev mode with auto-reload (Chrome). `dev:firefox` for Firefox |
| `npm run build`           | Production build to `dist/chrome-mv3`                         |
| `npm run zip`             | Store-ready zip                                               |
| `npm run typecheck`       | `tsc` for extension code and e2e tests                        |
| `npm run lint`            | ESLint (typescript-eslint + Prettier compat)                  |
| `npm run format`          | Prettier                                                      |
| `npm test`                | Vitest unit tests (`src/**/*.test.ts`)                        |
| `npm run test:e2e`        | Builds, then runs Playwright against mock feeds               |
| `npm run test:live`       | Builds, then checks the **real** Instagram / LinkedIn feeds   |
| `npm run test:dev-reload` | Dev build reconnects to a dev server started after it         |
| `npm run check`           | Everything except `test:live`, what CI should run             |

E2E needs Playwright's Chromium once: `npx playwright install chromium`.

### Testing on the real sites

`npm run test:live` opens Playwright's Chromium with the extension (in mock/offline bridge mode), visits the Instagram
feed, Instagram Reels and the LinkedIn feed, scrolls, and checks that feed items are detected and
blocked/blurred cleanly (every 3rd item in offline mock mode). Screenshots land in `test-results/live/`.

- It uses its own browser profile in `.auth/live-profile` (gitignored). **The first run
  waits up to 5 minutes for you to log in** to each site in the window it opens; later
  runs reuse that session.
- It only scrolls and reads DOM attributes; it never clicks, likes or posts.
- Use a test account if you can. Automation on real accounts can trip the sites' bot checks.
- If it reports "feed items detected … 0", a site changed its markup: open the page in
  Chrome DevTools and update the selectors in `src/adapters/`.

Every counted item gets `data-nutriguard-seq="N"` (and `data-nutriguard="blocked"` when
blocked), so you can also check by hand in DevTools:
`document.querySelectorAll('[data-nutriguard-seq]')`.

## Layout

```text
src/
├── entrypoints/
│   ├── background.ts          # MV3 service worker: loopback proxy to :8787 SLM bridge & :8788 STT
│   ├── feed.content/          # content script: wires adapter + FeedGuard, answers the popup
│   ├── instagram-tap.content.ts # MAIN-world preload tap reading Instagram GraphQL feed payloads
│   └── popup/                 # toolbar popup (vanilla TS, respects Desktop App strict/locked state)
├── adapters/                  # Instagram (feed + Reels + preload parser), LinkedIn & ad detection
├── guard/                     # FeedGuard: SPA-safe observer, live SLM / demo mode, overlay lifecycle
├── overlay/                   # Shadow-DOM UI: zero-innerHTML blocked card with Nutri-Score A–E
├── styles/tokens.css          # shared design tokens (colors, type, radii, shadows)
└── core/                      # pure logic + types (policy, classifier, rules, strict-mode, messages)
e2e/                           # Playwright tests with mock Instagram / LinkedIn pages
e2e/live/                      # Playwright checks against the real sites (npm run test:live)
```

### Adding a platform

1. Create `src/adapters/<platform>.ts` implementing `FeedAdapter`. Prefer semantic selectors
   (roles, `componentkey` / `data-*` attributes, test ids, hrefs) over hashed class names.
2. Register it in `src/adapters/index.ts`.
3. Add the host to `matches` in `src/entrypoints/feed.content/index.ts`.
4. Add a mock page in `e2e/mock-feeds.ts` and a spec, plus an entry in `e2e/live/live.spec.ts`.

## Design notes

- **Minimal permissions.** Only `storage` (for Blur/Destroy and Block Ads settings in
  `browser.storage.local`) plus loopback-only `host_permissions` (`http://127.0.0.1:8787/*`
  and `http://127.0.0.1:8788/*`) so the background SW can reach the local SLM bridge and
  optional Reel STT server with zero cloud egress. The popup talks to our own content script
  via `tabs.sendMessage`, which needs no permission.
- **Reel frames without new permissions.** Instagram plays Reels from `blob:` Media Source
  streams, which a content-script canvas can read. A CDN video that taints the canvas is
  re-loaded as a `crossorigin` copy from the same Instagram CDN and seeked to the same moment.
  `tabs.captureVisibleTab` was ruled out: it needs `<all_urls>`, captures the page UI and our
  overlays on top of the video, and only works on the visible tab. Frames are ~5–30 KB JPEGs
  (768 px long side), go only to `127.0.0.1:8787`, and are never stored or logged.
- **Zero-HTML sinks.** ESLint bans `innerHTML`, `outerHTML`, and `insertAdjacentHTML` across
  `src/**`; all scraped text and model reasons render strictly via Text nodes (`overlay/h.ts`).
- **Destroy mode.** FeedGuard sets `data-nutriguard-mode` on `<html>` before its first scan
  (so nothing flashes) and the stylesheet hides blocked posts with `display: none` in
  destroy mode. Blocked posts stay in the DOM (paused, counted), so switching back to blur
  shows them again, collapsed, without re-counting the feed.
- **Isolated UI.** Overlays live in shadow roots, so site CSS can't break them and ours
  can't leak. All scraped text is inserted as text nodes, never as HTML.
- **One look everywhere.** The card and popup read their colors and type from
  `src/styles/tokens.css`: a neutral, system-like palette with light and dark sets. The card
  picks its theme from the page's actual background (`src/overlay/theme.ts`), so it follows
  Instagram's / LinkedIn's own dark mode; the popup follows `prefers-color-scheme`. Change
  a token there, not in component CSS.
- **Glass surface, two layouts** (`src/overlay/blocked-card.ts`). No card in either: text
  sits on the blocked area, which shows a faint, wide light under the pointer and a 3px
  text parallax (no edge highlight, no tilt). `strip` (feed posts): compact text
  arrangement on the collapsed post. `reel`: the overlay is fitted to the video box with
  18px rounded corners and a frosted `backdrop-filter`; the blurred video is clipped to the
  same radius. Pointer tracking listens on the post, since the overlay itself doesn't take
  events. Motion is disabled under `prefers-reduced-motion`.
- **Compact posts** (`src/guard/compact.ts`). A `data-nutriguard-compact` attribute clamps
  the post to 230px (with a soft fade at the bottom) via the content-script stylesheet, so
  the clamp survives React re-renders. Collapse/expand animate from the real height.
- **Blurred means untouchable.** FeedGuard sets `inert` on every blur target (no clicks, no
  keyboard focus, hidden from screen readers; `pointer-events: none` as a CSS fallback) and
  removes only the `inert` it added on reveal. The glass surface catches presses over the
  blocked area and stops them bubbling to the post's own handlers, while wheel scrolling
  and the hover light pass through. The overlay host stays `pointer-events: none`, so it
  never covers anything outside the blocked item (e.g. beside a reel).
- **Two blur levels.** `data-nutriguard-blur` softens the post's structure to outlines
  (6px, desaturated); `data-nutriguard-media` fully obscures content-sized images/videos
  (36px, clipped to their box). Avatars and icons are too small to count as media.
- **SPA-safe.** A `MutationObserver` plus a capture-phase scroll listener (LinkedIn scrolls
  an inner `<main>`, not the window) pick up new and lazily-grown items. Posts get a stable
  key (Instagram permalink, LinkedIn `componentkey`), so a post the site unmounts and
  re-mounts keeps its decision instead of being recounted. Blocked media is paused.
- **Blur through `display: contents`.** LinkedIn wraps card content in `display: contents`
  divs, which ignore `filter`. FeedGuard marks the first descendants that actually render
  (`data-nutriguard-blur`) and the stylesheet blurs those.
- **Placeholders are skipped.** Items under 80px tall (empty `<article>`s, lazy slots,
  "Start a post") aren't counted until they render real content.
- **Selectors verified on the live sites (Nov 28, 2026).** Instagram: `<article>` in the
  feed, `<video>` containers on Reels. LinkedIn: `[role="listitem"][componentkey^="update-card"]`
  (the old `data-urn` markup is kept as a fallback). Re-run `npm run test:live` before a demo.
