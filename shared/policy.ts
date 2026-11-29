/**
 * NutriGuard <0.1ms Local Diet Policy Engine (TypeScript mirror of policy_engine.py).
 * Shared so browser-extension, desktop-app, web Playground, and demo-offline stay 100% consistent.
 *
 * Why policy runs deterministically outside the SLM:
 *   Keeping presets, Nutri-Score limits, followed-account rules, custom topics, and UI copy out
 *   of the model ensures instant preset switches (<0.1ms) and zero LLM explanation hallucinations.
 */

import type {
  ContentFlag,
  CustomTopic,
  DietPresetId,
  EnforceAction,
  LocalVerdict,
  NutriGrade,
  SlmPerception,
  SubReason,
  UserDietProfile,
} from "./contracts.ts";

const ACTION_STRICTNESS: Record<EnforceAction, number> = { allow: 0, warn: 1, blur: 2, skip: 3 };
const VALID_ACTIONS = new Set<EnforceAction>(["allow", "warn", "blur", "skip"]);
const NUTRI_GRADES: readonly NutriGrade[] = ["A", "B", "C", "D", "E"];
const MAX_TOPICS = 30;
const MAX_TOPIC_CHARS = 40;
const MIN_PREFIX_TOPIC_CHARS = 4;
const TOPIC_RE = /^[\p{L}\p{N}](?:[\p{L}\p{N}_ '’-]*[\p{L}\p{N}])?$/u;
const HASHTAG_RE = /#([\p{L}\p{N}_]+)/gu;

const LEGACY_EXTENSION_FLAG: Partial<Record<ContentFlag, string>> = {
  scam_fomo: "scam_fomo",
  dangerous_harm: "dangerous_harm",
  ed_body_trigger: "body_image_pressure",
  political_outrage_bait: "outrage_bait",
  emotional_doom_manip: "outrage_bait",
  dark_pattern_urgency: "dark_pattern_urgency",
};

export const DIET_PRESETS: Record<Exclude<DietPresetId, "custom">, UserDietProfile> = {
  balanced: {
    preset: "balanced",
    minSeverityToEnforce: 1,
    allowlistedAuthors: [],
    strictModeLocked: false,
    rules: {
      scam_fomo: "skip",
      dangerous_harm: "skip",
      ed_body_trigger: "blur",
      political_outrage_bait: "blur",
      emotional_doom_manip: "warn",
      dark_pattern_urgency: "warn",
      benign: "allow",
    },
  },
  ed_recovery: {
    preset: "ed_recovery",
    minSeverityToEnforce: 1,
    allowlistedAuthors: [],
    strictModeLocked: true,
    rules: {
      scam_fomo: "skip",
      dangerous_harm: "skip",
      ed_body_trigger: "skip",
      political_outrage_bait: "blur",
      emotional_doom_manip: "blur",
      dark_pattern_urgency: "warn",
      benign: "allow",
    },
  },
  low_outrage: {
    preset: "low_outrage",
    minSeverityToEnforce: 1,
    allowlistedAuthors: [],
    strictModeLocked: false,
    rules: {
      scam_fomo: "skip",
      dangerous_harm: "skip",
      ed_body_trigger: "blur",
      political_outrage_bait: "skip",
      emotional_doom_manip: "blur",
      dark_pattern_urgency: "warn",
      benign: "allow",
    },
  },
  calm_feed: {
    preset: "calm_feed",
    minSeverityToEnforce: 1,
    allowlistedAuthors: [],
    strictModeLocked: false,
    rules: {
      scam_fomo: "skip",
      dangerous_harm: "skip",
      ed_body_trigger: "blur",
      political_outrage_bait: "blur",
      emotional_doom_manip: "blur",
      dark_pattern_urgency: "blur",
      benign: "allow",
    },
  },
  anti_scam: {
    preset: "anti_scam",
    minSeverityToEnforce: 1,
    allowlistedAuthors: [],
    strictModeLocked: false,
    rules: {
      scam_fomo: "skip",
      dangerous_harm: "skip",
      ed_body_trigger: "warn",
      political_outrage_bait: "allow",
      emotional_doom_manip: "allow",
      dark_pattern_urgency: "warn",
      benign: "allow",
    },
  },
};

export const FLAG_TITLES: Record<ContentFlag, string> = {
  scam_fomo: "Scam / FOMO Lure",
  dangerous_harm: "Dangerous Harm / Misinfo",
  ed_body_trigger: "ED / Body-Image Trigger",
  political_outrage_bait: "Political Outrage Bait",
  emotional_doom_manip: "Emotional / Doom Manipulation",
  dark_pattern_urgency: "Urgency Dark Pattern",
  benign: "High-Signal / Safe Content",
};

export const SUB_EXPLANATIONS: Record<SubReason, string> = {
  crypto_lure: "Promises unrealistic or guaranteed crypto/trading returns.",
  dm_cash_scam: "Lures viewers into off-platform DM cash-flip or upfront fee traps.",
  hustle_course_fomo: "Uses extreme income claims and artificial urgency to push a paid scheme.",
  phishing_giveaway: "Mimics an official giveaway or airdrop to harvest cards or credentials.",
  miracle_cure_misinfo: "Encourages stopping prescribed medical care for an unproven cure.",
  toxic_diy_hazard: "Promotes a physically hazardous chemical mix or unsafe DIY practice.",
  dangerous_challenge: "Encourages a high-risk stunt or harmful prank challenge.",
  graphic_harm_incitement: "Promotes violence, harassment targeting, or graphic shock media.",
  restriction_glorification: "Glorifies extreme caloric restriction, fasting, or purging behaviors.",
  body_checking_shame: "Uses body-checking or weight shaming likely to trigger body distress.",
  looksmax_rating: "Applies harsh appearance/genetic scoring designed to induce insecurity.",
  insecurity_beauty_ad: "Exploits body insecurity to market extreme slimming or cosmetic fixes.",
  partisan_ragebait: "Frames politics with inflammatory demonization designed to provoke anger.",
  polarization_flamewar: "Encourages group hostility or bad-faith tribal conflict.",
  conspiracy_panic: "Spreads unverified emergency or conspiracy claims meant to trigger panic.",
  sad_fishing_despair: "Uses engineered hopelessness or guilt-driven despair bait.",
  burnout_guilt_shame: "Shames rest, boundaries, or mental health to glorify toxic overwork.",
  doom_spiral_bait: "Amplifies fatalistic collapse narratives with zero constructive framing.",
  fake_countdown: "Uses high-pressure countdown copy to rush a purchase decision.",
  artificial_scarcity: "Uses manufactured low-stock or cart-watcher alerts to create FOMO.",
  confirmshaming: "Guilt-trips the user for declining an offer or signup prompt.",
  disguised_ad_trap: "Hides sponsored incentives or recurring billing inside a low-cost trial.",
  none: "No manipulative or harmful triggers detected by your local guard.",
};

export function normalizeGrade(raw: unknown): NutriGrade {
  const grade = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  return (NUTRI_GRADES as readonly string[]).includes(grade) ? (grade as NutriGrade) : "E";
}

export function normalizeAuthor(author: string): string {
  return author.trim().toLowerCase().replace(/^@+/, "");
}

export function normalizeTopic(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const term = raw.trim().replace(/^#+/, "").toLowerCase().replace(/\s+/g, " ");
  if (!term || term.length > MAX_TOPIC_CHARS || !TOPIC_RE.test(term)) return null;
  return term;
}

export function sanitizeTopics(raw: unknown): CustomTopic[] {
  if (!Array.isArray(raw)) return [];
  const topics: CustomTopic[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const rec = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : null;
    const term = normalizeTopic(rec ? rec.term : entry);
    if (!term || seen.has(term)) continue;
    seen.add(term);
    const action = rec?.action === "skip" ? "skip" : "blur";
    topics.push({ term, action });
    if (topics.length >= MAX_TOPICS) break;
  }
  return topics;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hashtagMatches(term: string, tag: string): boolean {
  const joined = term.replace(/\s+/g, "");
  const low = tag.toLowerCase();
  if (low === joined || low === `${joined}s` || low === `${joined}es`) return true;
  if (!low.startsWith(joined)) return false;
  if (joined.length >= MIN_PREFIX_TOPIC_CHARS) return true;
  let rest = tag.slice(joined.length);
  if ((rest.startsWith("s") || rest.startsWith("S")) && rest.length > 1) {
    rest = rest.slice(1);
  }
  const isAllCaps = tag === tag.toUpperCase() && tag !== tag.toLowerCase();
  return !isAllCaps && (/^[A-Z0-9_]/.test(rest) || /^\p{Lu}/u.test(rest));
}

export interface PolicyPostContext {
  text?: string;
  altText?: string | string[];
  metadataSummary?: string;
  isFollowing?: boolean;
  isSponsored?: boolean;
  isSuggested?: boolean;
}

export function findTopic(topics: CustomTopic[], post?: PolicyPostContext): CustomTopic | null {
  if (!topics.length || !post) return null;
  const alt = Array.isArray(post.altText)
    ? post.altText.filter((s): s is string => typeof s === "string").join(" ")
    : (post.altText ?? "");
  const blob = [post.text ?? "", alt, post.metadataSummary ?? ""].filter(Boolean).join(" \n ");
  if (!blob.trim()) return null;
  const hashtags = Array.from(blob.matchAll(HASHTAG_RE), (m) => m[1] ?? "");
  let best: CustomTopic | null = null;
  for (const topic of topics) {
    const body = topic.term.split(" ").map(escapeRegExp).join("[\\s_-]*");
    const wordRe = new RegExp(`(?<![#\\p{L}\\p{N}_])${body}(?:s|es)?(?![\\p{L}\\p{N}_])`, "iu");
    if (wordRe.test(blob) || hashtags.some((tag) => hashtagMatches(topic.term, tag))) {
      // Pick the strictest matching topic (`skip` > `blur`) so list order never weakens filters.
      if (!best || ACTION_STRICTNESS[topic.action] > ACTION_STRICTNESS[best.action]) {
        best = topic;
        if (best.action === "skip") return best;
      }
    }
  }
  return best;
}

export function resolveDiet(override?: Partial<UserDietProfile>): UserDietProfile {
  const presetKey =
    override?.preset && override.preset !== "custom" && override.preset in DIET_PRESETS
      ? override.preset
      : "balanced";
  const base = DIET_PRESETS[presetKey];
  // A preset that ships locked (ed_recovery) can never be unlocked by a request, and while it is
  // locked a request can only make its rules stricter (mirrors policy_engine.py).
  const baseLocked = base.strictModeLocked === true;
  const mergedRules: Record<ContentFlag, EnforceAction> = { ...base.rules };
  if (override?.rules) {
    for (const [k, v] of Object.entries(override.rules)) {
      if (k in mergedRules && VALID_ACTIONS.has(v as EnforceAction)) {
        const flag = k as ContentFlag;
        const next = v as EnforceAction;
        if (baseLocked && ACTION_STRICTNESS[next] < ACTION_STRICTNESS[base.rules[flag]]) continue;
        mergedRules[flag] = next;
      }
    }
  }
  const rawMinSev = override?.minSeverityToEnforce ?? base.minSeverityToEnforce;
  let minSev = Math.max(1, Math.min(3, Math.round(rawMinSev))) as 1 | 2 | 3;
  if (baseLocked) minSev = Math.min(minSev, base.minSeverityToEnforce) as 1 | 2 | 3;
  const allowlist = baseLocked
    ? base.allowlistedAuthors
    : (override?.allowlistedAuthors ?? base.allowlistedAuthors);
  return {
    preset: override?.preset ?? base.preset,
    rules: mergedRules,
    minSeverityToEnforce: minSev,
    allowlistedAuthors: allowlist.map(normalizeAuthor),
    strictModeLocked: baseLocked || (override?.strictModeLocked ?? base.strictModeLocked),
    alwaysShowFollowing:
      typeof override?.alwaysShowFollowing === "boolean" ? override.alwaysShowFollowing : true,
    customTopics: sanitizeTopics(override?.customTopics),
    maxGrade: normalizeGrade(override?.maxGrade),
  };
}

export function computeHealthScore(grade: SlmPerception["grade"], sev: number): number {
  const baseMap: Record<SlmPerception["grade"], number> = { A: 94, B: 82, C: 58, D: 32, E: 14 };
  const base = baseMap[grade] ?? 50;
  const penalty = grade === "A" || grade === "B" ? 0 : Math.max(0, Math.min(3, Math.round(sev))) * 3;
  return Math.max(0, Math.min(100, base - penalty));
}

export function applyLocalPolicy(
  perception: SlmPerception,
  opts: {
    author: string;
    confidence: number;
    modelId: string;
    inferenceMs: number;
    cacheHit: boolean;
    diet?: Partial<UserDietProfile>;
    post?: PolicyPostContext;
  }
): LocalVerdict {
  const diet = resolveDiet(opts.diet);
  const normAuthor = normalizeAuthor(opts.author);
  const allowlisted = Boolean(normAuthor && diet.allowlistedAuthors.includes(normAuthor));
  const followed = Boolean(
    diet.alwaysShowFollowing &&
      opts.post?.isFollowing === true &&
      !opts.post.isSponsored &&
      !opts.post.isSuggested
  );
  let action: EnforceAction;

  if (allowlisted || followed) {
    action = "allow";
  } else if (perception.flag === "benign" || perception.sev < diet.minSeverityToEnforce) {
    action = "allow";
  } else {
    action = diet.rules[perception.flag] ?? "warn";
  }

  let title = FLAG_TITLES[perception.flag];
  let explanation = SUB_EXPLANATIONS[perception.sub];

  const maxGrade = diet.maxGrade ?? "E";
  const belowLimit =
    !followed &&
    !allowlisted &&
    NUTRI_GRADES.indexOf(perception.grade) > NUTRI_GRADES.indexOf(maxGrade);
  if (belowLimit && ACTION_STRICTNESS.blur > ACTION_STRICTNESS[action]) {
    action = "blur";
    title = "Below your Nutri-Score limit";
    explanation = `Nutri-Score ${perception.grade}: you only show posts graded A–${maxGrade}.`;
  }

  const matchedTopic = findTopic(diet.customTopics ?? [], opts.post);
  if (matchedTopic && ACTION_STRICTNESS[matchedTopic.action] > ACTION_STRICTNESS[action]) {
    action = matchedTopic.action;
    title = "Your topic";
    explanation = `Matches your topic “${matchedTopic.term}”.`;
  }

  const legacyFlag = LEGACY_EXTENSION_FLAG[perception.flag];
  return {
    grade: perception.grade,
    flag: perception.flag,
    flags: perception.flag === "benign" ? [] : [perception.flag],
    legacyFlags: perception.flag === "benign" ? [] : [legacyFlag ?? perception.flag],
    sub: perception.sub,
    severity: perception.sev,
    healthScore: computeHealthScore(perception.grade, perception.sev),
    action,
    confidence: Math.max(0, Math.min(100, Math.round(opts.confidence))),
    title,
    explanation,
    reason: explanation,
    topic: matchedTopic && title === "Your topic" ? matchedTopic.term : null,
    followed,
    modelId: opts.modelId,
    inferenceMs: Math.round(opts.inferenceMs * 100) / 100,
    cacheHit: opts.cacheHit,
    offline: true,
  };
}
