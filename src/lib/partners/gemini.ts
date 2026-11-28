/**
 * Google DeepMind Gemini Dual-Engine Client (Verified Nov 2026 Free-Tier Architecture):
 *   1. `gemini-decision-1` (v1beta Decisions API, 0 output tokens) -> calibrated 5-pillar
 *      AIA rubric scores + binary `noul` compliance probabilities.
 *   2. `gemini-4-hydrogen` (Interactions API with post-May-2026 `response_format`) ->
 *      verbatim ToS evidence quotes + optional multimodal UI dark-pattern screenshot audit.
 */

import type { NutriGrade, PolicyQuote } from "../../../shared/contracts.ts";

export interface GeminiDecisionResult {
  pillars: {
    dataPrivacy: number;
    aiTrainingTransparency: number;
    darkPatternResistance: number;
    algorithmicWellbeing: number;
    userControlAndExit: number;
  };
  decisionChecks: Record<string, number>;
  policyGrade: NutriGrade;
}

export interface GeminiCitationsResult {
  quotes: PolicyQuote[];
  visualFindings: string[];
}

export interface GeminiOptions {
  apiKey?: string;
  model?: string;
  decisionModel?: string;
  fetchImpl?: typeof fetch;
}

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

const PILLAR_QUESTIONS = [
  {
    key: "dataPrivacy",
    instructions:
      "Score the platform's data privacy practices from 0 (severe data brokerage/tracking) to 4 (minimal collection, no data sale).",
  },
  {
    key: "aiTrainingTransparency",
    instructions:
      "Score transparency and opt-out fairness for AI model training on user content from 0 (opaque forced opt-in) to 4 (explicit opt-in or no training).",
  },
  {
    key: "darkPatternResistance",
    instructions:
      "Score freedom from dark patterns (fake urgency, confirmshaming, roach-motel cancellation, hidden renewals) from 0 (pervasive) to 4 (clean).",
  },
  {
    key: "algorithmicWellbeing",
    instructions:
      "Score mental-health and youth safety protections against addictive/outrage engagement feeds from 0 (engagement-maximizing) to 4 (user-controlled/chronological).",
  },
  {
    key: "userControlAndExit",
    instructions:
      "Score ease of data export, consent withdrawal, and account deletion from 0 (obstructed) to 4 (one-click self-serve).",
  },
] as const;

const BINARY_CHECKS = [
  {
    key: "trains_ai_on_user_data",
    instructions: "Does the policy allow using user posts, media, or interactions to train AI models by default?",
  },
  {
    key: "sells_or_shares_ad_profiles",
    instructions: "Does the platform share or monetize behavioral user profiles across third-party ad networks?",
  },
  {
    key: "algorithmic_engagement_maximization",
    instructions: "Does the platform rank feeds primarily via engagement/watch-time algorithms rather than chronological order?",
  },
  {
    key: "difficult_chronological_opt_out",
    instructions: "Is opting out of algorithmic ranking or ad tracking buried, temporary, or difficult for ordinary users?",
  },
  {
    key: "minor_body_image_risk",
    instructions: "Do public incidents or policies indicate elevated mental-health or body-image exposure risks for young users?",
  },
] as const;

export function scoreToGrade(avgScore: number): NutriGrade {
  if (avgScore >= 82) return "A";
  if (avgScore >= 68) return "B";
  if (avgScore >= 52) return "C";
  if (avgScore >= 36) return "D";
  return "E";
}

function getApiKey(explicit?: string): string {
  const key = (explicit ?? process.env.GEMINI_API_KEY ?? "").trim();
  if (!key || key.startsWith("REPLACE_")) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }
  return key;
}

export async function runGeminiDecisionAudit(
  domain: string,
  corpusMarkdown: string,
  opts: GeminiOptions = {}
): Promise<GeminiDecisionResult> {
  const apiKey = getApiKey(opts.apiKey);
  const fetchFn = opts.fetchImpl ?? fetch;
  const model = opts.decisionModel ?? process.env.GEMINI_DECISION_MODEL ?? "gemini-decision-1";

  const payload = {
    model,
    input: [
      {
        type: "text",
        text: `PLATFORM DOMAIN: ${domain}\n\nEVIDENCE CORPUS:\n${corpusMarkdown.slice(0, 80_000)}`,
      },
    ],
    decisions: [
      ...PILLAR_QUESTIONS.map((q) => ({
        key: q.key,
        type: "score",
        levels: 5,
        instructions: q.instructions,
      })),
      ...BINARY_CHECKS.map((q) => ({
        key: q.key,
        type: "noul",
        instructions: q.instructions,
      })),
    ],
  };

  const res = await fetchFn(`${GEMINI_BASE}/decisions?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Gemini Decisions API failed with HTTP ${res.status}`);
  }
  const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
  const byKey = new Map<string, Record<string, unknown>>();
  for (const item of data.results ?? []) {
    if (typeof item.key === "string") byKey.set(item.key, item);
  }

  const readPillarScore = (key: string): number => {
    const entry = byKey.get(key);
    if (!entry) return 50;
    if (typeof entry.expected_score === "number") {
      return Math.max(0, Math.min(100, Math.round((entry.expected_score / 4) * 100)));
    }
    if (typeof entry.score === "number") {
      return Math.max(0, Math.min(100, Math.round((entry.score / 4) * 100)));
    }
    return 50;
  };

  const pillars = {
    dataPrivacy: readPillarScore("dataPrivacy"),
    aiTrainingTransparency: readPillarScore("aiTrainingTransparency"),
    darkPatternResistance: readPillarScore("darkPatternResistance"),
    algorithmicWellbeing: readPillarScore("algorithmicWellbeing"),
    userControlAndExit: readPillarScore("userControlAndExit"),
  };

  const decisionChecks: Record<string, number> = {};
  for (const chk of BINARY_CHECKS) {
    const entry = byKey.get(chk.key);
    const prob = typeof entry?.probability === "number" ? entry.probability : 0.5;
    decisionChecks[chk.key] = Math.round(Math.max(0.01, Math.min(0.99, prob)) * 100) / 100;
  }

  const avg =
    (pillars.dataPrivacy +
      pillars.aiTrainingTransparency +
      pillars.darkPatternResistance +
      pillars.algorithmicWellbeing +
      pillars.userControlAndExit) /
    5;

  return {
    pillars,
    decisionChecks,
    policyGrade: scoreToGrade(avg),
  };
}

const CITATIONS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["quotes", "visualFindings"],
  properties: {
    quotes: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["pillar", "quote", "sourceUrl", "severity"],
        properties: {
          pillar: {
            type: "string",
            enum: [
              "data_privacy",
              "ai_training",
              "dark_patterns",
              "algorithmic_addiction",
              "user_agency",
            ],
          },
          quote: { type: "string" },
          sourceUrl: { type: "string" },
          severity: { type: "string", enum: ["low", "medium", "high"] },
        },
      },
    },
    visualFindings: {
      type: "array",
      items: { type: "string" },
    },
  },
};

export async function runGeminiPolicyCitations(
  domain: string,
  corpusMarkdown: string,
  opts: GeminiOptions & { screenshotBase64?: string } = {}
): Promise<GeminiCitationsResult> {
  const apiKey = getApiKey(opts.apiKey);
  const fetchFn = opts.fetchImpl ?? fetch;
  const model = opts.model ?? process.env.GEMINI_MODEL ?? "gemini-4-hydrogen";

  const inputParts: Array<Record<string, unknown>> = [
    {
      type: "text",
      text:
        `Extract up to 5 concise verbatim or tightly grounded policy receipts for ${domain} ` +
        `from the evidence below. Do not invent quotes or URLs not present in the corpus. ` +
        `If an optional UI screenshot is attached, also list concrete visual dark patterns in visualFindings.\n\n` +
        corpusMarkdown.slice(0, 70_000),
    },
  ];
  if (opts.screenshotBase64) {
    inputParts.push({
      type: "image",
      data: opts.screenshotBase64,
      mime_type: "image/png",
    });
  }

  // Post-May-2026 Interactions API `response_format` structure
  const payload = {
    model,
    input: inputParts,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: CITATIONS_JSON_SCHEMA,
    },
  };

  const res = await fetchFn(`${GEMINI_BASE}/interactions?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Gemini Interactions API failed with HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    output_text?: string;
    outputs?: Array<{ type?: string; text?: string }>;
  };

  const rawText =
    data.output_text ??
    (data.outputs ?? []).find((o) => typeof o.text === "string")?.text ??
    '{"quotes":[],"visualFindings":[]}';

  const parsed = JSON.parse(rawText) as Partial<GeminiCitationsResult>;
  return {
    quotes: Array.isArray(parsed.quotes) ? parsed.quotes : [],
    visualFindings: Array.isArray(parsed.visualFindings) ? parsed.visualFindings : [],
  };
}
