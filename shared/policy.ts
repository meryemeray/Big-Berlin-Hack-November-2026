/**
 * NutriGuard <0.1ms Local Diet Policy Engine (TypeScript mirror of policy_engine.py).
 * Shared so both WP 2 (Chrome Extension) and WP 4 (Next.js /demo-feed) stay 100% consistent.
 */

import type {
  ContentFlag,
  DietPresetId,
  EnforceAction,
  LocalVerdict,
  SlmPerception,
  SubReason,
  UserDietProfile,
} from "./contracts.ts";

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

export function normalizeAuthor(author: string): string {
  return author.trim().toLowerCase().replace(/^@+/, "");
}

export function resolveDiet(override?: Partial<UserDietProfile>): UserDietProfile {
  const presetKey =
    override?.preset && override.preset !== "custom" && override.preset in DIET_PRESETS
      ? override.preset
      : "balanced";
  const base = DIET_PRESETS[presetKey];
  return {
    preset: override?.preset ?? base.preset,
    rules: { ...base.rules, ...(override?.rules ?? {}) },
    minSeverityToEnforce: override?.minSeverityToEnforce ?? base.minSeverityToEnforce,
    allowlistedAuthors: (override?.allowlistedAuthors ?? base.allowlistedAuthors).map(normalizeAuthor),
    strictModeLocked: override?.strictModeLocked ?? base.strictModeLocked,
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
  }
): LocalVerdict {
  const diet = resolveDiet(opts.diet);
  const normAuthor = normalizeAuthor(opts.author);
  let action: EnforceAction;

  if (normAuthor && diet.allowlistedAuthors.includes(normAuthor)) {
    action = "allow";
  } else if (perception.flag === "benign" || perception.sev < diet.minSeverityToEnforce) {
    action = "allow";
  } else {
    action = diet.rules[perception.flag] ?? "warn";
  }

  const explanation = SUB_EXPLANATIONS[perception.sub];
  return {
    grade: perception.grade,
    flag: perception.flag,
    flags: perception.flag === "benign" ? [] : [perception.flag],
    sub: perception.sub,
    severity: perception.sev,
    healthScore: computeHealthScore(perception.grade, perception.sev),
    action,
    confidence: Math.max(0, Math.min(100, Math.round(opts.confidence))),
    title: FLAG_TITLES[perception.flag],
    explanation,
    reason: explanation,
    modelId: opts.modelId,
    inferenceMs: Math.round(opts.inferenceMs * 100) / 100,
    cacheHit: opts.cacheHit,
    offline: true,
  };
}
