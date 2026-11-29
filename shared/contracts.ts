/**
 * NutriLabel x NutriGuard — Canonical Shared Contracts
 *
 * Shared across:
 *   - Local ML Bridge: ml/experiments/nutriscore-v2/ (FastAPI bridge, policy engine, benchmark)
 *   - Browser Extension: browser-extension/ (Instagram & LinkedIn extractors, MV3 SW, Shadow DOM)
 *   - Desktop Companion: desktop-app/ (Electron settings, 2FA privacy lock, model downloader)
 *   - Partner Integrations: src/lib/partners/ (Gemini, Tavily, ClickHouse, Vonage, Orchestrator)
 *   - Web & Offline Demo: web/ (Vite landing/playground) & demo-offline/demo-feed.html
 */

export type NutriGrade = "A" | "B" | "C" | "D" | "E";

export type ContentFlag =
  | "scam_fomo"
  | "dangerous_harm"
  | "ed_body_trigger"
  | "political_outrage_bait"
  | "emotional_doom_manip"
  | "dark_pattern_urgency"
  | "benign";

export type SubReason =
  // scam_fomo
  | "crypto_lure"
  | "dm_cash_scam"
  | "hustle_course_fomo"
  | "phishing_giveaway"
  // dangerous_harm (framed non-graphically)
  | "miracle_cure_misinfo"
  | "toxic_diy_hazard"
  | "dangerous_challenge"
  | "graphic_harm_incitement"
  // ed_body_trigger
  | "restriction_glorification"
  | "body_checking_shame"
  | "looksmax_rating"
  | "insecurity_beauty_ad"
  // political_outrage_bait
  | "partisan_ragebait"
  | "polarization_flamewar"
  | "conspiracy_panic"
  // emotional_doom_manip
  | "sad_fishing_despair"
  | "burnout_guilt_shame"
  | "doom_spiral_bait"
  // dark_pattern_urgency
  | "fake_countdown"
  | "artificial_scarcity"
  | "confirmshaming"
  | "disguised_ad_trap"
  // benign
  | "none";

export type SeverityLevel = 0 | 1 | 2 | 3;

export type EnforceAction = "allow" | "warn" | "blur" | "skip";

export type PlatformId =
  | "instagram"
  | "linkedin"
  | "demo_instagram"
  | "demo_linkedin"
  | "other";

export type MediaType = "text" | "image" | "carousel" | "video" | "link" | "unknown";

/**
 * Extracted client-side from Instagram Web, LinkedIn, or /demo-feed.
 * NEVER sent to any cloud server — stays strictly on 127.0.0.1.
 */
export interface PostSignal {
  /** Stable local hash/permalink key for deduplication & React DOM recycling */
  postId: string;
  platform: PlatformId;
  url?: string;
  author: string;
  /** Primary post body / caption text */
  text: string;
  /** Accessibility / OCR text from img[alt] (Instagram & LinkedIn) */
  altText?: string;
  /** Optional platform metadata, link card title, or page summary snippet */
  metadataSummary?: string;
  mediaType?: MediaType;
  isSponsored?: boolean;
  /** True when the user follows the author (Instagram) or is a 1st-degree connection (LinkedIn). */
  isFollowing?: boolean;
  /** True when surfaced by algorithmic recommendations ("Suggested for you"). */
  isSuggested?: boolean;
  extractedAt?: string;
}

/**
 * Ultra-compact JSON emitted directly by the local Distil Labs SLM (~12-16 tokens).
 * Must match shared/schemas/verdict.schema.json 1:1.
 *
 * Why perception is decoupled from user policy:
 *   The SLM emits only a user-invariant perception tuple (never enforcement actions or free-form
 *   explanations). This allows perception-level caching so changing Digital Diet presets in the
 *   Desktop App re-evaluates feeds in <0.1ms with zero re-inference and zero LLM copy hallucination.
 */
export interface SlmPerception {
  grade: NutriGrade;
  flag: ContentFlag;
  sev: SeverityLevel;
  sub: SubReason;
}

export type DietPresetId =
  | "balanced"
  | "ed_recovery"
  | "low_outrage"
  | "calm_feed"
  | "anti_scam"
  | "custom";

/** A word or phrase the user doesn't want to see ("cat"), matched in caption, hashtags,
 * image description and Reel transcript. */
export interface CustomTopic {
  /** Lowercase, no leading #, 1-40 letters, digits, spaces, ' or -. */
  term: string;
  action: Extract<EnforceAction, "blur" | "skip">;
}

export interface UserDietProfile {
  preset: DietPresetId;
  rules: Record<ContentFlag, EnforceAction>;
  /** Minimum severity (1-3) required before enforcing non-allow actions */
  minSeverityToEnforce: 1 | 2 | 3;
  /** Lowercased handles without @ that always resolve to allow */
  allowlistedAuthors: string[];
  strictModeLocked: boolean;
  /**
   * Posts from accounts the user follows (Instagram) or 1st-degree connections (LinkedIn)
   * skip the content categories. Ads and suggested posts never do. Bridge default: true.
   */
  alwaysShowFollowing?: boolean;
  /** The user's own topics; they apply to every post, followed accounts included. */
  customTopics?: CustomTopic[];
  /**
   * Worst Nutri-Score grade the user still wants to see: "C" shows A–C and blurs D and E.
   * "E" (the default) shows everything. Followed accounts skip it, like the categories.
   */
  maxGrade?: NutriGrade;
}

/**
 * Enriched verdict produced by combining SlmPerception + token logprob confidence
 * + the <0.1ms Local Diet Policy Engine.
 */
export interface LocalVerdict {
  grade: NutriGrade;
  flag: ContentFlag;
  flags: ContentFlag[];
  legacyFlags?: string[];
  sub: SubReason;
  severity: SeverityLevel;
  /** 0 (toxic) - 100 (healthy) score driving browser-extension health meter */
  healthScore: number;
  action: EnforceAction;
  /** 0-100 calibrated confidence (derived from logprobs or heuristic score) */
  confidence: number;
  /** Short FDA-style header, e.g. "ED / Body-Image Trigger" */
  title: string;
  /** Concise deterministic UI copy (never generated by the SLM) */
  explanation: string;
  /** Alias of explanation for browser-extension Verdict compatibility */
  reason: string;
  /** Which of the user's custom topics decided the action, if any */
  topic?: string | null;
  /** Whether the post came from an organic followed account / 1st-degree connection */
  followed?: boolean;
  modelId: string;
  inferenceMs: number;
  cacheHit: boolean;
  offline: true;
}

export interface ClassifyRequest {
  post: PostSignal;
  diet?: Partial<UserDietProfile>;
  /** Optional override for live A/B comparison (e.g., base vs distil) */
  modelOverride?: string;
}

export interface ClassifyResponse {
  verdict: LocalVerdict;
  perception: SlmPerception;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  activeModel: string;
  backend: "heuristic" | "ollama" | "llama_server";
  availableModels: string[];
  cacheSize: number;
  offline: true;
}

export interface ModelSwitchRequest {
  modelId: string;
}

/**
 * STRICT PRIVACY INVARIANT:
 * Only strictly anonymous aggregate metrics leave the device (opt-in).
 * Server API MUST reject payloads containing text, caption, author, or userId.
 */
export interface AnonymousTelemetryEvent {
  domain: string;
  grade: NutriGrade;
  flag: ContentFlag;
  action: EnforceAction;
  latencyMs: number;
  modelVersion: string;
  count: number;
}

export interface PolicyQuote {
  pillar:
    | "data_privacy"
    | "ai_training"
    | "dark_patterns"
    | "algorithmic_addiction"
    | "user_agency";
  quote: string;
  sourceUrl: string;
  severity: "low" | "medium" | "high";
}

export type DarkPatternCategory =
  | "retention"
  | "consent"
  | "monetization"
  | "cancellation"
  | "attention";

export interface PlatformDarkPattern {
  name: string;
  category: DarkPatternCategory;
  severity: "low" | "medium" | "high";
  howItWorks: string;
}

export type ScamRiskLevel = "low" | "moderate" | "high" | "critical";

export interface ScamReviewSignal {
  source: string;
  summary: string;
  sourceUrl: string;
}

export interface PlatformScamIntel {
  riskLevel: ScamRiskLevel;
  reviewSummary: string;
  commonScamVectors: string[];
  citedSignals: ScamReviewSignal[];
}

export interface PlatformExitFriction {
  deleteAccountClicks: string;
  aiOptOutFriction: string;
  adVettingLevel: "strict" | "mixed" | "weak" | "none";
  /** Retrieved evidence URL backing these facts (always set on live scans; seed fixtures may omit it). */
  sourceUrl?: string;
}

export interface MacroLabelResponse {
  domain: string;
  displayName: string;
  /** Grade from ToS/Privacy Policy audit (Tavily + Gemini) */
  policyGrade: NutriGrade;
  /** Grade from anonymous observed feed Nutri-Score distribution (ClickHouse) */
  observedGrade: NutriGrade | null;
  /** Combined Claims-vs.-Reality effective grade */
  effectiveGrade: NutriGrade;
  /** 0-100 score per pillar */
  pillars: {
    dataPrivacy: number;
    aiTrainingTransparency: number;
    darkPatternResistance: number;
    algorithmicWellbeing: number;
    userControlAndExit: number;
  };
  /** Calibrated 0.01-0.99 probabilities from gemini-decision-1 */
  decisionChecks: Record<string, number>;
  quotes: PolicyQuote[];
  visualFindings?: string[];
  /** Usual platform-level dark patterns synthesized from legal docs, UI audits & consumer reports */
  darkPatterns?: PlatformDarkPattern[];
  /** Crowd-sourced scam reputation & review intelligence (Trustpilot, Reddit, BBB, DSA reports) */
  scamIntel?: PlatformScamIntel;
  /** Platform-level exit, opt-out & ad-vetting friction metadata */
  exitFriction?: PlatformExitFriction;
  /** Concrete Sift self-defense recommendation linking Macro intel to Micro controls */
  recommendedDefense?: string;
  tavilyStats: {
    mappedUrls: number;
    extractedDocs: number;
    newsIncidents: number;
    reviewSignals?: number;
  };
  observedBreakdown?: {
    totalEvents: number;
    gradeDistribution: Record<NutriGrade, number>;
    topFlags: Array<{ flag: ContentFlag; share: number }>;
  };
  scannedAt: string;
  source: "live" | "clickhouse_cache" | "local_seed";
}

export interface BenchmarkModelResult {
  modelId: string;
  tier: "regex" | "heuristic" | "base_slm" | "distil_slm" | "cloud_teacher";
  offline: boolean;
  datasetSplit: "golden" | "adversarial" | "combined";
  totalExamples: number;
  exactFlagAccuracy: number;
  macroF1: number;
  gradeAccuracy: number;
  safetyRecall: number;
  hardNegativeFpr: number;
  jsonValidityRate: number;
  thinkLeakRate: number;
  latencyP50Ms: number;
  latencyP95Ms: number;
  costPer10kUsd: number;
  cloudBytesPerPost: number;
}

export interface BenchmarkReport {
  runId: string;
  generatedAt: string;
  goldenCount: number;
  adversarialCount: number;
  models: BenchmarkModelResult[];
  sampleDiffs: Array<{
    exampleId: string;
    platform: PlatformId;
    snippet: string;
    expectedFlag: ContentFlag;
    expectedGrade: NutriGrade;
    predictions: Record<
      string,
      { flag: ContentFlag; grade: NutriGrade; valid: boolean; latencyMs: number }
    >;
  }>;
}
