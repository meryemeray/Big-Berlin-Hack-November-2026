# NutriGuard browser extension

Manifest V3 Chrome extension (built with [WXT](https://wxt.dev)) that blurs posts on
**Instagram (posts + reels)** and **LinkedIn (posts)** and shows a "Content blocked" card
with a health meter and a reason.

> Current state (demo mode): **every 3rd post or reel** is blocked automatically
> (`src/core/policy.ts`), and every blocked item shows the **same mocked verdict**
> (`MOCK_VERDICT` in `src/core/classifier.ts`). Wiring in the local SLM bridge
> (`http://127.0.0.1:8787/classify`, see `MASTER_PLAN.md`) means swapping the classifier
> and letting its `action` decide instead of the every-3rd policy.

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

For a production build, run `npm run build` and load `dist/chrome-mv3` instead. Load only
one of the two at a time.

## Usage

- Scroll Instagram (feed or Reels) or the LinkedIn feed. Every 3rd item gets a liquid-glass
  "Content blocked" card: its image/video is fully obscured, while the post's structure
  (author, avatar, text lines, like/comment row) stays visible as soft outlines.
- The card follows the site's theme (light or dark) and reacts to the mouse pointer.
- The site's own buttons keep working while an item is blocked (e.g. Reels like, mute,
  next); only the card itself takes clicks.
- **Show post anyway** reveals it, and it stays revealed even if the site re-renders it.
- The toolbar popup shows how many items were seen and blocked on the current tab.

## Scripts

| Script              | What it does                                                  |
| ------------------- | ------------------------------------------------------------- |
| `npm run dev`       | Dev mode with auto-reload (Chrome). `dev:firefox` for Firefox |
| `npm run build`     | Production build to `dist/chrome-mv3`                         |
| `npm run zip`       | Store-ready zip                                               |
| `npm run typecheck` | `tsc` for extension code and e2e tests                        |
| `npm run lint`      | ESLint (typescript-eslint + Prettier compat)                  |
| `npm run format`    | Prettier                                                      |
| `npm test`          | Vitest unit tests (`src/**/*.test.ts`)                        |
| `npm run test:e2e`  | Builds, then runs Playwright against mock feeds               |
| `npm run test:live` | Builds, then checks the **real** Instagram / LinkedIn feeds   |
| `npm run check`     | Everything except `test:live`, what CI should run             |

E2E needs Playwright's Chromium once: `npx playwright install chromium`.

### Testing on the real sites

`npm run test:live` opens Playwright's Chromium with the extension, visits the Instagram
feed, Instagram Reels and the LinkedIn feed, scrolls, and checks that exactly every 3rd item
is blocked, blurred and carries the card. Screenshots land in `test-results/live/`.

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
│   ├── feed.content/   # content script: wires adapter + guard, answers the popup
│   └── popup/          # toolbar popup (vanilla TS)
├── adapters/           # one file per platform: find posts, stable keys, scrape text
├── guard/              # FeedGuard: counts items, blocks every Nth, keeps overlays alive
├── overlay/            # Shadow-DOM UI: the blocked card
├── styles/tokens.css   # shared design tokens (colors, type, radii, shadows)
└── core/               # pure logic + types (policy, classifier, rules, messages)
e2e/                    # Playwright tests with mock Instagram / LinkedIn pages
e2e/live/               # Playwright checks against the real sites (npm run test:live)
```

### Adding a platform

1. Create `src/adapters/<platform>.ts` implementing `FeedAdapter`. Prefer semantic selectors
   (roles, `componentkey` / `data-*` attributes, test ids, hrefs) over hashed class names.
2. Register it in `src/adapters/index.ts`.
3. Add the host to `matches` in `src/entrypoints/feed.content/index.ts`.
4. Add a mock page in `e2e/mock-feeds.ts` and a spec, plus an entry in `e2e/live/live.spec.ts`.

## Design notes

- **No permissions.** The popup only talks to our own content script via
  `tabs.sendMessage`.
- **Isolated UI.** Overlays live in shadow roots, so site CSS can't break them and ours
  can't leak. All scraped text is inserted as text nodes, never as HTML.
- **One look everywhere.** The card and popup read their colors and type from
  `src/styles/tokens.css`: a neutral, system-like palette with light and dark sets. The card
  picks its theme from the page's actual background (`src/overlay/theme.ts`), so it follows
  Instagram's / LinkedIn's own dark mode; the popup follows `prefers-color-scheme`. Change
  a token there, not in component CSS.
- **Liquid glass.** The card is `backdrop-filter` glass with a static sheen; on hover a
  specular highlight and a rim light follow the pointer and the card tilts slightly
  (disabled under `prefers-reduced-motion`).
- **Never in the way.** The overlay host is `pointer-events: none`; only the card takes
  events, and blurred content keeps its pointer events, so the site stays usable.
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
