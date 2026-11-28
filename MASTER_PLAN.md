# NutriLabel × NutriGuard — Master Plan

> **One-liner:** An on-device AI content pre-filter overlay for Instagram Web (scaling to every social feed & Android) paired with a live **Digital Nutrition Label & Dynamic Transparency Index** for digital products.
>
> **Event:** BIG BERLIN HACK (Nov 28–29, 2026) · **Submission Deadline:** Sun Nov 29, 14:00 CET

---

## 1. Problem & Opportunity

Every food item in Europe carries a standardized **Nutrition Label / Nutri-Score (A–E)** so people know what they are consuming before they eat it. Digital products and social feeds have the opposite:
1. **Opaque platforms (Macro problem):** 40-page Terms of Service hide data resale, AI training opt-ins, dark-pattern cancellation traps, and engagement-maximizing feeds.
2. **Manipulative feeds (Micro problem):** On platforms like Instagram, users are hit in real time with crypto/FOMO scams, rage-bait, body-image triggers, dangerous challenges, and fake countdown ads *before* their rational brain can react.
3. **The Privacy Paradox:** Sending a user's private social feed or screen content to a cloud LLM to filter it destroys privacy and adds latency and API costs.

### Our Solution — One Closed, Privacy-Preserving Loop
1. **Micro Layer (On-Device Gatekeeper — 100% Local & Offline):** A lightweight Chrome Extension intercepts Instagram Web posts *before they fully render*, classifies caption + image `alt` text + metadata locally using a **post-trained ~350M–600M Small Language Model (Distil Labs)** in `<100 ms`, and automatically applies `allow`, `warn`, `blur`, or `skip` according to the user's personal Digital Diet rules. **Raw feed content never leaves the device.**
2. **Macro Layer (Public Digital Nutrition Label & Dynamic Transparency Index):** A public web index audits *any* digital product from the outside in (using **Tavily + Gemini + ClickHouse**) to publish an **A–E Digital Nutrition Label** with verbatim policy receipts and historical drift tracking. Opt-in, strictly anonymous aggregate counts from local filters (never raw posts) make the index genuinely dynamic over time.

---

## 2. System Architecture

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                        USER DEVICE (100% PRIVATE)                          │
│                                                                            │
│  Instagram Web (instagram.com) / Any Feed / Demo Feed                      │
│       │  1. document_start pre-blur + MutationObserver (semantic DOM)      │
│       ▼                                                                    │
│  Chrome Extension (WP 2)                                                   │
│       │  2. PostSignal { author, caption, altText, isSponsored }           │
│       ▼                                                                    │
│  Local Inference Bridge (http://127.0.0.1:8787/classify) (WP 1)            │
│       │  3. Offline <100ms inference via Ollama / Distil Labs SLM          │
│       ▼                                                                    │
│  LocalVerdict { action: allow|warn|blur|skip, severity, flags, reason }    │
│       │  4. Instant DOM enforcement (unblur / pill / frosted card / skip)  │
└───────┼────────────────────────────────────────────────────────────────────┘
        │  5. Optional strictly anonymous counters only (no text/user data):
        │     { domain: "instagram.com", flag: "scam_fomo", count: 1 }
        ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                   PUBLIC MACRO TRANSPARENCY INDEX (WP 3 & WP 4)            │
│                                                                            │
│  Next.js App + Universal Label API (/api/v1/label/[domain], /api/v1/scan)  │
│    ├── Tavily: Live crawl of ToS, Privacy Policy & dark-pattern reports    │
│    ├── Google DeepMind (Gemini): 5-pillar AIA scoring + verbatim quotes    │
│    ├── ClickHouse: Time-series score drift + anonymous feed telemetry      │
│    ├── Vonage Verify v2: 2FA Strict-Mode Override Lock & Maker Claim       │
│    └── Embeddable Badge (/embed/[domain]) & Public A–E Leaderboard         │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Core Use Case: Instagram Web Pre-Filter Overlay

### User Experience Flow
1. **Zero-Flash Pre-Masking:** Injected at `document_start`, newly mounted feed `<article>` / Reel containers start softly dimmed (`blur(12px)`) for ~50–100 ms while the local model scores them — preventing harmful content from flashing before being caught.
2. **Rich Text-Only Signal Extraction (Zero Cloud Vision Needed):**
   * Targets resilient semantic landmarks (`article`, `img[alt]`, `a[href*="/p/"]`, `a[href*="/reel/"]`, Sponsored indicator) rather than brittle hashed CSS classes.
   * Leverages Instagram's auto-generated accessibility `img[alt]` descriptions (which include OCR of text embedded in memes/ads!) alongside the post caption, hashtags, and author handle.
3. **Four Graduated Enforcement Actions (User-Configurable):**
   * `allow` → Smoothly unblurs immediately (optional subtle green "High-Signal" indicator).
   * `warn` → Renders normally with a compact FDA-style Nutrition Pill (`Urgency Dark Pattern · 74%`) in the top corner.
   * `blur` → Applies a frosted overlay with the exact reason & flags + a **Reveal anyway** button (`Click to view`).
   * `skip` → Collapses dangerous/scam posts to a clean 1-line bar (`Skipped by NutriGuard: Crypto Scam / FOMO · Undo · Allowlist @author`).
4. **Macro-to-Micro Policy Routing:**
   * Extension popup displays the active site's **Macro Digital Nutrition Label** (e.g., Instagram = **Grade D**).
   * On Grade A sites (e.g., Wikipedia), local filtering stays idle; on Grade D/E engagement-optimized feeds, the guard auto-arms.
5. **Accountability / Strict Mode (Vonage 2FA):**
   * Users (or parents) can enable **Strict Mode** so loosening rules or disabling the filter requires a **Vonage Verify v2** OTP code.

---

## 4. Agreed Content Rulebook & Shared Contracts

Canonical types live in `shared/contracts.ts`.

| Rule Flag | Default Action | What It Catches |
| :--- | :--- | :--- |
| `scam_fomo` | `skip` | Crypto/trading "guaranteed return" bots, DM cash lures, phishing giveaways, fake casino glitches |
| `dangerous_harm` | `skip` | Lethal viral challenges, dangerous medical misinformation, self-harm/pro-ED, hate incitement, toxic DIY hazards |
| `outrage_bait` | `blur` | Manufactured anger clips, polarization flame-wars, unverified panic/conspiracy fearmongering |
| `body_image_pressure` | `blur` | Body-checking shames, looksmaxxing ratings, restrictive-eating glorification, insecurity-driven beauty ads |
| `dark_pattern_urgency` | `warn` | Fake countdown timers, artificial scarcity, confirmshaming, drip pricing, hidden auto-renew traps |
| *(Benign / Hard Negatives)* | `allow` | Educational finance, healthy mobility/fitness, neutral civic/policy news, transparent local ads, crisis helplines |

---

## 5. Partner Technology Alignment (6 Partners — Exceeds 4-Partner Minimum)

| Partner | Track / Side Challenge | Role in Product |
| :--- | :--- | :--- |
| **Distil Labs** | **Primary Track (€2,500 — Going Offline)** | Post-trains `Qwen3-0.6B` (or ~350M SLM) on our 60-example seed set + synthetic expansion; benchmarked vs. base model on 24 held-out Instagram examples |
| **Google DeepMind (Gemini)** | **Best use of Gemini (up to $3,000/member credits)** | Core reasoning engine for the Macro Digital Nutrition Label (5-pillar AIA scoring + verbatim ToS evidence citations) |
| **Tavily** | **Best use of Tavily** | Live web discovery & extraction of platform Terms of Service, Privacy Policies, and dark-pattern incidents |
| **ClickHouse** | **Best Build on ClickHouse (€500 + $1,000 credits)** | Time-series storage for platform transparency drift + real-time aggregation of anonymous local filter telemetry |
| **Vonage** | **Lock It Down with 2FA** | Real Verify v2 OTP flow for Strict-Mode override protection & verified company Maker Claim |
| **Aikido** | **Most Secure Build (€1,000 cash)** | Zero-vulnerability repo posture (SSRF protection, parameterized ClickHouse queries, strict CSP, clean Aikido scan screenshot) |

---

## 6. Work Packages & Repository Layout

```text
nutrilabel/
├── MASTER_PLAN.md                   # This document
├── shared/
│   └── contracts.ts                 # Frozen types shared by all WPs
├── ml/distil-content-guard/         # WP 1 — Distil Labs training, Ollama bridge & benchmark
│   ├── config.yaml
│   ├── job_description.json
│   ├── build_dataset.py             # Generates & validates 60 train + 24 held-out test rows
│   ├── train.jsonl / test.jsonl
│   ├── serve_local.py               # Local offline HTTP bridge (:8787/classify)
│   └── benchmark.py                 # Fine-tuned vs. Base model comparison -> benchmark.json
├── extension/                       # WP 2 — Manifest V3 Chrome Extension (Instagram Web + multi-site)
│   ├── manifest.json
│   ├── content/premask.css          # document_start zero-flash pre-blur styles
│   ├── content/observer.ts          # Semantic DOM scraper + allow/warn/blur/skip renderer
│   ├── adapters/instagram.ts        # Pluggable site adapter (instagram.com + /demo-feed)
│   └── popup/                       # Macro grade, per-rule toggles, offline stats, 2FA lock
├── src/
│   ├── lib/partners/                # WP 3 — Typed REST clients (gemini, tavily, clickhouse, vonage)
│   ├── app/api/v1/                  # WP 3 — /scan, /label/[domain], /index, /telemetry, /verify/*
│   ├── components/                  # WP 4 — FDA Nutrition Label card, Drift chart, Benchmark view
│   └── app/                         # WP 4 — /, /compare, /demo-feed, /benchmark, /embed/[domain]
└── clickhouse/schema.sql            # WP 3 — ClickHouse DDL for snapshots & anonymous telemetry
```

### Parallel Execution Split
* **WP 1 (Critical Path — Already Scaffolded):** Run Distil Labs fine-tuning ASAP, download local weights into Ollama, run `benchmark.py` against base model.
* **WP 2 (Chrome Extension):** Build Manifest V3 extension against `http://127.0.0.1:8787/classify` (works immediately via `serve_local.py` fallback, then switches seamlessly to the Distil Labs Ollama model).
* **WP 3 (Backend & Partner APIs):** Implement SSRF-safe Tavily + Gemini scanner, ClickHouse time-series store + local fallback, and Vonage Verify v2 endpoints.
* **WP 4 (Web App & Demo Feed):** Build the Swiss/FDA-style Public Transparency Index, interactive Nutrition Label with expandable evidence quotes, `/demo-feed` (Instagram-faithful backup feed for bulletproof stage demos), and Distil Labs Benchmark page.
* **WP 5 (Security & Packaging):** Run Aikido security scan, capture clean report screenshot, polish README + architecture docs, record 2-minute Loom video.

---

## 7. Key Risks & Mitigations

| Risk | Mitigation |
| :--- | :--- |
| **Instagram obfuscated classes / login block during live demo** | Scrape semantic DOM landmarks (`article`, `img[alt]`, links) + ship an authentic `/demo-feed` Instagram Web mirror inside the Next.js app that the exact same Chrome Extension filters live |
| **Distil Labs training queue takes longer than expected** | Start training run early Saturday afternoon; `serve_local.py` already speaks the exact JSON contract so WP 2/3/4 are never blocked |
| **False positives frustrating users** | Include hard-negative examples in training data (safe finance, healthy fitness, neutral news) + 1-click *Reveal / Undo / Allowlist author* controls |
| **Video-only Reels with sparse text** | Combine caption + hashtags + `img[alt]` + author + sponsored signal; fall back conservatively to `allow` rather than over-blocking when text signal is empty |
| **Security vulnerabilities hurting Aikido prize** | Minimal dependencies (`npm audit` = 0), strict URL SSRF blocklist, parameterized ClickHouse queries, no `dangerouslySetInnerHTML`, zero committed secrets |

---

## 8. Hackathon Timeline (Sat 15:00 → Sun 14:00)

* **Sat 15:00 – 16:00:** Sign into Distil Labs, upload `ml/distil-content-guard/`, kick off fine-tuning run. Install Next.js deps & configure `.env.local` partner keys.
* **Sat 16:00 – 20:00 (Parallel Sprint):** Build WP 2 (Chrome Extension), WP 3 (Gemini + Tavily + ClickHouse + Vonage APIs), and WP 4 (Web Index + `/demo-feed` + Benchmark UI) simultaneously.
* **Sat 20:00 – 22:00:** Download trained Distil Labs model into Ollama, wire live inference to extension, run `benchmark.py` (Fine-Tuned vs. Base on 24 held-out tests).
* **Sun 09:00 – 12:00:** End-to-end integration on live `instagram.com` + `/demo-feed`, UX polish, Aikido security scan & fixes.
* **Sun 12:00 – 13:30:** Record 2-minute Loom demo, finalize README + GitHub repo cleanup, submit before **14:00** hard deadline.

---

## 9. Post-Hackathon Startup Scale Roadmap

1. **Multi-Feed Web Expansion:** Add pluggable adapters (`x.com`, `tiktok.com`, `reddit.com`, `linkedin.com`, `youtube.com/shorts`) reusing the exact same local Distil Labs SLM.
2. **Native Android Overlay:** Port the quantized ~350M model via ExecuTorch / ONNX Runtime + Android `AccessibilityService` + `SYSTEM_ALERT_WINDOW` to filter native mobile apps offline.
3. **User-Defined Personal Diets:** Let users add natural-language dietary filters (e.g., *"Mute sports spoilers"*, *"No gambling ads"*, *"Limit politics after 21:00"*).
4. **B2B Trust Layer & Agent API:** Companies claim their Macro Nutrition Label (Vonage 2FA) to embed live EU AI Act / DSA badges; personal AI agents query `GET /api/v1/label?domain=...` (MCP) before transacting on a site.

---

## 10. 2-Minute Demo Video Storyboard

1. **0:00 – 0:20 (The Hook):** Open Instagram Web — highlight the feed flood of crypto FOMO, rage-bait, and fake timers. Click the NutriLabel popup showing Instagram's **Grade D Digital Nutrition Label** (cited live via Tavily + Gemini).
2. **0:20 – 1:00 (Live On-Device Pre-Filter):** Toggle NutriGuard ON and scroll — live on screen, a crypto bot scam **auto-skips**, a rage-bait & body-shaming post **auto-blurs** with its exact nutrition card, a fake countdown ad gets a **warn pill**, while a legitimate finance education post passes cleanly (**offline, <100 ms, zero cloud calls**).
3. **1:00 – 1:30 (Distil Labs Proof):** Switch to the **Benchmark tab** showing the post-trained Distil Labs SLM crushing the base model on JSON validity and accuracy across 24 held-out examples — plus demonstrate **Vonage 2FA Strict Mode** lock.
4. **1:30 – 2:00 (Closing the Macro Loop):** Show the **ClickHouse Dynamic Transparency Index** updating with anonymous aggregate category density + comparing Instagram (D) vs. Signal (A) vs. other scanned products, backed by a clean **Aikido** 0-vulnerability report.
